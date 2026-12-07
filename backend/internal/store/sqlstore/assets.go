package sqlstore

import (
	"context"

	"github.com/JiCui1/reflect/internal/domain"
)

const assetColumns = `id, project_id, filename, storage_key, content_type, size_bytes, created_at`

func scanAsset(row interface{ Scan(...any) error }) (domain.Asset, error) {
	var a domain.Asset
	err := row.Scan(&a.ID, &a.ProjectID, &a.Filename, &a.StorageKey, &a.ContentType, &a.SizeBytes, &a.CreatedAt)
	a.CreatedAt = a.CreatedAt.UTC()
	return a, err
}

func (s *Store) CreateAsset(ctx context.Context, a *domain.Asset) error {
	_, err := s.q.ExecContext(ctx,
		`INSERT INTO assets (`+assetColumns+`) VALUES (?, ?, ?, ?, ?, ?, ?)`,
		a.ID, a.ProjectID, a.Filename, a.StorageKey, a.ContentType, a.SizeBytes, a.CreatedAt.UTC())
	return s.mapErr(err)
}

func (s *Store) GetAsset(ctx context.Context, id string) (*domain.Asset, error) {
	a, err := scanAsset(s.q.QueryRowContext(ctx, `SELECT `+assetColumns+` FROM assets WHERE id = ?`, id))
	if err != nil {
		return nil, s.mapErr(err)
	}
	return &a, nil
}

func (s *Store) ListAssetsByProject(ctx context.Context, projectID string) ([]domain.Asset, error) {
	rows, err := s.q.QueryContext(ctx,
		`SELECT `+assetColumns+` FROM assets WHERE project_id = ? ORDER BY created_at, id`, projectID)
	if err != nil {
		return nil, s.mapErr(err)
	}
	defer rows.Close()
	out := []domain.Asset{}
	for rows.Next() {
		a, err := scanAsset(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

func (s *Store) CountAssetsByProject(ctx context.Context, projectID string) (int, error) {
	var n int
	err := s.q.QueryRowContext(ctx, `SELECT COUNT(*) FROM assets WHERE project_id = ?`, projectID).Scan(&n)
	return n, s.mapErr(err)
}

func (s *Store) SumAssetBytesByOwner(ctx context.Context, ownerID string) (int64, error) {
	var n int64
	err := s.q.QueryRowContext(ctx, `
		SELECT COALESCE(SUM(a.size_bytes), 0)
		FROM assets a JOIN projects p ON p.id = a.project_id
		WHERE p.owner_id = ?`, ownerID).Scan(&n)
	return n, s.mapErr(err)
}

func (s *Store) DeleteAsset(ctx context.Context, id string) error {
	return s.execOne(ctx, `DELETE FROM assets WHERE id = ?`, id)
}
