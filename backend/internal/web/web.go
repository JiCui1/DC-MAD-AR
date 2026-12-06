// Package web serves the built frontend (frontend/dist, copied into ./dist by
// `make build`) from inside the Go binary.
//
//   - Static files are served as-is; Vite's hashed /assets/* get long caching.
//   - /v/{slug} serves viewer.html (the AR viewer).
//   - Any other path serves index.html so client-side routing works.
//
// In development the Vite dev server serves the frontend instead, and this
// handler only shows a hint if the frontend has not been built.
package web

import (
	"embed"
	"io/fs"
	"net/http"
	"path"
	"strings"
)

//go:embed all:dist
var embedded embed.FS

// Handler returns the frontend handler.
func Handler() http.Handler {
	dist, err := fs.Sub(embedded, "dist")
	if err != nil {
		panic(err) // the embed directive guarantees dist exists
	}
	files := http.FileServerFS(dist)

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")

		p := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
		if strings.HasPrefix(p, "v/") {
			serveHTML(w, r, dist, "viewer.html")
			return
		}
		if p != "" && !strings.HasSuffix(p, ".html") {
			if st, err := fs.Stat(dist, p); err == nil && !st.IsDir() {
				if strings.HasPrefix(p, "assets/") {
					w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
				}
				files.ServeHTTP(w, r)
				return
			}
			// Missing files with an extension are real 404s, not SPA routes.
			if path.Ext(p) != "" {
				http.NotFound(w, r)
				return
			}
		}
		serveHTML(w, r, dist, "index.html")
	})
}

func serveHTML(w http.ResponseWriter, r *http.Request, dist fs.FS, name string) {
	b, err := fs.ReadFile(dist, name)
	if err != nil {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.WriteHeader(http.StatusServiceUnavailable)
		_, _ = w.Write([]byte("The frontend has not been built.\n\n" +
			"For development, open the Vite dev server (make dev → http://localhost:5173).\n" +
			"For a production binary, run `make build`.\n"))
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	_, _ = w.Write(b)
}
