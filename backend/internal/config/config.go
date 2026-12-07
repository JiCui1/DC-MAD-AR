// Package config loads settings from environment variables. Every setting has
// a development-friendly default; see .env.example for the full list.
package config

import (
	"fmt"
	"log/slog"
	"net"
	"net/mail"
	"net/url"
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
	StorageDir string // REFLECT_STORAGE_DIR: uploaded files when BlobDriver is "local"

	BlobDriver        string // REFLECT_BLOB_DRIVER: "local" (disk) or "r2"
	R2AccountID       string // REFLECT_R2_ACCOUNT_ID
	R2Endpoint        string // REFLECT_R2_ENDPOINT: defaults to https://<account>.r2.cloudflarestorage.com
	R2Bucket          string // REFLECT_R2_BUCKET
	R2AccessKeyID     string // REFLECT_R2_ACCESS_KEY_ID
	R2SecretAccessKey string // REFLECT_R2_SECRET_ACCESS_KEY

	MaxUpload           int64 // REFLECT_MAX_UPLOAD_MB, in bytes after parsing: per model file
	MaxProjects         int   // REFLECT_MAX_PROJECTS: per account
	MaxModelsPerProject int   // REFLECT_MAX_MODELS_PER_PROJECT
	MaxStorage          int64 // REFLECT_MAX_STORAGE_MB, in bytes after parsing: per account

	SessionTTL         time.Duration // REFLECT_SESSION_TTL: non-persistent session lifetime
	RememberSessionTTL time.Duration // REFLECT_REMEMBER_SESSION_TTL: persistent session lifetime
	TrustProxy         bool          // REFLECT_TRUST_PROXY

	SMTPHost string // REFLECT_SMTP_HOST: empty → emails are logged, not sent
	SMTPPort int    // REFLECT_SMTP_PORT
	SMTPUser string // REFLECT_SMTP_USER
	SMTPPass string // REFLECT_SMTP_PASS
	SMTPFrom string // REFLECT_SMTP_FROM

	TurnstileSecret    string   // TURNSTILE_SECRET
	TurnstileHostnames []string // TURNSTILE_HOSTNAMES: comma-separated exact hostnames
	TurnstileTestMode  bool     // TURNSTILE_TEST_MODE: local-only Cloudflare test-key support

	LogLevel  slog.Level // REFLECT_LOG_LEVEL: debug|info|warn|error
	LogFormat string     // REFLECT_LOG_FORMAT: text|json
}

