// Package httpapi is the JSON HTTP API under /api.
//
// Layout: api.go (routes), handlers_*.go (one file per resource), dto.go
// (wire types), respond.go (JSON + error mapping), middleware.go.
// Handlers stay thin: decode → call a service → encode. Business rules live in
// the services (auth, projects), never here.
package httpapi

import (
	"log/slog"
	"net/http"
	"net/url"
	"strings"

	"github.com/JiCui1/reflect/internal/auth"
	"github.com/JiCui1/reflect/internal/projects"
)

// Config holds HTTP-layer settings.
type Config struct {
	// BaseURL is the public origin of the app (e.g. https://reflect.example.com).
	BaseURL string
	// TrustProxy makes rate limiting use X-Forwarded-For. Enable only behind a proxy you control.
	TrustProxy bool
	// DisableRateLimit turns off auth rate limiting (tests).
	DisableRateLimit bool
}

// API holds handler dependencies.
type API struct {
	auth           *auth.Service
	projects       *projects.Service
	log            *slog.Logger
	baseURL        string
	secureCookies  bool
	allowedOrigins []string
	trustProxy     bool
	authLimiter    *rateLimiter
}

// New creates the API.
func New(authSvc *auth.Service, projectSvc *projects.Service, log *slog.Logger, cfg Config) *API {
	if log == nil {
		log = discardLogger
	}
	base := strings.TrimRight(cfg.BaseURL, "/")
	a := &API{
		auth: authSvc, projects: projectSvc, log: log,
		baseURL:       base,
		secureCookies: strings.HasPrefix(base, "https://"),
		trustProxy:    cfg.TrustProxy,
	}
	if u, err := url.Parse(base); err == nil && u.Host != "" {
		a.allowedOrigins = []string{u.Scheme + "://" + u.Host}
	}
	if !cfg.DisableRateLimit {
		a.authLimiter = newRateLimiter(10, 10) // 10 attempts/minute per IP
	}
	return a
}

// Handler returns the /api handler with middleware applied.
func (a *API) Handler() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/healthz", a.healthz)
	mux.HandleFunc("GET /api/markers", a.listMarkers)

	mux.HandleFunc("POST /api/auth/signup", a.limit(a.signup))
	mux.HandleFunc("POST /api/auth/login", a.limit(a.login))
	mux.HandleFunc("POST /api/auth/logout", a.logout)
	mux.HandleFunc("GET /api/auth/me", a.requireUser(a.me))
	mux.HandleFunc("POST /api/auth/verify-email", a.limit(a.verifyEmail))
	mux.HandleFunc("POST /api/auth/resend-verification", a.requireUser(a.limit(a.resendVerification)))
	mux.HandleFunc("POST /api/auth/forgot-password", a.limit(a.forgotPassword))
	mux.HandleFunc("POST /api/auth/reset-password", a.limit(a.resetPassword))

	mux.HandleFunc("GET /api/projects", a.requireUser(a.listProjects))
	mux.HandleFunc("POST /api/projects", a.requireUser(a.createProject))
	mux.HandleFunc("GET /api/projects/{id}", a.requireUser(a.getProject))
	mux.HandleFunc("PUT /api/projects/{id}", a.requireUser(a.saveProject))
	mux.HandleFunc("DELETE /api/projects/{id}", a.requireUser(a.deleteProject))
	mux.HandleFunc("POST /api/projects/{id}/assets", a.requireUser(a.uploadAsset))
	mux.HandleFunc("DELETE /api/projects/{id}/assets/{assetId}", a.requireUser(a.deleteAsset))
	mux.HandleFunc("GET /api/projects/{id}/thumbnail", a.requireUser(a.getThumbnail))
	mux.HandleFunc("PUT /api/projects/{id}/thumbnail", a.requireUser(a.putThumbnail))
	mux.HandleFunc("DELETE /api/projects/{id}/thumbnail", a.requireUser(a.deleteThumbnail))

	mux.HandleFunc("GET /api/assets/{id}/content", a.assetContent)
	mux.HandleFunc("GET /api/public/projects/{slug}", a.publicProject)

	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		writeAPIError(w, http.StatusNotFound, apiError{Code: "not_found", Message: "No such endpoint."})
	})

	var h http.Handler = mux
	h = a.withUser(h)
	h = a.checkOrigin(h)
	h = securityHeaders(h)
	h = a.logRequests(h)
	return h
}

func (a *API) healthz(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}
