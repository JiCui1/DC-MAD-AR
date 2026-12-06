package sqlstore

import (
	"context"
	"database/sql"
	"time"

	"github.com/JiCui1/reflect/internal/domain"
)

const userColumns = `id, email, password_hash, email_verified_at, created_at, updated_at`

func scanUser(row interface{ Scan(...any) error }) (*domain.User, error) {
	var u domain.User
	var verified sql.NullTime
	if err := row.Scan(&u.ID, &u.Email, &u.PasswordHash, &verified, &u.CreatedAt, &u.UpdatedAt); err != nil {
		return nil, err
	}
	u.EmailVerifiedAt = timePtr(verified)
	u.CreatedAt, u.UpdatedAt = u.CreatedAt.UTC(), u.UpdatedAt.UTC()
	return &u, nil
}

func (s *Store) CreateUser(ctx context.Context, u *domain.User) error {
	_, err := s.q.ExecContext(ctx,
		`INSERT INTO users (`+userColumns+`) VALUES (?, ?, ?, ?, ?, ?)`,
		u.ID, u.Email, u.PasswordHash, nullTime(u.EmailVerifiedAt), u.CreatedAt.UTC(), u.UpdatedAt.UTC())
	return s.mapErr(err)
}

func (s *Store) GetUserByID(ctx context.Context, id string) (*domain.User, error) {
	u, err := scanUser(s.q.QueryRowContext(ctx, `SELECT `+userColumns+` FROM users WHERE id = ?`, id))
	return u, s.mapErr(err)
}

func (s *Store) GetUserByEmail(ctx context.Context, email string) (*domain.User, error) {
	u, err := scanUser(s.q.QueryRowContext(ctx, `SELECT `+userColumns+` FROM users WHERE email = ?`, email))
	return u, s.mapErr(err)
}

func (s *Store) SetUserPassword(ctx context.Context, userID, passwordHash string, at time.Time) error {
	return s.execOne(ctx, `UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`, passwordHash, at.UTC(), userID)
}

func (s *Store) SetUserEmailVerified(ctx context.Context, userID string, at time.Time) error {
	return s.execOne(ctx, `UPDATE users SET email_verified_at = ?, updated_at = ? WHERE id = ?`, at.UTC(), at.UTC(), userID)
}

func nullTime(t *time.Time) sql.NullTime {
	if t == nil {
		return sql.NullTime{}
	}
	return sql.NullTime{Time: t.UTC(), Valid: true}
}

func timePtr(t sql.NullTime) *time.Time {
	if !t.Valid {
		return nil
	}
	v := t.Time.UTC()
	return &v
}
