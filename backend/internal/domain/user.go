package domain

import (
	"net/mail"
	"strings"
	"time"
)

// User is an account holder who owns projects.
type User struct {
	ID              string
	Email           string
	EmailVerifiedAt *time.Time
	CreatedAt       time.Time
	UpdatedAt       time.Time
}

// Verified reports whether the user has confirmed their email address.
func (u *User) Verified() bool { return u.EmailVerifiedAt != nil }

// Session is a logged-in browser. Only the SHA-256 of the cookie token is stored.
type Session struct {
	TokenHash string
	UserID    string
	ExpiresAt time.Time
	CreatedAt time.Time
}

// TokenPurpose distinguishes single-use emailed tokens.
type TokenPurpose string

const (
	TokenMagicLogin TokenPurpose = "magic_login"
)

// UserToken is a single-use, expiring token sent by email. Only its hash is stored.
type UserToken struct {
	TokenHash string
	UserID    string
	Purpose   TokenPurpose
	ExpiresAt time.Time
	UsedAt    *time.Time
	CreatedAt time.Time
}

const EmailMaxLen = 254

// NormalizeEmail trims and lower-cases an email address for storage and lookup.
func NormalizeEmail(email string) string {
	return strings.ToLower(strings.TrimSpace(email))
}

// ValidateEmail checks an email address for passwordless sign-in.
func ValidateEmail(email string) error {
	var v Validator
	v.Check(email != "", "email", "Email is required")
	v.Check(len(email) <= EmailMaxLen && isEmail(email), "email", "Enter a valid email address")
	return v.Err()
}

func isEmail(s string) bool {
	addr, err := mail.ParseAddress(s)
	return err == nil && addr.Address == s && strings.Contains(s, "@")
}