// Load reads the environment.
func Load() (Config, error) {
	var errs []string
	var err error
	c := Config{
		Addr:              str("REFLECT_ADDR", ":8080"),
		BaseURL:           strings.TrimRight(str("REFLECT_BASE_URL", "http://localhost:5173"), "/"),
		DBDriver:          str("REFLECT_DB_DRIVER", "sqlite"),
		DBDSN:             str("REFLECT_DB_DSN", "data/reflect.db"),
		StorageDir:        str("REFLECT_STORAGE_DIR", "data/blobs"),
		BlobDriver:        str("REFLECT_BLOB_DRIVER", "local"),
		R2AccountID:       str("REFLECT_R2_ACCOUNT_ID", ""),
		R2Endpoint:        strings.TrimRight(str("REFLECT_R2_ENDPOINT", ""), "/"),
		R2Bucket:          str("REFLECT_R2_BUCKET", ""),
		R2AccessKeyID:     str("REFLECT_R2_ACCESS_KEY_ID", ""),
		R2SecretAccessKey: str("REFLECT_R2_SECRET_ACCESS_KEY", ""),
		SMTPHost:          str("REFLECT_SMTP_HOST", ""),
		SMTPUser:          str("REFLECT_SMTP_USER", ""),
		SMTPPass:          str("REFLECT_SMTP_PASS", ""),
		SMTPFrom:          str("REFLECT_SMTP_FROM", "Reflect AR <no-reply@localhost>"),
		TurnstileSecret:   str("TURNSTILE_SECRET", ""),
		LogFormat:         str("REFLECT_LOG_FORMAT", "text"),
	}
	if c.TurnstileTestMode, err = strconv.ParseBool(str("TURNSTILE_TEST_MODE", "false")); err != nil {
		errs = append(errs, "TURNSTILE_TEST_MODE must be true or false")
	}
	for _, hostname := range strings.Split(str("TURNSTILE_HOSTNAMES", ""), ",") {
		if hostname = strings.ToLower(strings.TrimSpace(hostname)); hostname != "" {
			c.TurnstileHostnames = append(c.TurnstileHostnames, hostname)
		}
	}

	positive := func(key string, def int) int {
		v, err := integer(key, def)
		if err != nil || v <= 0 {
			errs = append(errs, key+" must be a positive integer")
		}
		return v
	}
	c.MaxUpload = int64(positive("REFLECT_MAX_UPLOAD_MB", 25)) << 20
	c.MaxProjects = positive("REFLECT_MAX_PROJECTS", 3)
	c.MaxModelsPerProject = positive("REFLECT_MAX_MODELS_PER_PROJECT", 10)
	c.MaxStorage = int64(positive("REFLECT_MAX_STORAGE_MB", 250)) << 20
	if c.MaxUpload > c.MaxStorage {
		errs = append(errs, "REFLECT_MAX_UPLOAD_MB cannot be larger than REFLECT_MAX_STORAGE_MB")
	}

	switch c.BlobDriver {
	case "local":
	case "r2":
		if c.R2Endpoint == "" && c.R2AccountID != "" {
			c.R2Endpoint = "https://" + c.R2AccountID + ".r2.cloudflarestorage.com"
		}
		for key, v := range map[string]string{
			"REFLECT_R2_ACCOUNT_ID (or REFLECT_R2_ENDPOINT)": c.R2Endpoint,
			"REFLECT_R2_BUCKET":            c.R2Bucket,
			"REFLECT_R2_ACCESS_KEY_ID":     c.R2AccessKeyID,
			"REFLECT_R2_SECRET_ACCESS_KEY": c.R2SecretAccessKey,
		} {
			if v == "" {
				errs = append(errs, key+" is required when REFLECT_BLOB_DRIVER=r2")
			}
		}
		if c.R2Endpoint != "" && !strings.HasPrefix(c.R2Endpoint, "https://") {
			errs = append(errs, "REFLECT_R2_ENDPOINT must start with https://")
		}
	default:
		errs = append(errs, fmt.Sprintf("REFLECT_BLOB_DRIVER %q is not supported (local or r2)", c.BlobDriver))
	}

	if c.SMTPPort, err = integer("REFLECT_SMTP_PORT", 587); err != nil {
		errs = append(errs, "REFLECT_SMTP_PORT must be an integer")
	}
	if c.SessionTTL, err = time.ParseDuration(str("REFLECT_SESSION_TTL", "12h")); err != nil || c.SessionTTL <= 0 {
		errs = append(errs, "REFLECT_SESSION_TTL must be a positive Go duration like 12h")
	}
	if c.RememberSessionTTL, err = time.ParseDuration(str("REFLECT_REMEMBER_SESSION_TTL", "720h")); err != nil || c.RememberSessionTTL <= 0 {
		errs = append(errs, "REFLECT_REMEMBER_SESSION_TTL must be a positive Go duration like 720h")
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
	if c.SMTPHost != "" {
		if _, err := mail.ParseAddress(c.SMTPFrom); err != nil {
			errs = append(errs, `REFLECT_SMTP_FROM must be an email address like "Reflect AR <no-reply@example.com>"`)
		}
	}
	if c.DBDriver != "sqlite" {
		errs = append(errs, fmt.Sprintf("REFLECT_DB_DRIVER %q is not supported (only sqlite)", c.DBDriver))
	}
	if !strings.HasPrefix(c.BaseURL, "http://") && !strings.HasPrefix(c.BaseURL, "https://") {
		errs = append(errs, "REFLECT_BASE_URL must start with http:// or https://")
	}
	baseHostname := ""
	base, baseErr := url.Parse(c.BaseURL)
	if baseErr != nil || base.Hostname() == "" {
		errs = append(errs, "REFLECT_BASE_URL must be a valid URL with a hostname")
	} else {
		baseHostname = strings.ToLower(base.Hostname())
	}
	if len(c.TurnstileHostnames) == 0 && baseHostname != "" {
		c.TurnstileHostnames = []string{baseHostname}
	}
	for _, hostname := range c.TurnstileHostnames {
		if strings.ContainsAny(hostname, "/: ") {
			errs = append(errs, "TURNSTILE_HOSTNAMES must contain hostnames only, without schemes or ports")
			break
		}
		if baseHostname != "" && baseHostname != "localhost" && baseHostname != "127.0.0.1" &&
			(hostname == "localhost" || hostname == "127.0.0.1") {
			errs = append(errs, "TURNSTILE_HOSTNAMES must not include localhost or 127.0.0.1 for a production base URL")
			break
		}
	}
	const cloudflareTestSecret = "1x0000000000000000000000000000000AA"
	if c.TurnstileTestMode {
		if c.TurnstileSecret != cloudflareTestSecret {
			errs = append(errs, "TURNSTILE_TEST_MODE requires Cloudflare's documented always-pass test secret")
		}
		if baseHostname != "localhost" && baseHostname != "127.0.0.1" {
			errs = append(errs, "TURNSTILE_TEST_MODE is only allowed with a localhost REFLECT_BASE_URL")
		}
		if c.TrustProxy {
			errs = append(errs, "TURNSTILE_TEST_MODE cannot be used with REFLECT_TRUST_PROXY=true")
		}
		for _, hostname := range c.TurnstileHostnames {
			if hostname != "localhost" && hostname != "127.0.0.1" {
				errs = append(errs, "TURNSTILE_TEST_MODE only permits localhost and 127.0.0.1 in TURNSTILE_HOSTNAMES")
				break
			}
		}
		addrHost, _, addrErr := net.SplitHostPort(c.Addr)
		if addrErr != nil || (addrHost != "localhost" && addrHost != "127.0.0.1" && addrHost != "::1") {
			errs = append(errs, "TURNSTILE_TEST_MODE requires REFLECT_ADDR to bind to localhost or a loopback IP")
		}
	} else if c.TurnstileSecret == cloudflareTestSecret {
		errs = append(errs, "Cloudflare's test secret requires TURNSTILE_TEST_MODE=true and local-only settings")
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
