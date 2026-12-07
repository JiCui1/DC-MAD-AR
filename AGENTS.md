# AGENTS.md

Guide for AI agents (and humans) working in this repo. Read this first; it is
short on purpose. Product context and the feature backlog are in `PROGRESS.md`.

## What this is

Reflect AR is a no-code web AR authoring tool. Creators upload `.glb` models, pin
each one to a printable marker, adjust its transform in a 3D editor, publish,
and share a link. Viewers open the link on a phone and see the model on the
marker (A-Frame + AR.js in the browser, no app install).

- `backend/`: Go 1.26 API and single-binary server (SQLite via `modernc.org/sqlite`).
- `frontend/`: React 19 + TypeScript + Vite SPA (Tailwind v4, TanStack Query,
  React Router, react-three-fiber), plus a separate non-React AR viewer page.

## Commands (run from the repo root)

| Command | What it does |
|---|---|
| `make setup` | Install Go and pnpm dependencies |
| `make dev` | Go API on :8080 + Vite on :5173. Open http://localhost:5173. Emails (verify/reset links) are printed in the API log. |
| `make test` | Go tests (race detector) + Vitest. Fast; run them often. |
| `make lint` | gofmt check, `go vet`, Biome, TypeScript |
| `make fmt` | Auto-format Go and TS |
| `make e2e` | Builds the binary and runs Playwright browser tests (`frontend/e2e/`) |
| `make build` | Production binary at `bin/reflect` with the frontend embedded |
| `make deploy` | Release to https://ar.jiahuacui.com (needs `.env.deploy`; see `DEPLOY.md`) |

**Definition of done:** `make lint test` passes. Run `make e2e` too if you
touched a user-facing flow, the viewer or the HTTP wiring. Update this file
when you change a convention.

## Architecture

```
backend/internal/
  domain/      entities, validation, sentinel errors. No I/O, imports nothing internal.
  store/       Store interface (persistence contract)
  store/sqlstore/  database/sql implementation; dialect_sqlite.go holds engine specifics
  migrations/  embedded goose SQL migrations, one dir per dialect
  blob/        file storage interface: Local (disk) and R2 (S3 API); shared contract test
  mail/        Mailer interface: LogMailer (dev), SMTPMailer, Recorder (tests)
  auth/        accounts, sessions, email verification, password reset
  projects/    projects, assets (uploads), anchors, publishing
  httpapi/     routes (api.go), handlers_*.go, dto.go (wire types), respond.go (errors), middleware.go
  web/         embeds the built frontend; SPA fallback; /v/{slug} → viewer.html
  app/         wiring: the ONLY package that imports everything
  config/      env vars → Config
cmd/server/    main: config, app.New, http.Server, graceful shutdown

frontend/src/
  api/         client.ts (fetch + ApiError), types.ts (mirrors dto.go), auth.ts / projects.ts (query hooks)
  app/         router.tsx (all routes), layout.tsx (layouts, guards, error page)
  components/  ui/ (shadcn-generated), common.tsx (app compositions), MarkerImage.tsx
  features/    one folder per feature: auth, landing, projects, editor
  lib/         framework-free helpers (patt.ts marker rendering, format.ts)
  viewer/      AR viewer entry (viewer.html): plain TS, builds the A-Frame scene
```

**Dependency direction (backend):** `httpapi → auth/projects → store, blob, mail → domain`.
Never import `httpapi` from a service, or anything internal from `domain`.

## Conventions

### Backend
- **Handlers are thin:** decode → call one service method → encode. Business
  rules and authorization live in services.
- **Errors:** services return `domain` sentinels (`ErrNotFound`, …) or
  `*domain.ValidationError{Fields}`. `httpapi/respond.go: writeError` is the
  only place errors become status codes and the `{"error":{code,message,fields}}`
  envelope. Add new error kinds in both places.
