// Package migrations embeds the SQL schema migrations, one directory per dialect.
//
// To change the schema, add a new numbered file (never edit an applied one):
//
//	sqlite/00002_add_something.sql
//
// using goose annotations (-- +goose Up / -- +goose Down). When MySQL support
// lands, every migration gets a mysql/ twin with the same number.
package migrations

import "embed"

//go:embed sqlite/*.sql
var FS embed.FS
