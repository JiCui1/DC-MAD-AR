# Reflect rebuild plan

Reflect is a browser-based, no-code AR authoring platform. A creator uploads 3D models,
pins each one to a printable marker, tunes position / rotation / scale in a 3D editor,
publishes, and shares a link. Anyone who opens the link on a phone and points the camera
at the printed marker sees the model on top of it. No app install.

This document is the plan for rebuilding it from scratch. The 2021 Express/EJS/Mongo code
is discarded entirely; only the marker pattern files and the logo are carried over.

---

## 1. Goals and non-goals

**Goals**

- Feature parity with what actually worked in 2021: accounts, projects, model upload,
  marker pairing, transform editing, and an AR viewer, plus the things it got wrong:
  real security, public share links, and asset cleanup.
- A codebase an AI agent (or a new human) can understand from one file (`AGENTS.md`) and
  extend safely: clear layers, one way of doing each thing, fast tests, one command to run.
- SQLite now, MySQL later, with no rewrite of business logic.
- One deployable binary.

**Non-goals for v1** (designed for, not built)

- GPS-anchored content and natural-image tracking. These were never finished in the
  original. The data model has a `tracking_mode` column so they slot in later (see §9).
- Teams, roles, billing, analytics.

---

## 2. Stack decisions

| Concern | Choice | Why |
|---|---|---|
| Backend language | **Go 1.26** | Single static binary, strong stdlib (`net/http` routing with method patterns, `log/slog`, `embed`), explicit errors, very legible to agents. |
| HTTP | stdlib `net/http` `ServeMux` | Go 1.22+ patterns (`GET /api/projects/{id}`) cover our needs; no framework to learn. |
| DB access | `database/sql` + hand-written SQL behind a `store` interface | Portable SQL (`?` placeholders, app-generated IDs, no `RETURNING`, no `AUTOINCREMENT`) works on SQLite and MySQL. The interface is the seam for swapping engines. |
| SQLite driver | `modernc.org/sqlite` | Pure Go, so no cgo and trivial cross-compilation. |
| Migrations | `pressly/goose` v3, SQL files embedded per dialect (`migrations/sqlite/`, later `migrations/mysql/`) | Mature and supports both engines. |
| Passwords | bcrypt (`golang.org/x/crypto/bcrypt`) | Standard, safe default. |
| Sessions | Opaque random token in an `HttpOnly; SameSite=Lax` cookie; only its SHA-256 is stored server-side | Revocable (logout really logs out), no JWT secret to leak. |
| Frontend | **React 19 + TypeScript + Vite** | Largest ecosystem, best agent familiarity, and a good fit for the 3D editor via react-three-fiber. |
| Routing / data | React Router 7 (library mode) + TanStack Query | Declarative routes, and caching/invalidation for server state without hand-rolled fetch logic. |
| Styling | Tailwind CSS v4 | Styles live next to markup, so there are no stylesheets to keep in sync. |
| 3D editor | three.js via `@react-three/fiber` + `@react-three/drei` | GLB loading, orbit controls and transform gizmos out of the box. |
| AR viewer | A-Frame 1.4 + AR.js 3.4 (pinned, CDN) in a separate lightweight page | The proven web AR stack for pattern markers. Kept out of the React bundle because A-Frame owns the DOM and camera. |
| Lint / format | Go: `gofmt` + `go vet`. TS: **Biome** | One fast tool per language, with zero config debates. |
| Tests | Go: `testing` + `httptest` against a temp-file SQLite. TS: Vitest. E2E: Playwright against the real binary | Whole-API tests run in about a second without external services; one browser test covers the full journey. |

---

## 3. Repository layout

```
/
├── AGENTS.md              # how to work in this repo (read first): commands, conventions, recipes
├── CLAUDE.md              # points at AGENTS.md
├── PLAN.md                # this file
├── README.md              # product overview + quickstart
├── Makefile               # make dev | test | lint | build | fmt
├── .env.example
├── backend/
│   ├── go.mod
│   ├── cmd/server/main.go           # entrypoint: load config, build app, serve, graceful shutdown
│   └── internal/
│       ├── config/                  # env → typed Config
│       ├── domain/                  # entities, validation, sentinel errors (no I/O)
│       ├── store/                   # Store interface + transactions
│       │   └── sqlstore/            # database/sql implementation (sqlite today, mysql tomorrow)
│       ├── migrations/sqlite/       # *.sql, embedded
│       ├── blob/                    # file storage interface + local disk impl
│       ├── mail/                    # Mailer interface: log (dev) and SMTP impls
│       ├── auth/                    # signup, login, sessions, email verify, password reset
│       ├── projects/                # projects, assets, anchors, publishing
│       ├── httpapi/                 # router, handlers, middleware, JSON + error mapping
│       ├── web/                     # embeds the built frontend (dist/) and serves the SPA
│       └── app/                     # wires everything together (the only place that knows all packages)
└── frontend/
    ├── index.html                   # SPA entry (dashboard, editor, auth pages)
    ├── viewer.html                  # AR viewer entry (no React)
    ├── public/markers/              # .patt files + printable marker images
    └── src/
        ├── api/                     # typed fetch client, DTO types, query hooks
        ├── app/                     # router, providers, layout
        ├── components/              # shared UI primitives
        ├── features/
        │   ├── auth/
        │   ├── projects/            # dashboard
        │   └── editor/              # 3D editor
        └── viewer/                  # AR viewer script
```

