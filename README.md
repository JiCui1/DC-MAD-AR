# Reflect AR

Reflect AR is a no-code platform for browser-based augmented reality. Upload a 3D
model, pin it to a printable marker, position it in the 3D editor, and share a
link. Anyone who opens the link on a phone and points the camera at the
printed marker sees your model in AR, with no app to install.

The AR experience runs in the browser using A-Frame and AR.js. It uses web
camera access and pattern-marker tracking; it does not depend on native iOS
ARKit or Android ARCore APIs, or require a platform-specific app. It should
work in a compatible browser that supports camera access and WebGL, after the
user grants permission. Camera access requires HTTPS except on localhost.

## Quick start

Requirements: Go 1.26+, Node 22+ and pnpm.

```bash
make setup   # install dependencies
make dev     # API on :8080, app on http://localhost:5173
```

No database server is needed: data lives in `./data/` (SQLite and uploaded files).
In development, sign-in emails are printed to the terminal instead of being
sent. Enter your email in the app, then open the magic link from the log. Add
the Turnstile secret from the Cloudflare dashboard as `TURNSTILE_SECRET` in
your ignored `.env` file; never put the secret in frontend configuration.

### Production

```bash
make build                 # → bin/reflect (single binary, frontend embedded)
cp .env.example .env       # set REFLECT_BASE_URL and SMTP settings
./bin/reflect
```

Serve it over HTTPS (phones only grant camera access on secure origins).
Configuration is entirely through environment variables; see `.env.example`.

## How it works

1. **Create a project** and upload `.glb` models.
2. **Place** a model on a marker (Hiro, A–E). It's automatically scaled to
   stand on the marker; then move, rotate and scale it with the gizmo or the inspector.
3. **Publish** to get a share link and QR code, and **print the markers** from
   the Markers page.
4. Viewers open the link, allow the camera, and point it at a marker.

## Current status

The core authoring and sharing flow is implemented: passwordless email-link
accounts, project management, `.glb` uploads, marker
placement and transform editing, publishing, and the browser-based AR viewer.
The built-in marker catalog contains Hiro plus five Reflect AR pattern markers
(A–E); only Hiro is the standard marker commonly shown in AR.js examples.

This is an early, single-server application rather than a fully validated
production AR service. Although the viewer is web-based and does not rely on
native iOS or Android AR frameworks, browser camera/WebGL support and device
performance still vary. Physical marker detection has not yet been verified
across real phones and browsers. The viewer loads its AR libraries from a CDN,
so it also needs network access to those scripts. SQLite is the only supported
database (uploaded files go on local disk or Cloudflare R2); MySQL, custom marker creation,
image tracking, GPS anchors, teams, and billing are not implemented.

## Development

| | |
|---|---|
| `make test` | Go + frontend unit tests |
| `make lint` | Formatting, vet, Biome, TypeScript |
| `make e2e` | Playwright browser tests against the production binary |

Architecture, conventions and recipes are in [AGENTS.md](AGENTS.md). Current
project status and planned features are tracked in [PROGRESS.md](PROGRESS.md).

## Credits

Reflect AR is a ground-up rebuild of a project first designed and built in 2021
by Durham College students Dana Carroll, Simran Garcha, Heather Grandovec and
Jiahua Cui, under the guidance of professors Linda Cheng and Stuart Sackler.
