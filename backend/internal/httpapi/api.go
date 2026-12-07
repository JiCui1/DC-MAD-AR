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
	"time"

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
	DisableRateLimit    bool
	TurnstileSecret     string
	TurnstileHostnames  []string
	TurnstileTestMode   bool
	TurnstileHTTPClient *http.Client
}

// API holds handler dependencies.
type API struct {
	auth                *auth.Service
	projects            *projects.Service
	log                 *slog.Logger
	baseURL             string
	secureCookies       bool
	allowedOrigins      []string
	trustProxy          bool
	authLimiter         *rateLimiter
	turnstileSecret     string
	turnstileHostnames  map[string]struct{}
	turnstileTestMode   bool
	turnstileHTTPClient *http.Client
}

// New creates the API.
func New(authSvc *auth.Service, projectSvc *projects.Service, log *slog.Logger, cfg Config) *API {
	if log == nil {
		log = discardLogger
	}
	base := strings.TrimRight(cfg.BaseURL, "/")
	turnstileHostnames := make(map[string]struct{}, len(cfg.TurnstileHostnames))
	for _, hostname := range cfg.TurnstileHostnames {
		hostname = strings.ToLower(strings.TrimSpace(hostname))
		if hostname != "" {
			turnstileHostnames[hostname] = struct{}{}
		}
	}
	turnstileClient := cfg.TurnstileHTTPClient
	if turnstileClient == nil {
		turnstileClient = &http.Client{Timeout: 10 * time.Second}
	}
	a := &API{
		auth: authSvc, projects: projectSvc, log: log,
		baseURL:             base,
		secureCookies:       strings.HasPrefix(base, "https://"),
		trustProxy:          cfg.TrustProxy,
		turnstileSecret:     cfg.TurnstileSecret,
		turnstileHostnames:  turnstileHostnames,
		turnstileTestMode:   cfg.TurnstileTestMode,
		turnstileHTTPClient: turnstileClient,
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

	mux.HandleFunc("POST /api/auth/magic-link", a.limit(a.requestMagicLink))
	mux.HandleFunc("POST /api/auth/magic-link/consume", a.limit(a.consumeMagicLink))
	mux.HandleFunc("POST /api/auth/logout", a.logout)
	mux.HandleFunc("GET /api/auth/me", a.requireUser(a.me))

	mux.HandleFunc("GET /api/usage", a.requireUser(a.usage))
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