**Dependency rule (backend):** `httpapi → auth/projects → store/blob/mail → domain`.
Services never import `httpapi`, and `domain` imports nothing internal. Only `app` wires
concrete implementations. This keeps every layer testable and keeps where code belongs
unambiguous.

---

## 4. Domain model

The original's overloaded "trigger" is split into two clear concepts:

- **Asset**: an uploaded file (a `.glb` model) that belongs to a project.
- **Anchor**: "show *this asset* on *this marker* with *this transform*".

```
users        id, email (unique), password_hash, email_verified_at?, created_at, updated_at
sessions     token_hash (pk), user_id → users, expires_at, created_at
user_tokens  token_hash (pk), user_id → users, purpose (verify_email|reset_password),
             expires_at, used_at?, created_at
projects     id, owner_id → users, title, slug (unique, public share id),
             tracking_mode ('marker'), published (bool), created_at, updated_at
assets       id, project_id → projects, filename, storage_key, content_type, size_bytes, created_at
anchors      id, project_id → projects, asset_id → assets, marker,
             pos_x/y/z, rot_x/y/z (degrees), scale_x/y/z, sort_order, created_at, updated_at
             unique(project_id, marker)
```

- IDs are app-generated random strings (portable, and safe to expose).
- All child rows `ON DELETE CASCADE`. Blob files are deleted by the service after the DB commit.
- Markers are a fixed preset catalog defined once in `domain` (hiro, a–e) and served over
  the API, so frontend and backend never disagree.

---

## 5. HTTP API (JSON, all under `/api`)

| Method & path | Auth | Purpose |
|---|---|---|
| `POST /auth/signup` | – | Create account, send verification email, start session |
| `POST /auth/login` / `POST /auth/logout` | – / user | Session cookie |
| `GET /auth/me` | user | Current user |
| `POST /auth/verify-email` | – | `{token}` single-use, expires in 48h |
| `POST /auth/resend-verification` | user | |
| `POST /auth/forgot-password` | – | Always `202` (no account enumeration) |
| `POST /auth/reset-password` | – | `{token, password}` single-use, expires in 1h, revokes all sessions |
| `GET /markers` | – | Marker catalog |
| `GET /projects` / `POST /projects` | user | List own / create |
| `GET /projects/{id}` | owner | Project with assets and anchors |
| `PUT /projects/{id}` | owner | Save the editor document: title, published, full anchor list (atomic replace) |
| `DELETE /projects/{id}` | owner | Deletes rows and files |
| `POST /projects/{id}/assets` | owner | Multipart upload, `.glb` only, size-limited, magic-byte checked |
| `DELETE /projects/{id}/assets/{assetId}` | owner | Also removes anchors that use it |
| `GET /assets/{id}/content` | owner, or anyone if published | Streams the file |
| `GET /public/projects/{slug}` | – | Published project for the viewer |
| `GET /healthz` | – | Liveness |

Errors always have the shape `{"error": {"code": "not_found", "message": "...", "fields": {...}}}`.
Services return `domain` sentinel errors, and one function in `httpapi` maps them to status codes.

**Why "save the whole document"?** The editor holds the scene locally and sends one `PUT`.
That removes the original's fragile parallel-array form posts and keeps saves atomic.

---

## 6. Security fixes over the original

