-- +goose Up
-- When the project's preview image was last replaced; NULL means no preview.
-- The image itself lives in blob storage at projects/<id>/thumbnail.png.
ALTER TABLE projects ADD COLUMN thumbnail_updated_at DATETIME NULL;

-- +goose Down
ALTER TABLE projects DROP COLUMN thumbnail_updated_at;
