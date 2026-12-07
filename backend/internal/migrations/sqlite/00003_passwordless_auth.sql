-- +goose Up
-- Existing accounts already proved control of their email through verification,
-- so retain them as verified accounts while removing password hashes entirely.
UPDATE users SET email_verified_at = COALESCE(email_verified_at, updated_at);
ALTER TABLE users DROP COLUMN password_hash;

-- Old verification/reset links must not be usable after the auth model changes.
DELETE FROM user_tokens;

-- +goose Down
-- Password hashes cannot be restored. Reintroduce a nullable compatibility
-- column; reverted applications must require users to establish a password.
ALTER TABLE users ADD COLUMN password_hash TEXT NULL;
