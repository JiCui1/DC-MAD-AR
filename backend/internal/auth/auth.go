// Package auth implements accounts: signup, login, sessions, email
// verification and password reset.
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

	"golang.org/x/crypto/bcrypt"

	"github.com/JiCui1/reflect/internal/domain"
	"github.com/JiCui1/reflect/internal/mail"
	"github.com/JiCui1/reflect/internal/store"
)

const (
	DefaultSessionTTL = 30 * 24 * time.Hour
	verifyTokenTTL    = 48 * time.Hour
	resetTokenTTL     = time.Hour
)

// Config configures the auth service.
type Config struct {
	// BaseURL is the public URL of the frontend, used to build links in emails.
	BaseURL    string
	SessionTTL time.Duration
	// BcryptCost defaults to bcrypt.DefaultCost; tests lower it for speed.
	BcryptCost int
}

// Service implements account workflows.
type Service struct {
	store  store.Store
	mailer mail.Mailer
	log    *slog.Logger
	cfg    Config
	now    func() time.Time

	// dummyHash is compared against when an email is unknown, so login takes
	// the same time whether or not the account exists.
	dummyHash []byte
}

// New creates a Service.
func New(st store.Store, mailer mail.Mailer, log *slog.Logger, cfg Config) *Service {
	if cfg.SessionTTL == 0 {
		cfg.SessionTTL = DefaultSessionTTL
	}
	if cfg.BcryptCost == 0 {
		cfg.BcryptCost = bcrypt.DefaultCost
	}
	dummy, _ := bcrypt.GenerateFromPassword([]byte("not-a-real-password"), cfg.BcryptCost)
	return &Service{store: st, mailer: mailer, log: log, cfg: cfg, now: time.Now, dummyHash: dummy}
}

// SessionTTL is how long a new session lasts (used for the cookie Max-Age).
func (s *Service) SessionTTL() time.Duration { return s.cfg.SessionTTL }

// Signup creates an account, emails a verification link and starts a session.
func (s *Service) Signup(ctx context.Context, email, password string) (*domain.User, string, error) {
	email = domain.NormalizeEmail(email)
	if err := domain.ValidateCredentials(email, password); err != nil {
		return nil, "", err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), s.cfg.BcryptCost)
	if err != nil {
		return nil, "", fmt.Errorf("hash password: %w", err)
	}
	now := s.now().UTC()
	user := &domain.User{ID: domain.NewID(), Email: email, PasswordHash: string(hash), CreatedAt: now, UpdatedAt: now}

	var sessionToken, verifyToken string
	err = s.store.InTx(ctx, func(tx store.Store) error {
		if err := tx.CreateUser(ctx, user); err != nil {
			if errors.Is(err, domain.ErrConflict) {
				return &domain.ValidationError{Fields: map[string]string{"email": "An account with this email already exists"}}
			}
			return err
		}
		if verifyToken, err = s.issueToken(ctx, tx, user.ID, domain.TokenVerifyEmail, verifyTokenTTL); err != nil {
			return err
		}
		sessionToken, err = s.createSession(ctx, tx, user.ID)
		return err
	})
	if err != nil {
		return nil, "", err
	}
	s.sendVerification(ctx, user.Email, verifyToken)
	return user, sessionToken, nil
}

// Login checks credentials and starts a session.
func (s *Service) Login(ctx context.Context, email, password string) (*domain.User, string, error) {
	user, err := s.store.GetUserByEmail(ctx, domain.NormalizeEmail(email))
	if errors.Is(err, domain.ErrNotFound) {
		_ = bcrypt.CompareHashAndPassword(s.dummyHash, []byte(password))
		return nil, "", domain.ErrInvalidCredentials
	} else if err != nil {
		return nil, "", err
	}
	if bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(password)) != nil {
		return nil, "", domain.ErrInvalidCredentials
	}
	token, err := s.createSession(ctx, s.store, user.ID)
	if err != nil {
		return nil, "", err
	}
	return user, token, nil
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

// VerifyEmail consumes a verification token and marks the address verified.
func (s *Service) VerifyEmail(ctx context.Context, token string) (*domain.User, error) {
	var user *domain.User
	err := s.store.InTx(ctx, func(tx store.Store) error {
		t, err := tx.ConsumeUserToken(ctx, hashToken(token), domain.TokenVerifyEmail, s.now())
		if err != nil {
			return err
		}
		if err := tx.SetUserEmailVerified(ctx, t.UserID, s.now()); err != nil {
			return err
		}
		user, err = tx.GetUserByID(ctx, t.UserID)
		return err
	})
	return user, err
}

