package sqlstore

import (
	"context"
	"database/sql"
	"time"

	"github.com/JiCui1/reflect/internal/domain"
)

func (s *Store) CreateUserToken(ctx context.Context, t *domain.UserToken) error {
	_, err := s.q.ExecContext(ctx,
		`INSERT INTO user_tokens (token_hash, user_id, purpose, expires_at, used_at, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
		t.TokenHash, t.UserID, string(t.Purpose), t.ExpiresAt.UTC(), nullTime(t.UsedAt), t.CreatedAt.UTC())
	return s.mapErr(err)
}

func (s *Store) ConsumeUserToken(ctx context.Context, tokenHash string, purpose domain.TokenPurpose, now time.Time) (*domain.UserToken, error) {
	// The conditional UPDATE is the atomic "claim": two concurrent consumers
	// cannot both see RowsAffected == 1.
	res, err := s.q.ExecContext(ctx,
		`UPDATE user_tokens SET used_at = ?
		 WHERE token_hash = ? AND purpose = ? AND used_at IS NULL AND expires_at > ?`,
		now.UTC(), tokenHash, string(purpose), now.UTC())
	if err != nil {
		return nil, s.mapErr(err)
	}
	if n, err := res.RowsAffected(); err != nil {
		return nil, err
	} else if n == 0 {
		return nil, domain.ErrInvalidToken
	}

	var t domain.UserToken
	var used sql.NullTime
	var p string
	err = s.q.QueryRowContext(ctx,
		`SELECT token_hash, user_id, purpose, expires_at, used_at, created_at FROM user_tokens WHERE token_hash = ?`, tokenHash).
		Scan(&t.TokenHash, &t.UserID, &p, &t.ExpiresAt, &used, &t.CreatedAt)
	if err != nil {
		return nil, s.mapErr(err)
	}
	t.Purpose, t.UsedAt = domain.TokenPurpose(p), timePtr(used)
	t.ExpiresAt, t.CreatedAt = t.ExpiresAt.UTC(), t.CreatedAt.UTC()
	return &t, nil
}

func (s *Store) DeleteUserTokens(ctx context.Context, userID string, purpose domain.TokenPurpose) error {
	_, err := s.q.ExecContext(ctx, `DELETE FROM user_tokens WHERE user_id = ? AND purpose = ?`, userID, string(purpose))
	return s.mapErr(err)
}
