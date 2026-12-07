package config

import "testing"

func TestProductionTurnstileHostnameConfig(t *testing.T) {
	t.Setenv("REFLECT_BASE_URL", "https://ar.jiahuacui.com")
	t.Setenv("TURNSTILE_HOSTNAMES", "ar.jiahuacui.com")
	clearTurnstileTestSettings(t)
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if len(cfg.TurnstileHostnames) != 1 || cfg.TurnstileHostnames[0] != "ar.jiahuacui.com" {
		t.Fatalf("Turnstile hostnames = %v", cfg.TurnstileHostnames)
	}
}

func TestProductionTurnstileRejectsLocalhost(t *testing.T) {
	t.Setenv("REFLECT_BASE_URL", "https://ar.jiahuacui.com")
	t.Setenv("TURNSTILE_HOSTNAMES", "ar.jiahuacui.com,localhost,127.0.0.1")
	clearTurnstileTestSettings(t)
	if _, err := Load(); err == nil {
		t.Fatal("production Turnstile hostnames must not include localhost")
	}
}

func TestTurnstileTestModeIsRestrictedToLocalDevelopment(t *testing.T) {
	t.Setenv("REFLECT_BASE_URL", "http://localhost:5173")
	t.Setenv("REFLECT_ADDR", "127.0.0.1:8080")
	t.Setenv("REFLECT_TRUST_PROXY", "false")
	t.Setenv("TURNSTILE_HOSTNAMES", "localhost,127.0.0.1")
	t.Setenv("TURNSTILE_SECRET", "1x0000000000000000000000000000000AA")
	t.Setenv("TURNSTILE_TEST_MODE", "true")
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if !cfg.TurnstileTestMode {
		t.Fatal("Turnstile test mode should be enabled")
	}

	t.Setenv("REFLECT_BASE_URL", "https://ar.jiahuacui.com")
	if _, err := Load(); err == nil {
		t.Fatal("Turnstile test mode must be rejected for production hostnames")
	}
}

func clearTurnstileTestSettings(t *testing.T) {
	t.Helper()
	t.Setenv("TURNSTILE_SECRET", "")
	t.Setenv("TURNSTILE_TEST_MODE", "false")
	t.Setenv("REFLECT_TRUST_PROXY", "false")
	t.Setenv("REFLECT_ADDR", "127.0.0.1:8080")
}

func TestSMTPFromMustBeAnAddress(t *testing.T) {
	clearTurnstileTestSettings(t)
	t.Setenv("REFLECT_SMTP_HOST", "smtp.mx.cloudflare.net")
	t.Setenv("REFLECT_SMTP_FROM", "Reflect AR <no-reply@ar.jiahuacui.com>")
	if _, err := Load(); err != nil {
		t.Fatal(err)
	}
	t.Setenv("REFLECT_SMTP_FROM", "Reflect AR")
	if _, err := Load(); err == nil {
		t.Fatal("REFLECT_SMTP_FROM without an address must be rejected")
	}
}

func TestR2DriverRequiresCredentials(t *testing.T) {
	clearTurnstileTestSettings(t)
	t.Setenv("REFLECT_BLOB_DRIVER", "r2")
	t.Setenv("REFLECT_R2_ACCOUNT_ID", "abc123")
	t.Setenv("REFLECT_R2_ENDPOINT", "")
	t.Setenv("REFLECT_R2_BUCKET", "reflect")
	t.Setenv("REFLECT_R2_ACCESS_KEY_ID", "")
	t.Setenv("REFLECT_R2_SECRET_ACCESS_KEY", "")
	if _, err := Load(); err == nil {
		t.Fatal("r2 without access keys must be rejected")
	}
	t.Setenv("REFLECT_R2_ACCESS_KEY_ID", "key")
	t.Setenv("REFLECT_R2_SECRET_ACCESS_KEY", "secret")
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.R2Endpoint != "https://abc123.r2.cloudflarestorage.com" {
		t.Fatalf("endpoint = %q", cfg.R2Endpoint)
	}
}

func TestStorageLimitDefaults(t *testing.T) {
	clearTurnstileTestSettings(t)
	for _, k := range []string{"REFLECT_MAX_UPLOAD_MB", "REFLECT_MAX_PROJECTS", "REFLECT_MAX_MODELS_PER_PROJECT", "REFLECT_MAX_STORAGE_MB"} {
		t.Setenv(k, "")
	}
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.MaxUpload != 25<<20 || cfg.MaxProjects != 3 || cfg.MaxModelsPerProject != 10 || cfg.MaxStorage != 250<<20 {
		t.Fatalf("defaults = %d %d %d %d", cfg.MaxUpload, cfg.MaxProjects, cfg.MaxModelsPerProject, cfg.MaxStorage)
	}
	t.Setenv("REFLECT_MAX_UPLOAD_MB", "300")
	if _, err := Load(); err == nil {
		t.Fatal("a file limit above the storage limit must be rejected")
	}
}