// ResendVerification issues a fresh verification link (invalidating older ones).
func (s *Service) ResendVerification(ctx context.Context, user *domain.User) error {
	if user.Verified() {
		return nil
	}
	var token string
	err := s.store.InTx(ctx, func(tx store.Store) error {
		if err := tx.DeleteUserTokens(ctx, user.ID, domain.TokenVerifyEmail); err != nil {
			return err
		}
		var err error
		token, err = s.issueToken(ctx, tx, user.ID, domain.TokenVerifyEmail, verifyTokenTTL)
		return err
	})
	if err != nil {
		return err
	}
	s.sendVerification(ctx, user.Email, token)
	return nil
}

// RequestPasswordReset emails a reset link if the account exists. It returns
// nil either way so callers cannot learn which emails are registered.
func (s *Service) RequestPasswordReset(ctx context.Context, email string) error {
	user, err := s.store.GetUserByEmail(ctx, domain.NormalizeEmail(email))
	if errors.Is(err, domain.ErrNotFound) {
		return nil
	} else if err != nil {
		return err
	}
	var token string
	err = s.store.InTx(ctx, func(tx store.Store) error {
		if err := tx.DeleteUserTokens(ctx, user.ID, domain.TokenResetPassword); err != nil {
			return err
		}
		var err error
		token, err = s.issueToken(ctx, tx, user.ID, domain.TokenResetPassword, resetTokenTTL)
		return err
	})
	if err != nil {
		return err
	}
	s.send(ctx, mail.Message{
		To:      user.Email,
		Subject: "Reset your Reflect AR password",
		Body: "Someone asked to reset the password for your Reflect AR account.\n\n" +
			"Reset it here (the link expires in 1 hour):\n" + s.link("/reset-password", token) + "\n\n" +
			"If this wasn't you, you can ignore this email.",
	})
	return nil
}

// ResetPassword consumes a reset token, sets the new password, marks the email
// verified (the user proved they own it) and signs out every session.
func (s *Service) ResetPassword(ctx context.Context, token, newPassword string) error {
	if err := domain.ValidatePassword(newPassword); err != nil {
		return err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(newPassword), s.cfg.BcryptCost)
	if err != nil {
		return fmt.Errorf("hash password: %w", err)
	}
	return s.store.InTx(ctx, func(tx store.Store) error {
		t, err := tx.ConsumeUserToken(ctx, hashToken(token), domain.TokenResetPassword, s.now())
		if err != nil {
			return err
		}
		if err := tx.SetUserPassword(ctx, t.UserID, string(hash), s.now()); err != nil {
			return err
		}
		user, err := tx.GetUserByID(ctx, t.UserID)
		if err != nil {
			return err
		}
		if !user.Verified() {
			if err := tx.SetUserEmailVerified(ctx, user.ID, s.now()); err != nil {
				return err
			}
		}
		return tx.DeleteUserSessions(ctx, t.UserID)
	})
}

// PurgeExpiredSessions deletes expired sessions; run it periodically.
func (s *Service) PurgeExpiredSessions(ctx context.Context) (int64, error) {
	return s.store.DeleteExpiredSessions(ctx, s.now())
}

func (s *Service) createSession(ctx context.Context, st store.Store, userID string) (string, error) {
	token := newToken()
	now := s.now().UTC()
	err := st.CreateSession(ctx, &domain.Session{
		TokenHash: hashToken(token), UserID: userID, ExpiresAt: now.Add(s.cfg.SessionTTL), CreatedAt: now,
	})
	return token, err
}

func (s *Service) issueToken(ctx context.Context, st store.Store, userID string, purpose domain.TokenPurpose, ttl time.Duration) (string, error) {
	token := newToken()
	now := s.now().UTC()
	err := st.CreateUserToken(ctx, &domain.UserToken{
		TokenHash: hashToken(token), UserID: userID, Purpose: purpose, ExpiresAt: now.Add(ttl), CreatedAt: now,
	})
	return token, err
}

func (s *Service) sendVerification(ctx context.Context, email, token string) {
	s.send(ctx, mail.Message{
		To:      email,
		Subject: "Confirm your Reflect AR account",
		Body: "Welcome to Reflect AR!\n\nConfirm your email address here (the link expires in 48 hours):\n" +
			s.link("/verify-email", token),
	})
}

// send delivers email best-effort: a mail outage must not fail signup or
// reveal anything to the caller, so failures are logged, not returned.
func (s *Service) send(ctx context.Context, m mail.Message) {
	if err := s.mailer.Send(ctx, m); err != nil {
		s.log.ErrorContext(ctx, "send email failed", "subject", m.Subject, "err", err)
	}
}

func (s *Service) link(path, token string) string {
	return s.cfg.BaseURL + path + "?token=" + url.QueryEscape(token)
}

func newToken() string {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

func hashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}
