# Deploying to the DigitalOcean droplet

Reflect AR runs at **https://ar.jiahuacui.com** on the same droplet as `agent.`, `spaceship.`, `build-and-race.` and `ctf.jiahuacui.com` (`165.245.233.36`, 1 GB RAM), behind Cloudflare's proxy.

You build on your machine and upload a tarball with one static Linux binary (frontend embedded). The droplet needs no repo, Go, Node or pnpm, and never builds anything.

```
browser ─https─▶ Cloudflare ─▶ Caddy :443 ─┬─ agent. / spaceship. / build-and-race. / ctf.  (unchanged)
                                           └─ ar.jiahuacui.com → /opt/reflect/current/reflect (127.0.0.1:2570)
                                                 ├─ SPA, /api/*, /v/{slug} viewer
                                                 └─ data: /opt/reflect/data (SQLite + uploaded models)
```

There is no basic-auth gate (unlike ctf): the app has its own accounts, and viewer links (`/v/...`) must open on any phone without a login.

## Settings

**On your machine: `.env.deploy`** (git-ignored; copy `.env.deploy.example`)

| Variable | Value |
|---|---|
| `DEPLOY_HOST` | `root@165.245.233.36`. SSH by IP: Cloudflare's proxy doesn't carry SSH |
| `DEPLOY_URL` | `https://ar.jiahuacui.com` |

**On the droplet: `/etc/reflect/reflect.env`** (created once from `deploy/reflect.env.example`, never overwritten by provisioning; mode 640 root:reflect). Holds every `REFLECT_*` setting, including the SMTP password. Edit it there, then `systemctl restart reflect`. Key values:

