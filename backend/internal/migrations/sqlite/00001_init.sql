-- +goose Up
-- Portability notes (for the future MySQL twin of this file):
--   * IDs are app-generated strings; use VARCHAR(32) in MySQL.
--   * DATETIME columns hold UTC times.
--   * Booleans are INTEGER 0/1 here, TINYINT(1)/BOOLEAN in MySQL.

CREATE TABLE users (
    id                TEXT PRIMARY KEY,
    email             TEXT NOT NULL UNIQUE,
    password_hash     TEXT NOT NULL,
    email_verified_at DATETIME NULL,
    created_at        DATETIME NOT NULL,
    updated_at        DATETIME NOT NULL
);

CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at DATETIME NOT NULL,
    created_at DATETIME NOT NULL
);
CREATE INDEX sessions_user_id_idx ON sessions (user_id);
CREATE INDEX sessions_expires_at_idx ON sessions (expires_at);

CREATE TABLE user_tokens (
    token_hash TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    purpose    TEXT NOT NULL,
    expires_at DATETIME NOT NULL,
    used_at    DATETIME NULL,
    created_at DATETIME NOT NULL
);
CREATE INDEX user_tokens_user_purpose_idx ON user_tokens (user_id, purpose);

CREATE TABLE projects (
    id            TEXT PRIMARY KEY,
    owner_id      TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title         TEXT NOT NULL,
    slug          TEXT NOT NULL UNIQUE,
    tracking_mode TEXT NOT NULL,
    published     INTEGER NOT NULL DEFAULT 0,
    created_at    DATETIME NOT NULL,
    updated_at    DATETIME NOT NULL
);
CREATE INDEX projects_owner_id_idx ON projects (owner_id, updated_at);

CREATE TABLE assets (
    id           TEXT PRIMARY KEY,
    project_id   TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    filename     TEXT NOT NULL,
    storage_key  TEXT NOT NULL UNIQUE,
    content_type TEXT NOT NULL,
    size_bytes   INTEGER NOT NULL,
    created_at   DATETIME NOT NULL
);
CREATE INDEX assets_project_id_idx ON assets (project_id);

CREATE TABLE anchors (
    id         TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    asset_id   TEXT NOT NULL REFERENCES assets (id) ON DELETE CASCADE,
    marker     TEXT NOT NULL,
    pos_x      REAL NOT NULL,
    pos_y      REAL NOT NULL,
    pos_z      REAL NOT NULL,
    rot_x      REAL NOT NULL,
    rot_y      REAL NOT NULL,
    rot_z      REAL NOT NULL,
    scale_x    REAL NOT NULL,
    scale_y    REAL NOT NULL,
    scale_z    REAL NOT NULL,
    sort_order INTEGER NOT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    UNIQUE (project_id, marker)
);

-- +goose Down
DROP TABLE anchors;
DROP TABLE assets;
DROP TABLE projects;
DROP TABLE user_tokens;
DROP TABLE sessions;
DROP TABLE users;
