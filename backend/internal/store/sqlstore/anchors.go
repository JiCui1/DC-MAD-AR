package sqlstore

import (
	"context"

	"github.com/JiCui1/reflect/internal/domain"
)

const anchorColumns = `id, project_id, asset_id, marker,
	pos_x, pos_y, pos_z, rot_x, rot_y, rot_z, scale_x, scale_y, scale_z,
	sort_order, created_at, updated_at`

func (s *Store) ListAnchorsByProject(ctx context.Context, projectID string) ([]domain.Anchor, error) {
	rows, err := s.q.QueryContext(ctx,
		`SELECT `+anchorColumns+` FROM anchors WHERE project_id = ? ORDER BY sort_order, id`, projectID)
	if err != nil {
		return nil, s.mapErr(err)
	}
	defer rows.Close()

	out := []domain.Anchor{}
	for rows.Next() {
		var a domain.Anchor
		if err := rows.Scan(&a.ID, &a.ProjectID, &a.AssetID, &a.Marker,
			&a.Position.X, &a.Position.Y, &a.Position.Z,
			&a.Rotation.X, &a.Rotation.Y, &a.Rotation.Z,
			&a.Scale.X, &a.Scale.Y, &a.Scale.Z,
			&a.SortOrder, &a.CreatedAt, &a.UpdatedAt); err != nil {
			return nil, err
		}
		a.CreatedAt, a.UpdatedAt = a.CreatedAt.UTC(), a.UpdatedAt.UTC()
		out = append(out, a)
	}
	return out, rows.Err()
}

func (s *Store) ReplaceAnchors(ctx context.Context, projectID string, anchors []domain.Anchor) error {
	if _, err := s.q.ExecContext(ctx, `DELETE FROM anchors WHERE project_id = ?`, projectID); err != nil {
		return s.mapErr(err)
	}
	for _, a := range anchors {
		_, err := s.q.ExecContext(ctx,
			`INSERT INTO anchors (`+anchorColumns+`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			a.ID, projectID, a.AssetID, a.Marker,
			a.Position.X, a.Position.Y, a.Position.Z,
			a.Rotation.X, a.Rotation.Y, a.Rotation.Z,
			a.Scale.X, a.Scale.Y, a.Scale.Z,
			a.SortOrder, a.CreatedAt.UTC(), a.UpdatedAt.UTC())
		if err != nil {
			return s.mapErr(err)
		}
	}
	return nil
}
