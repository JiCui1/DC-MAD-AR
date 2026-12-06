// Package domain holds Reflect AR's entities, validation rules and error values.
// It has no I/O and imports no other internal package; everything else depends on it.
package domain

import (
	"errors"
	"sort"
	"strings"
)

// Sentinel errors. Services return these (possibly wrapped); the HTTP layer maps
// them to status codes in one place (httpapi/errors.go). Add a new sentinel here
// and a mapping there rather than returning ad-hoc errors to clients.
var (
	ErrNotFound           = errors.New("not found")
	ErrConflict           = errors.New("conflict")
	ErrUnauthenticated    = errors.New("unauthenticated")
	ErrInvalidCredentials = errors.New("invalid email or password")
	ErrInvalidToken       = errors.New("invalid or expired token")
	ErrEmailNotVerified   = errors.New("email address is not verified")
	ErrTooLarge           = errors.New("payload too large")
)

// ValidationError reports user-correctable input problems, keyed by field name.
type ValidationError struct {
	Fields map[string]string
}

func (e *ValidationError) Error() string {
	keys := make([]string, 0, len(e.Fields))
	for k := range e.Fields {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	parts := make([]string, 0, len(keys))
	for _, k := range keys {
		parts = append(parts, k+": "+e.Fields[k])
	}
	return "validation failed: " + strings.Join(parts, "; ")
}

// Validator collects field errors; call Err() at the end.
type Validator struct {
	fields map[string]string
}

// Check records msg for field when ok is false. The first error per field wins.
func (v *Validator) Check(ok bool, field, msg string) {
	if ok {
		return
	}
	if v.fields == nil {
		v.fields = map[string]string{}
	}
	if _, exists := v.fields[field]; !exists {
		v.fields[field] = msg
	}
}

// Err returns a *ValidationError if any check failed, otherwise nil.
func (v *Validator) Err() error {
	if len(v.fields) == 0 {
		return nil
	}
	return &ValidationError{Fields: v.fields}
}
