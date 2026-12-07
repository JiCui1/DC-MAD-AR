// Package store defines the persistence interface used by services.
//
// Implementations live in sub-packages (sqlstore). Conventions every
// implementation must follow:
//   - Missing rows return domain.ErrNotFound.
//   - Unique-constraint violations return domain.ErrConflict.
//   - Store methods do not enforce authorization; services do.
//   - Times are stored and returned in UTC.
package store

import (
	"context"
	"time"

	"github.com/JiCui1/reflect/internal/domain"
)

// Store is the full persistence API. Use InTx for multi-statement writes.
type Store interface {
	Users
	Sessions
	UserTokens
	Projects
	Assets
	Anchors

	// InTx runs fn inside a transaction. The Store passed to fn is bound to the
	// transaction: use it (not the outer Store) for every call inside fn.
	// The transaction commits if fn returns nil and rolls back otherwise.
	InTx(ctx context.Context, fn func(tx Store) error) error
}

type Users interface {
	CreateUser(ctx context.Context, u *domain.User) error
	GetUserByID(ctx context.Context, id string) (*domain.User, error)
	GetUserByEmail(ctx context.Context, email string) (*domain.User, error)
	SetUserEmailVerified(ctx context.Context, userID string, at time.Time) error
}

type Sessions interface {
	CreateSession(ctx context.Context, s *domain.Session) error
	GetSession(ctx context.Context, tokenHash string) (*domain.Session, error)
	DeleteSession(ctx context.Context, tokenHash string) error
	DeleteUserSessions(ctx context.Context, userID string) error
	DeleteExpiredSessions(ctx context.Context, now time.Time) (int64, error)
}

type UserTokens interface {
	CreateUserToken(ctx context.Context, t *domain.UserToken) error
	// ConsumeUserToken atomically marks a valid (matching purpose, unused,
	// unexpired) token as used and returns it. Otherwise domain.ErrInvalidToken.
	ConsumeUserToken(ctx context.Context, tokenHash string, purpose domain.TokenPurpose, now time.Time) (*domain.UserToken, error)
	DeleteUserTokens(ctx context.Context, userID string, purpose domain.TokenPurpose) error
}

type Projects interface {
	CreateProject(ctx context.Context, p *domain.Project) error
	GetProject(ctx context.Context, id string) (*domain.Project, error)
	GetProjectBySlug(ctx context.Context, slug string) (*domain.Project, error)
	ListProjectsByOwner(ctx context.Context, ownerID string) ([]domain.ProjectSummary, error)
	CountProjectsByOwner(ctx context.Context, ownerID string) (int, error)
	UpdateProject(ctx context.Context, p *domain.Project) error
	// SetProjectThumbnail records when the preview image changed (nil: removed).
	// It does not bump updated_at: previews are derived, not edits.
	SetProjectThumbnail(ctx context.Context, id string, at *time.Time) error
	DeleteProject(ctx context.Context, id string) error
}

type Assets interface {
	CreateAsset(ctx context.Context, a *domain.Asset) error
	GetAsset(ctx context.Context, id string) (*domain.Asset, error)
	ListAssetsByProject(ctx context.Context, projectID string) ([]domain.Asset, error)
	CountAssetsByProject(ctx context.Context, projectID string) (int, error)
	// SumAssetBytesByOwner is the total size of every asset in the owner's projects.
	SumAssetBytesByOwner(ctx context.Context, ownerID string) (int64, error)
	DeleteAsset(ctx context.Context, id string) error
}

type Anchors interface {
	ListAnchorsByProject(ctx context.Context, projectID string) ([]domain.Anchor, error)
	// ReplaceAnchors deletes all of a project's anchors and inserts the given ones.
	// Call it inside InTx.
	ReplaceAnchors(ctx context.Context, projectID string, anchors []domain.Anchor) error
}