| Variable | Production value | Why |
|---|---|---|
| `REFLECT_ADDR` | `127.0.0.1:2570` | Only Caddy reaches the app |
| `REFLECT_BASE_URL` | `https://ar.jiahuacui.com` | Share and email links; `https://` turns on Secure cookies |
| `REFLECT_DB_DSN` | `/opt/reflect/data/reflect.db` | Outside the release folders, so deploys never touch it |
| `REFLECT_BLOB_DRIVER` | `local` or `r2` | Where uploaded `.glb` files and thumbnails go; see [File storage (R2)](#file-storage-r2) |
| `REFLECT_STORAGE_DIR` | `/opt/reflect/data/blobs` | Files when the driver is `local` (and the source for `copy-blobs`) |
| `REFLECT_MAX_*` | `25` MB per file, `3` projects, `10` models per project, `250` MB per account | Account limits; raise them here without a code change |
| `REFLECT_TRUST_PROXY` | `true` | Rate limiting uses the visitor IP; Caddy sets it from Cloudflare's `CF-Connecting-IP` |
| `TURNSTILE_SECRET` | Turnstile widget secret | Required to send magic-link emails; keep it only in `/etc/reflect/reflect.env` |
| `TURNSTILE_HOSTNAMES` | `ar.jiahuacui.com` | Exact hostnames Siteverify accepts; do not include local hostnames in production |
| `REFLECT_SMTP_*` | your mail provider | Without SMTP, sign-in links are written to the log |

## 1. DNS (once)

In Cloudflare, an **A record** `ar` → `165.245.233.36`, **Proxied** (orange cloud), like the other sites. Caddy gets the origin certificate itself once the name resolves.

Cloudflare's free plan caps request bodies at 100 MB, which is above the 50 MB upload limit, so uploads work as they are.

## 2. Provision (once)

```sh
cp .env.deploy.example .env.deploy   # check the values
make provision
```

Runs `deploy/setup-droplet.sh` on the droplet. It leaves the other sites alone:

- `reflect` service user, `/opt/reflect/releases` and `/opt/reflect/data` (owned by `reflect`);
- `/etc/reflect/reflect.env` from the example (only if it doesn't exist yet);
- the `reflect` systemd service on **port 2570** (agent uses 8080, the games 2567–2569), sandboxed so it can only write to `/opt/reflect/data`;
- `/etc/caddy/reflect.caddy` (proxy, 60 MB body limit, real client IP) plus one `import` line in `/etc/caddy/Caddyfile` (backed up first, validated, restored if Caddy rejects it);
- firewall: only adds 80/443 rules if ufw is already active.

It stops without changes if anything but Caddy serves 80/443 or port 2570 is taken. Safe to re-run.

Then add the SMTP settings (see [Email](#email)) and restart the service.

## 3. Deploy (every release)

```sh
make deploy
```

1. Asks the droplet for its CPU architecture, runs `make lint test`, then `make build` (frontend embedded) and cross-compiles a static Linux binary (`CGO_ENABLED=0`, pure-Go SQLite).
2. Uploads `bin/release/reflect-<time>-<commit>.tar.gz`, switches `/opt/reflect/current`, restarts the service and waits for `/api/healthz`. Database migrations run automatically on startup.
3. Checks the public site through Cloudflare: health, the app page and `/api/markers`.

`SKIP_CHECKS=1 make deploy` skips lint and tests.

A restart takes about a second. In-flight uploads fail and have to be retried; sessions survive (they're in the database).

## Email

Production needs SMTP for passwordless sign-in links. Cloudflare Email Sending works with the SMTP settings below; the app uses implicit TLS when the port is `465`, which is the only port Cloudflare accepts (no STARTTLS on `587`). Other SMTP providers can use their supported port (commonly `587` with STARTTLS). For `no-reply@ar.jiahuacui.com`, add the SPF/DKIM DNS records Cloudflare gives you.

In `/etc/reflect/reflect.env`:

```sh
REFLECT_SMTP_HOST=smtp.mx.cloudflare.net
REFLECT_SMTP_PORT=465
REFLECT_SMTP_USER=api_token
REFLECT_SMTP_PASS=<Cloudflare API token with Email Sending: Edit>
REFLECT_SMTP_FROM=Reflect AR <no-reply@ar.jiahuacui.com>
```

The sending domain must be onboarded in Cloudflare Email Sending. The token is used as the SMTP password; keep it private in `/etc/reflect/reflect.env` (mode 640), never in frontend code or source control. On the Workers Free plan, Cloudflare only sends to verified destination addresses; sending to arbitrary recipients requires Workers Paid.

Then run `systemctl restart reflect`. The server refuses to start if `REFLECT_SMTP_FROM` isn't a valid address. Send failures don't reach the user (the sign-in page always says the email was sent), so check `journalctl -u reflect | grep 'send email failed'` after your first test: `550 5.7.1` means the From domain isn't onboarded on the token's account, or (Workers Free) the recipient isn't a verified destination address. Until SMTP is configured, emails, including their links, are written to `journalctl -u reflect`.

## File storage (R2)

Uploaded models and thumbnails can live in a Cloudflare R2 bucket instead of the droplet's disk. Downloads still go through the app (so unpublished projects stay private); R2 charges nothing for that traffic.

1. In the Cloudflare dashboard, **R2 → Create bucket** (e.g. `reflect-media`). Keep it private: no public access, no custom domain.
2. **R2 → Manage API tokens → Create API token** with **Object Read & Write**, limited to that bucket. Note the Access Key ID, Secret Access Key, and your account ID.
3. In `/etc/reflect/reflect.env`:

   ```sh
   REFLECT_BLOB_DRIVER=r2
   REFLECT_R2_ACCOUNT_ID=<account id>
   REFLECT_R2_BUCKET=reflect-media
   REFLECT_R2_ACCESS_KEY_ID=<access key id>
   REFLECT_R2_SECRET_ACCESS_KEY=<secret access key>
   ```

   For a bucket with a jurisdiction (e.g. EU), set `REFLECT_R2_ENDPOINT=https://<account id>.eu.r2.cloudflarestorage.com` instead of relying on the account ID.
4. Copy the existing files, then restart:

   ```sh
   systemd-run --pipe --wait -p User=reflect -p EnvironmentFile=/etc/reflect/reflect.env \
     /opt/reflect/current/reflect copy-blobs
   systemctl restart reflect
   ```

   `systemd-run` reads the env file the way the service does (sourcing it with `sh` breaks on values like `Reflect AR <no-reply@…>`). `copy-blobs` uploads everything under `REFLECT_STORAGE_DIR` and leaves the local files in place, so it is safe to re-run. Delete `/opt/reflect/data/blobs` once the site works from R2.

The server checks the bucket and credentials at startup and refuses to start if they are wrong (`journalctl -u reflect` shows why).

## Backups

Everything that matters is in `/opt/reflect/data`: `reflect.db` (plus its `-wal`/`-shm` files) and, with the `local` driver, `blobs/`. With R2, uploaded files live in the bucket instead (R2 stores them redundantly, but deleting a project deletes its files there too). Releases can be rebuilt; this data can't.

- **Minimum:** turn on DigitalOcean droplet backups (Droplet → Backups). The database runs in WAL mode, which is crash-safe, so a snapshot of the whole disk restores cleanly.
- **Better, later:** [Litestream](https://litestream.io) streaming `reflect.db` to a DigitalOcean Spaces bucket (seconds of data loss, not a day), plus a nightly sync of `blobs/` to the same bucket.
- Never copy `reflect.db` with `cp` while the service runs; stop it first or use `sqlite3 reflect.db ".backup /path/backup.db"`.

## On the droplet

| Task | Command |
|---|---|
| Logs | `journalctl -u reflect -f` |
| Status / restart | `systemctl status reflect` / `systemctl restart reflect` |
| Health | `curl localhost:2570/api/healthz` |
| Current version | `cat /opt/reflect/current/VERSION` |
| Data size | `du -sh /opt/reflect/data/*` and `df -h /` |
| Memory (shared with the other apps) | `free -h` |
| Roll back | `ls -t /opt/reflect/releases`, then `ln -sfn /opt/reflect/releases/<older> /opt/reflect/current && systemctl restart reflect` |

The last 5 releases are kept. Rolling back the binary does **not** roll back database migrations; a release that added a migration may not run on an older binary. Restore from a backup if you need to go back further.

## Undo

```sh
systemctl disable --now reflect && rm /etc/systemd/system/reflect.service
# Deletes all user data: back up /opt/reflect/data first if you need it.
rm -rf /opt/reflect /etc/reflect && userdel reflect
# Delete the "import /etc/caddy/reflect.caddy" line from /etc/caddy/Caddyfile, then:
rm /etc/caddy/reflect.caddy && systemctl reload caddy
```

## Files

- `.env.deploy.example`: deploy target settings (copy to `.env.deploy`)
- `scripts/provision.sh` → `deploy/setup-droplet.sh`: one-time setup
- `scripts/deploy.sh`: check, build, upload, activate, verify
- `deploy/reflect.service`: systemd unit
- `deploy/reflect.caddy`: the Caddy site
- `deploy/reflect.env.example`: server settings template for `/etc/reflect/reflect.env`
