// Package app wires concrete implementations together. It is the only package
// that knows about every other package; add new dependencies here.
package app

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/JiCui1/reflect/internal/auth"
	"github.com/JiCui1/reflect/internal/blob"
	"github.com/JiCui1/reflect/internal/config"
	"github.com/JiCui1/reflect/internal/httpapi"
	"github.com/JiCui1/reflect/internal/mail"
	"github.com/JiCui1/reflect/internal/projects"
	"github.com/JiCui1/reflect/internal/store/sqlstore"
	"github.com/JiCui1/reflect/internal/web"
)

// App is a fully wired Reflect AR server.
type App struct {
	Auth     *auth.Service
	Projects *projects.Service
	handler  http.Handler
	store    *sqlstore.Store
	log      *slog.Logger
}

// New opens the database (applying migrations), storage and mailer, and builds the HTTP handler.
func New(ctx context.Context, cfg config.Config, log *slog.Logger) (*App, error) {
	st, err := sqlstore.OpenSQLite(ctx, cfg.DBDSN)
	if err != nil {
		return nil, err
	}
	var blobs blob.Store
	switch cfg.BlobDriver {
	case "r2":
		blobs, err = blob.NewR2(ctx, blob.R2Config{
			Endpoint: cfg.R2Endpoint, Bucket: cfg.R2Bucket,
			AccessKeyID: cfg.R2AccessKeyID, SecretAccessKey: cfg.R2SecretAccessKey,
		})
	default:
		blobs, err = blob.NewLocal(cfg.StorageDir)
	}
	if err != nil {
		_ = st.Close()
		return nil, err
	}
	log.Info("blob storage", "driver", cfg.BlobDriver, "bucket", cfg.R2Bucket, "dir", cfg.StorageDir)

	var mailer mail.Mailer = mail.LogMailer{Log: log}
	if cfg.SMTPHost != "" {
		mailer = mail.SMTPMailer{Host: cfg.SMTPHost, Port: cfg.SMTPPort, Username: cfg.SMTPUser, Password: cfg.SMTPPass, From: cfg.SMTPFrom}
	} else {
		log.Warn("REFLECT_SMTP_HOST not set: emails will be printed to the log instead of sent")
	}

	authSvc := auth.New(st, mailer, log, auth.Config{
		BaseURL: cfg.BaseURL, SessionTTL: cfg.SessionTTL, RememberSessionTTL: cfg.RememberSessionTTL,
	})
	projectSvc := projects.New(st, blobs, log, projects.Limits{
		MaxUploadBytes: cfg.MaxUpload, MaxProjects: cfg.MaxProjects,
		MaxAssetsPerProject: cfg.MaxModelsPerProject, MaxStorageBytes: cfg.MaxStorage,
	})
	api := httpapi.New(authSvc, projectSvc, log, httpapi.Config{
		BaseURL: cfg.BaseURL, TrustProxy: cfg.TrustProxy,
		TurnstileSecret: cfg.TurnstileSecret, TurnstileHostnames: cfg.TurnstileHostnames,
		TurnstileTestMode: cfg.TurnstileTestMode,
	})

	apiHandler := api.Handler()
	webHandler := web.Handler()
	root := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/") {
			apiHandler.ServeHTTP(w, r)
			return
		}
		webHandler.ServeHTTP(w, r)
	})

	return &App{Auth: authSvc, Projects: projectSvc, handler: root, store: st, log: log}, nil
}

// Handler is the root HTTP handler (API + frontend).
func (a *App) Handler() http.Handler { return a.handler }

// RunJanitor purges expired sessions periodically until ctx is cancelled.
func (a *App) RunJanitor(ctx context.Context, every time.Duration) {
	t := time.NewTicker(every)
	defer t.Stop()
	for {
		if n, err := a.Auth.PurgeExpiredSessions(ctx); err != nil && ctx.Err() == nil {
			a.log.Error("purge sessions failed", "err", err)
		} else if n > 0 {
			a.log.Info("purged expired sessions", "count", n)
		}
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

// Close releases resources.
func (a *App) Close() error {
	if err := a.store.Close(); err != nil {
		return fmt.Errorf("close store: %w", err)
	}
	return nil
}
