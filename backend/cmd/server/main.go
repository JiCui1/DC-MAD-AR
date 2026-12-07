// Command server runs the Reflect AR API and serves the built frontend.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/JiCui1/reflect/internal/app"
	"github.com/JiCui1/reflect/internal/blob"
	"github.com/JiCui1/reflect/internal/config"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "error:", err)
		os.Exit(1)
	}
}

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	log := newLogger(cfg)
	if len(os.Args) > 1 {
		switch os.Args[1] {
		case "copy-blobs":
			return copyBlobs(cfg, log)
		default:
			return fmt.Errorf("unknown command %q (available: copy-blobs)", os.Args[1])
		}
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	a, err := app.New(ctx, cfg, log)
	if err != nil {
		return err
	}
	defer a.Close()

	go a.RunJanitor(ctx, time.Hour)

	srv := &http.Server{
		Addr:              cfg.Addr,
		Handler:           a.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       10 * time.Minute, // large model uploads on slow connections
		WriteTimeout:      10 * time.Minute,
		IdleTimeout:       2 * time.Minute,
	}

	errCh := make(chan error, 1)
	go func() {
		log.Info("listening", "addr", cfg.Addr, "base_url", cfg.BaseURL)
		errCh <- srv.ListenAndServe()
	}()

	select {
	case err := <-errCh:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
	case <-ctx.Done():
		log.Info("shutting down")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		if err := srv.Shutdown(shutdownCtx); err != nil {
			return fmt.Errorf("shutdown: %w", err)
		}
	}
	return nil
}

// copyBlobs uploads every file under REFLECT_STORAGE_DIR to the configured R2
// bucket, for moving an existing install from local disk to R2. It can be run
// again safely; the local files are left in place.
func copyBlobs(cfg config.Config, log *slog.Logger) error {
	if cfg.BlobDriver != "r2" {
		return errors.New("copy-blobs needs REFLECT_BLOB_DRIVER=r2 and the REFLECT_R2_* settings")
	}
	ctx := context.Background()
	src, err := blob.NewLocal(cfg.StorageDir)
	if err != nil {
		return err
	}
	dst, err := blob.NewR2(ctx, blob.R2Config{
		Endpoint: cfg.R2Endpoint, Bucket: cfg.R2Bucket,
		AccessKeyID: cfg.R2AccessKeyID, SecretAccessKey: cfg.R2SecretAccessKey,
	})
	if err != nil {
		return err
	}
	n, err := blob.CopyAll(ctx, src, dst)
	log.Info("copy-blobs finished", "from", cfg.StorageDir, "bucket", cfg.R2Bucket, "copied", n)
	return err
}

func newLogger(cfg config.Config) *slog.Logger {
	opts := &slog.HandlerOptions{Level: cfg.LogLevel}
	if cfg.LogFormat == "json" {
		return slog.New(slog.NewJSONHandler(os.Stdout, opts))
	}
	return slog.New(slog.NewTextHandler(os.Stdout, opts))
}