- **Authorization:** every project operation goes through
  `projects.Service.loadOwned`, which returns `ErrNotFound` for other users'
  projects (never 403, so IDs don't leak).
- **IDs** come from `domain.NewID()` (app-generated). Times are UTC.
- **SQL must stay portable** (SQLite now, MySQL later): `?` placeholders, no
  `RETURNING`, no engine-specific functions. Engine specifics go in `dialect_*.go`.
- **Transactions:** `store.InTx(ctx, func(tx store.Store) error {...})`. Inside
  the callback use `tx` only. Using the outer store there can deadlock SQLite.
- **Files:** blob keys are server-generated (`projects/<id>/<assetId>.glb`).
  User filenames are display metadata only. Delete blobs *after* the DB commit.
  Any new `blob.Store` must pass `testStore` in `blob_test.go` (including seeking,
  which `http.ServeContent` needs for Range requests).
- **Account limits** (projects, models per project, per-file and per-account
  storage) live in `projects.Limits`, set from `REFLECT_MAX_*`. Check them in the
  service, and again inside the write transaction when concurrent requests could
  overshoot. `GET /api/usage` reports them to the UI.
- **Wire types** live in `httpapi/dto.go` (domain types have no JSON tags).
  Keep `frontend/src/api/types.ts` in sync.
- Logging: `log/slog`. Config: env vars only (`config/config.go`, `.env.example`).

### Frontend
- Server state goes through TanStack Query hooks in `src/api/*.ts`, never raw
  `fetch` in components. Mutations update or invalidate the relevant query keys.
- Feature code lives in `src/features/<feature>/`. Shared UI goes in `src/components/`
  only when used by 2+ features.
- The editor keeps a local document in a reducer (`editorState.ts`, pure and
  unit-tested). Save sends the whole document (`PUT /api/projects/:id`).
- UI kit: shadcn/ui (Radix, "nova" style, lucide icons). Fonts: Plus Jakarta Sans
  (`font-sans`), JetBrains Mono (`font-mono`, numeric fields and links).
  `src/components/ui/*` is generated: add components with
  `pnpm dlx shadcn@latest add <name>` (from `frontend/`) and avoid hand-editing them;
  Biome relaxes a few rules there. Compose app-level pieces (`FormField`,
  `ConfirmDialog`, `Logo`…) in `src/components/common.tsx`.
- Styling: Tailwind utilities with the shadcn theme tokens (`bg-background`,
  `text-muted-foreground`, `bg-primary`…, defined in `src/index.css`). No ad-hoc
  hex colours. Dark is the default theme (next-themes, `.dark` on `<html>`, user can
  switch in the account menu); check both themes and add `dark:` variants for any
  raw Tailwind colour (e.g. status greens). Palette: slate neutrals, violet
  `primary`, cyan `brand-accent`. Merge classes with `cn` from `@/lib/utils`. Toasts: `toast()` from `sonner`.
- Imports use the `@/` alias for `src/`.
- Lint and format: Biome (`pnpm fmt`). TS is strict, including `noUncheckedIndexedAccess`.

### AR coordinate contract (editor ⇄ viewer)
A marker is a 1×1 square in the XZ plane, +Y up. Anchor `position` is in marker
widths, `rotation` is Euler XYZ in **degrees**, and `scale` multiplies the raw glTF
scene. `features/editor/Scene.tsx`, `viewer/scene.ts` and the dashboard preview renderer
(`features/editor/renderThumbnail.ts`) must agree; change them together.

## Recipes

**Add an API endpoint**
1. Add the service method (+ validation in `domain` if it's a rule).
2. Add request/response DTOs in `httpapi/dto.go` and a handler in `handlers_*.go`.
3. Register the route in `httpapi/api.go` (wrap with `requireUser` / `limit` as needed).
4. Add a test in `httpapi/api_test.go` (the harness gives you `newEnv`, `signup`, `upload`…).
5. Add the TS type to `frontend/src/api/types.ts` and a hook in `src/api/`.

**Change the schema**
Add `backend/internal/migrations/sqlite/0000N_description.sql` with
`-- +goose Up` / `-- +goose Down`. Never edit an applied migration. Update the
`sqlstore` queries and the `domain` types. Migrations run automatically on startup.

**Add a page**
Create `src/features/<feature>/XPage.tsx` and add a route in `src/app/router.tsx`
(inside `RequireAuth` if it needs login). Lazy-load it if it pulls heavy deps.

**Add a marker preset**
Add the `.patt` to `frontend/public/markers/` and an entry in
`backend/internal/domain/marker.go`. The printable image is rendered from the
`.patt` automatically.

**Move to MySQL**
See `PROGRESS.md` for the MySQL backlog item. Implementation needs a MySQL
dialect (driver, DSN, unique-violation check), `migrations/mysql/` twins of
every SQLite migration, a `REFLECT_DB_DRIVER` switch in `app.New`, and the
httpapi test suite run against it.

## Gotchas
- Project previews are rendered **in the browser**, not on the server: the editor
  re-renders a PNG whenever the saved first anchor (or first asset) changes and
  `PUT`s it to `/api/projects/:id/thumbnail` (`features/editor/thumbnail.ts`).
- The embedded frontend is `backend/internal/web/dist/` (git-ignored except
  `.gitkeep`). `go build` works without it; the server then shows a "frontend
  not built" hint. `make build` fills it.
- The AR viewer loads A-Frame/AR.js from pinned CDN URLs with SRI hashes in
  `frontend/viewer.html`. Recompute the hash when bumping versions.
- Camera access needs a secure context: `localhost` works, but a phone on your
  LAN needs HTTPS (e.g. a tunnel) to test the viewer.
- The viewer's `<body>` must have no background: AR.js puts the camera
  `<video>` at a negative z-index and a body background would hide it.
