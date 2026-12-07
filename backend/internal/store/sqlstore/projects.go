package sqlstore

import (
	"context"
	"database/sql"
	"time"

	"github.com/JiCui1/reflect/internal/domain"
)

const projectColumns = `id, owner_id, title, slug, tracking_mode, published, thumbnail_updated_at, created_at, updated_at`

func scanProjectInto(row interface{ Scan(...any) error }, p *domain.Project, extra ...any) error {
	var mode string
	var thumb sql.NullTime
	dest := append([]any{&p.ID, &p.OwnerID, &p.Title, &p.Slug, &mode, &p.Published, &thumb, &p.CreatedAt, &p.UpdatedAt}, extra...)
	if err := row.Scan(dest...); err != nil {
		return err
	}
	p.TrackingMode = domain.TrackingMode(mode)
	p.ThumbnailAt = timePtr(thumb)
	p.CreatedAt, p.UpdatedAt = p.CreatedAt.UTC(), p.UpdatedAt.UTC()
	return nil
}

func (s *Store) CreateProject(ctx context.Context, p *domain.Project) error {
	_, err := s.q.ExecContext(ctx,
		`INSERT INTO projects (`+projectColumns+`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		p.ID, p.OwnerID, p.Title, p.Slug, string(p.TrackingMode), p.Published, nullTime(p.ThumbnailAt), p.CreatedAt.UTC(), p.UpdatedAt.UTC())
	return s.mapErr(err)
}

func (s *Store) GetProject(ctx context.Context, id string) (*domain.Project, error) {
	var p domain.Project
	err := scanProjectInto(s.q.QueryRowContext(ctx, `SELECT `+projectColumns+` FROM projects WHERE id = ?`, id), &p)
	if err != nil {
		return nil, s.mapErr(err)
	}
	return &p, nil
}

func (s *Store) GetProjectBySlug(ctx context.Context, slug string) (*domain.Project, error) {
	var p domain.Project
	err := scanProjectInto(s.q.QueryRowContext(ctx, `SELECT `+projectColumns+` FROM projects WHERE slug = ?`, slug), &p)
	if err != nil {
		return nil, s.mapErr(err)
	}
	return &p, nil
}

func (s *Store) CountProjectsByOwner(ctx context.Context, ownerID string) (int, error) {
	var n int
	err := s.q.QueryRowContext(ctx, `SELECT COUNT(*) FROM projects WHERE owner_id = ?`, ownerID).Scan(&n)
	return n, s.mapErr(err)
}

func (s *Store) ListProjectsByOwner(ctx context.Context, ownerID string) ([]domain.ProjectSummary, error) {
	rows, err := s.q.QueryContext(ctx, `
		SELECT `+projectColumns+`,
		       (SELECT COUNT(*) FROM assets a WHERE a.project_id = projects.id),
		       (SELECT COUNT(*) FROM anchors n WHERE n.project_id = projects.id)
		FROM projects
		WHERE owner_id = ?
		ORDER BY updated_at DESC, id`, ownerID)
	if err != nil {
		return nil, s.mapErr(err)
	}
	defer rows.Close()

	out := []domain.ProjectSummary{}
	for rows.Next() {
		var ps domain.ProjectSummary
		if err := scanProjectInto(rows, &ps.Project, &ps.AssetCount, &ps.AnchorCount); err != nil {
			return nil, err
		}
		out = append(out, ps)
	}
	return out, rows.Err()
}

func (s *Store) UpdateProject(ctx context.Context, p *domain.Project) error {
	return s.execOne(ctx,
		`UPDATE projects SET title = ?, tracking_mode = ?, published = ?, updated_at = ? WHERE id = ?`,
		p.Title, string(p.TrackingMode), p.Published, p.UpdatedAt.UTC(), p.ID)
}

func (s *Store) DeleteProject(ctx context.Context, id string) error {
	return s.execOne(ctx, `DELETE FROM projects WHERE id = ?`, id)
}

func (s *Store) SetProjectThumbnail(ctx context.Context, id string, at *time.Time) error {
	return s.execOne(ctx, `UPDATE projects SET thumbnail_updated_at = ? WHERE id = ?`, nullTime(at), id)
}
