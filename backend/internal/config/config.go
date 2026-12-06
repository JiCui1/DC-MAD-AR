// Package config loads settings from environment variables. Every setting has
// a development-friendly default; see .env.example for the full list.
package config

import (
	"fmt"
	"log/slog"
	"os"
	"strconv"
	"strings"
	"time"
)

// Config is the application configuration.
type Config struct {
	Addr       string // REFLECT_ADDR
	BaseURL    string // REFLECT_BASE_URL: public URL users open (used in emails and share links)
	DBDriver   string // REFLECT_DB_DRIVER: "sqlite" (mysql planned)
	DBDSN      string // REFLECT_DB_DSN: for sqlite, a file path
	StorageDir string // REFLECT_STORAGE_DIR: uploaded files
	MaxUpload  int64  // REFLECT_MAX_UPLOAD_MB, in bytes after parsing

	SessionTTL time.Duration // REFLECT_SESSION_TTL, Go duration (e.g. 720h)
	TrustProxy bool          // REFLECT_TRUST_PROXY

	SMTPHost string // REFLECT_SMTP_HOST: empty → emails are logged, not sent
	SMTPPort int    // REFLECT_SMTP_PORT
	SMTPUser string // REFLECT_SMTP_USER
	SMTPPass string // REFLECT_SMTP_PASS
	SMTPFrom string // REFLECT_SMTP_FROM

	LogLevel  slog.Level // REFLECT_LOG_LEVEL: debug|info|warn|error
	LogFormat string     // REFLECT_LOG_FORMAT: text|json
}

// Load reads the environment.
func Load() (Config, error) {
	var errs []string
	c := Config{
		Addr:       str("REFLECT_ADDR", ":8080"),
		BaseURL:    strings.TrimRight(str("REFLECT_BASE_URL", "http://localhost:5173"), "/"),
		DBDriver:   str("REFLECT_DB_DRIVER", "sqlite"),
		DBDSN:      str("REFLECT_DB_DSN", "data/reflect.db"),
		StorageDir: str("REFLECT_STORAGE_DIR", "data/blobs"),
		SMTPHost:   str("REFLECT_SMTP_HOST", ""),
		SMTPUser:   str("REFLECT_SMTP_USER", ""),
		SMTPPass:   str("REFLECT_SMTP_PASS", ""),
		SMTPFrom:   str("REFLECT_SMTP_FROM", "Reflect AR <no-reply@localhost>"),
		LogFormat:  str("REFLECT_LOG_FORMAT", "text"),
	}

	maxMB, err := integer("REFLECT_MAX_UPLOAD_MB", 50)
	if err != nil || maxMB <= 0 {
		errs = append(errs, "REFLECT_MAX_UPLOAD_MB must be a positive integer")
	}
	c.MaxUpload = int64(maxMB) << 20

	if c.SMTPPort, err = integer("REFLECT_SMTP_PORT", 587); err != nil {
		errs = append(errs, "REFLECT_SMTP_PORT must be an integer")
	}
	if c.SessionTTL, err = time.ParseDuration(str("REFLECT_SESSION_TTL", "720h")); err != nil || c.SessionTTL <= 0 {
		errs = append(errs, "REFLECT_SESSION_TTL must be a positive Go duration like 720h")
	}
	if c.TrustProxy, err = strconv.ParseBool(str("REFLECT_TRUST_PROXY", "false")); err != nil {
		errs = append(errs, "REFLECT_TRUST_PROXY must be true or false")
	}
	if err := c.LogLevel.UnmarshalText([]byte(str("REFLECT_LOG_LEVEL", "info"))); err != nil {
		errs = append(errs, "REFLECT_LOG_LEVEL must be debug, info, warn or error")
	}
	if c.LogFormat != "text" && c.LogFormat != "json" {
		errs = append(errs, "REFLECT_LOG_FORMAT must be text or json")
	}
	if c.DBDriver != "sqlite" {
		errs = append(errs, fmt.Sprintf("REFLECT_DB_DRIVER %q is not supported (only sqlite)", c.DBDriver))
	}
	if !strings.HasPrefix(c.BaseURL, "http://") && !strings.HasPrefix(c.BaseURL, "https://") {
		errs = append(errs, "REFLECT_BASE_URL must start with http:// or https://")
	}

	if len(errs) > 0 {
		return Config{}, fmt.Errorf("invalid configuration:\n  %s", strings.Join(errs, "\n  "))
	}
	return c, nil
}

func str(key, def string) string {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		return v
	}
	return def
}

func integer(key string, def int) (int, error) {
	v, ok := os.LookupEnv(key)
	if !ok || v == "" {
		return def, nil
	}
	return strconv.Atoi(v)
}
