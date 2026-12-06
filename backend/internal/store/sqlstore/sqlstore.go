// Package sqlstore implements store.Store on database/sql.
//
// All SQL here is written to be portable between SQLite and MySQL:
// '?' placeholders, app-generated IDs, no RETURNING, no engine-specific
// functions. Engine-specific bits (DSN, driver, error codes, migrations)
// live in dialect_*.go files. To add MySQL, add dialect_mysql.go plus
// migrations/mysql and run the existing tests against it.
package sqlstore

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io/fs"

	"github.com/pressly/goose/v3"

	"github.com/JiCui1/reflect/internal/domain"
	"github.com/JiCui1/reflect/internal/store"
)

// querier is satisfied by both *sql.DB and *sql.Tx.
type querier interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

// dialect captures the few engine-specific behaviours.
type dialect struct {
	name              string
	gooseDialect      goose.Dialect
	migrations        fs.FS
	isUniqueViolation func(error) bool
}

// Store is a store.Store backed by a SQL database.
type Store struct {
	db      *sql.DB
	q       querier
	dialect dialect
}

var _ store.Store = (*Store)(nil)

// DB exposes the underlying pool (for health checks and tests).
func (s *Store) DB() *sql.DB { return s.db }

// Close closes the connection pool.
func (s *Store) Close() error { return s.db.Close() }

// Migrate applies all pending migrations for this store's dialect.
func (s *Store) Migrate(ctx context.Context) error {
	p, err := goose.NewProvider(s.dialect.gooseDialect, s.db, s.dialect.migrations)
	if err != nil {
		return fmt.Errorf("init migrations: %w", err)
	}
	if _, err := p.Up(ctx); err != nil {
		return fmt.Errorf("apply migrations: %w", err)
	}
	return nil
}

// InTx implements store.Store.
func (s *Store) InTx(ctx context.Context, fn func(tx store.Store) error) error {
	if _, nested := s.q.(*sql.Tx); nested {
		return fn(s) // already inside a transaction; join it
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin tx: %w", err)
	}
	if err := fn(&Store{db: s.db, q: tx, dialect: s.dialect}); err != nil {
		_ = tx.Rollback()
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit tx: %w", err)
	}
	return nil
}

// mapErr converts driver errors into domain errors.
func (s *Store) mapErr(err error) error {
	switch {
	case err == nil:
		return nil
	case errors.Is(err, sql.ErrNoRows):
		return domain.ErrNotFound
	case s.dialect.isUniqueViolation(err):
		return fmt.Errorf("%w: %v", domain.ErrConflict, err)
	default:
		return err
	}
}

// execOne runs a statement that must affect exactly one row.
func (s *Store) execOne(ctx context.Context, query string, args ...any) error {
	res, err := s.q.ExecContext(ctx, query, args...)
	if err != nil {
		return s.mapErr(err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if n == 0 {
		return domain.ErrNotFound
	}
	return nil
}