| 2021 problem | Rebuild |
|---|---|
| DB password, Gmail app password and JWT secret hardcoded and committed | All config comes from env (`.env` is git-ignored). No signing secrets are needed at all. **Action for you: rotate or revoke the old Atlas user and Gmail app password; they remain in git history.** |
| Password reset by email address alone (account takeover) | Random single-use, expiring, hashed reset tokens. Using one revokes all sessions. |
| No ownership checks on projects | Every project operation goes through one ownership check (`projects.Service.loadOwned`). A non-owner gets `404` (doesn't leak existence). |
| Path traversal through upload filename and project ID | Storage keys are server-generated. The user's filename is metadata only. |
| Uploads of any type and size | `.glb` magic-byte check plus a size limit (default 50 MB). |
| Hung requests on a bad JWT, double responses, unawaited saves | Covered by tests. Every handler has exactly one response path. |
| CSRF | `SameSite=Lax` cookie plus an `Origin` check on unsafe methods. |
| Brute force | Per-IP rate limit on login, signup and password reset. |
| Links hardcoded to `localhost:3000` | `REFLECT_BASE_URL` config. |

---

## 7. Frontend

**Routes**

```
/                       landing (logged out) → redirects to /projects when logged in
/login /signup /forgot-password /reset-password?token= /verify-email?token=
/projects               dashboard: cards, create, delete
/projects/:id           editor (lazy-loaded: it carries three.js)
/markers                printable marker sheet (public)
/v/:slug                AR viewer (viewer.html; also ?p=:slug)
```

**Editor (the core screen)**

- Left panel: asset library (drag-and-drop upload, delete) and anchor list (asset ↔ marker pairing).
- Centre: three.js canvas showing the selected anchor's model sitting on its marker, with
  orbit controls and a translate/rotate/scale gizmo.
- Right panel: numeric position / rotation / uniform scale inputs (two-way bound to the gizmo).
- Top bar: title, unsaved-changes indicator, Save, Publish toggle, share link + QR code,
  "Print markers".
- State: one local editor document (`useReducer`). The dirty flag compares it with the last
  saved server copy. Save sends a `PUT`. A warning appears when leaving with unsaved changes.

**Viewer**: a plain TypeScript page. It fetches `/api/public/projects/:slug`, builds an
`<a-scene arjs>` with one `<a-marker type="pattern">` per anchor, and shows a loading state
and a "camera permission needed" message.

---

## 8. Developer and agent experience

- `make dev`: Go API on `:8080` + Vite on `:5173` (proxying `/api`). SQLite file in `./data/`.
  The dev mailer prints verification and reset links to the console.
- `make test`: Go tests (service + HTTP level, temp-file SQLite) and Vitest.
- `make e2e`: Playwright drives the production binary through signup → publish → viewer.
- `make lint`: `gofmt -l`, `go vet`, Biome, `tsc --noEmit`.
- `make build`: builds the frontend into `backend/internal/web/dist`, then a single Go binary at `bin/reflect`.
- `AGENTS.md` covers the architecture rules, then recipes: "add an endpoint", "add a
  column/migration", "add a frontend page", "switch to MySQL", plus a definition of done
  (tests pass, lint clean, `AGENTS.md` updated if conventions change).
- Conventions: one way to do things (errors, JSON, logging via `slog`, config via env only),
  small files, and comments explaining *why*.

---

## 9. Future roadmap (designed-for seams)

1. **MySQL**: add `migrations/mysql/`, register the `go-sql-driver/mysql` driver, select by
   `REFLECT_DB_DRIVER`. `sqlstore` SQL is already portable. Run the store test suite against both.
2. **Custom markers**: upload any image, then generate the `.patt` and printable marker in the browser
   (printable images are already rendered client-side from `.patt` data; see `frontend/src/lib/patt.ts`).
3. **Image tracking**: MindAR image targets compiled in the browser; `tracking_mode = 'image'`.
4. **GPS anchors**: `tracking_mode = 'location'` with lat/lng per anchor (AR.js location-based).
5. **More asset kinds**: video and image planes (`assets.content_type` already recorded).
6. **Object storage**: S3 implementation of `blob.Store`.

---

## 10. Execution order (all done, Dec 2026)

1. Remove the legacy code. Keep the marker `.patt` files and the logo.
2. Backend skeleton: config, domain, migrations, sqlstore, blob, mail, wiring, healthz.
3. Auth service + endpoints + tests.
4. Projects/assets/anchors service + endpoints + tests.
5. Frontend scaffold, API client, auth pages, dashboard.
6. Editor (3D canvas, gizmo, panels, save/publish/share).
7. AR viewer page + `/v/:slug` route + SPA embedding in the Go binary.
8. `AGENTS.md`, README, Makefile, `.env.example`; make sure `make lint test build` is green.

---

## 11. Status and known limitations

- All of §10 is implemented; `make lint test e2e` is green.
- Pattern-marker detection on real phones has not been checked by hand yet. The
  e2e suite checks that the viewer builds the scene and starts a (fake) camera,
  but not that a physical marker is recognised.
- The AR viewer depends on two CDN scripts (pinned with SRI). Self-host them if
  the deployment must work offline.
- The rate limiter is in-memory (per instance), which is fine for a single server.
- Password-reset email is sent synchronously, so response timing could in theory
  reveal whether an account exists. Move sending to a background queue if that matters.
