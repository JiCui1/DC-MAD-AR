// Package auth implements email magic-link login and browser sessions.
//
// Session and emailed tokens are 256-bit random values. Only their SHA-256
// hashes are stored, so a database leak does not yield usable tokens.
package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"time"

	"github.com/JiCui1/reflect/internal/domain"
	"github.com/JiCui1/reflect/internal/mail"
	"github.com/JiCui1/reflect/internal/store"
)

const (
	DefaultSessionTTL         = 12 * time.Hour
	DefaultRememberSessionTTL = 30 * 24 * time.Hour
	magicLinkTTL              = 15 * time.Minute
)

// Config configures the auth service.
type Config struct {
	BaseURL            string
	SessionTTL         time.Duration
	RememberSessionTTL time.Duration
}

// Service implements account workflows.
type Service struct {
	store  store.Store
	mailer mail.Mailer
	log    *slog.Logger
	cfg    Config
	now    func() time.Time
}

// New creates a Service.
func New(st store.Store, mailer mail.Mailer, log *slog.Logger, cfg Config) *Service {
	if cfg.SessionTTL <= 0 {
		cfg.SessionTTL = DefaultSessionTTL
	}
	if cfg.RememberSessionTTL <= 0 {
		cfg.RememberSessionTTL = DefaultRememberSessionTTL
	}
	if log == nil {
		log = slog.New(slog.DiscardHandler)
	}
	return &Service{store: st, mailer: mailer, log: log, cfg: cfg, now: time.Now}
}

// SessionTTL returns the lifetime for the selected session type.
func (s *Service) SessionTTL(remember bool) time.Duration {
	if remember {
		return s.cfg.RememberSessionTTL
	}
	return s.cfg.SessionTTL
}

// RequestMagicLink creates an account if needed and sends a one-time sign-in link.
// Its response is deliberately the same for existing and new accounts.
func (s *Service) RequestMagicLink(ctx context.Context, email string, remember bool) error {
	email = domain.NormalizeEmail(email)
	if err := domain.ValidateEmail(email); err != nil {
		return err
	}

	now := s.now().UTC()
	var user *domain.User
	var token string
	err := s.store.InTx(ctx, func(tx store.Store) error {
		var err error
		user, err = tx.GetUserByEmail(ctx, email)
		if errors.Is(err, domain.ErrNotFound) {
			user = &domain.User{
				ID: domain.NewID(), Email: email,
				CreatedAt: now, UpdatedAt: now,
			}
			if err = tx.CreateUser(ctx, user); err != nil {
				if errors.Is(err, domain.ErrConflict) {
					user, err = tx.GetUserByEmail(ctx, email)
				}
				if err != nil {
					return err
				}
			}
		} else if err != nil {
			return err
		}

		if err := tx.DeleteUserTokens(ctx, user.ID, domain.TokenMagicLogin); err != nil {
			return err
		}
		token, err = s.issueToken(ctx, tx, user.ID, magicLinkTTL)
		return err
	})
	if err != nil {
		return err
	}

	link := s.link("/login", token)
	if remember {
		link += "&remember=1"
	}
	s.send(ctx, mail.Message{
		To: user.Email, Subject: "Your Reflect AR sign-in link",
		Body: "Use this link to sign in to Reflect AR. It expires in 15 minutes and can only be used once:\n\n" +
			link + "\n\nIf you didn't request this link, you can ignore this email.",
	})
	return nil
}

// ConsumeMagicLink consumes a single-use link and starts a session.
func (s *Service) ConsumeMagicLink(ctx context.Context, token string, remember bool) (*domain.User, string, error) {
	var user *domain.User
	var sessionToken string
	err := s.store.InTx(ctx, func(tx store.Store) error {
		t, err := tx.ConsumeUserToken(ctx, hashToken(token), domain.TokenMagicLogin, s.now())
		if err != nil {
			return err
		}
		user, err = tx.GetUserByID(ctx, t.UserID)
		if err != nil {
			return err
		}
		if !user.Verified() {
			now := s.now().UTC()
			if err := tx.SetUserEmailVerified(ctx, user.ID, now); err != nil {
				return err
			}
			user.EmailVerifiedAt = &now
			user.UpdatedAt = now
		}
		sessionToken, err = s.createSession(ctx, tx, user.ID, remember)
		return err
	})
	return user, sessionToken, err
}

// Logout ends the session identified by token. Unknown tokens are ignored.
func (s *Service) Logout(ctx context.Context, token string) error {
	if token == "" {
		return nil
	}
	return s.store.DeleteSession(ctx, hashToken(token))
}

// Authenticate resolves a session token to its user, or domain.ErrUnauthenticated.
func (s *Service) Authenticate(ctx context.Context, token string) (*domain.User, error) {
	if token == "" {
		return nil, domain.ErrUnauthenticated
	}
	sess, err := s.store.GetSession(ctx, hashToken(token))
	if errors.Is(err, domain.ErrNotFound) {
		return nil, domain.ErrUnauthenticated
	} else if err != nil {
		return nil, err
	}
	if !s.now().Before(sess.ExpiresAt) {
		_ = s.store.DeleteSession(ctx, sess.TokenHash)
		return nil, domain.ErrUnauthenticated
	}
	user, err := s.store.GetUserByID(ctx, sess.UserID)
	if errors.Is(err, domain.ErrNotFound) {
		return nil, domain.ErrUnauthenticated
	}
	return user, err
}

// PurgeExpiredSessions deletes expired sessions; run it periodically.
func (s *Service) PurgeExpiredSessions(ctx context.Context) (int64, error) {
	return s.store.DeleteExpiredSessions(ctx, s.now())
}

func (s *Service) createSession(ctx context.Context, st store.Store, userID string, remember bool) (string, error) {
	token, err := newToken()
	if err != nil {
		return "", err
	}
	now := s.now().UTC()
	err = st.CreateSession(ctx, &domain.Session{
		TokenHash: hashToken(token), UserID: userID,
		ExpiresAt: now.Add(s.SessionTTL(remember)), CreatedAt: now,
	})
	return token, err
}

func (s *Service) issueToken(ctx context.Context, st store.Store, userID string, ttl time.Duration) (string, error) {
	token, err := newToken()
	if err != nil {
		return "", err
	}
	now := s.now().UTC()
	err = st.CreateUserToken(ctx, &domain.UserToken{
		TokenHash: hashToken(token), UserID: userID, Purpose: domain.TokenMagicLogin,
		ExpiresAt: now.Add(ttl), CreatedAt: now,
	})
	return token, err
}

func (s *Service) send(ctx context.Context, m mail.Message) {
	if err := s.mailer.Send(ctx, m); err != nil {
		s.log.ErrorContext(ctx, "send email failed", "subject", m.Subject, "err", err)
	}
}

func (s *Service) link(path, token string) string {
	return s.cfg.BaseURL + path + "?token=" + url.QueryEscape(token)
}

func newToken() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("generate auth token: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

func hashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}
