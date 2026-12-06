# Reflect

![Reflect logo](frontend/public/logo.png)

Reflect is a no-code platform for browser-based augmented reality. Upload a 3D
model, pin it to a printable marker, position it in the 3D editor, and share a
link. Anyone who opens the link on a phone and points the camera at the
printed marker sees your model in AR, with no app to install.

## Quick start

Requirements: Go 1.26+, Node 22+ and pnpm.

```bash
make setup   # install dependencies
make dev     # API on :8080, app on http://localhost:5173
```

No database server is needed: data lives in `./data/` (SQLite and uploaded files).
In development, verification and password-reset emails are printed to the
terminal instead of being sent. Click the link in the log to confirm your account.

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

## Development

| | |
|---|---|
| `make test` | Go + frontend unit tests |
| `make lint` | Formatting, vet, Biome, TypeScript |
| `make e2e` | Playwright browser tests against the production binary |

Architecture, conventions and recipes are in [AGENTS.md](AGENTS.md). The
rebuild rationale and roadmap (MySQL, custom markers, image tracking, GPS) are in [PLAN.md](PLAN.md).

## Credits

Reflect was first designed and built in 2021 by Durham College students Dana
Carroll, Simran Garcha, Heather Grandovec and Jiahua Cui, under the guidance of
professors Linda Cheng and Stuart Sackler. This version is a ground-up rebuild.
