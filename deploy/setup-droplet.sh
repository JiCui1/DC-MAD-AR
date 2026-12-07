#!/usr/bin/env bash
# One-time droplet setup for Reflect AR (Ubuntu, run as root ON THE DROPLET;
# scripts/provision.sh does that for you). Safe to re-run.
#
# Lives next to the droplet's other sites without disturbing them:
#   - its own service user (reflect), /opt/reflect and systemd unit, on port 2570
#   - persistent data (SQLite + uploaded models) in /opt/reflect/data, outside releases
#   - settings in /etc/reflect/reflect.env, created once and never overwritten
#   - adds one `import` line to the existing Caddyfile (backed up, validated,
#     restored if Caddy rejects it); stops if anything but Caddy serves 80/443
#   - never turns on a firewall; adds 80/443 rules only if ufw is already active
# No runtime to install: the app is one static Go binary.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DOMAIN=ar.jiahuacui.com
PORT=2570
APP=/opt/reflect

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\n!! %s\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "Run as root."

say "Checking ports"
web_owner="$(ss -ltnpH '( sport = :80 or sport = :443 )' | grep -oP 'users:\(\("\K[^"]+' | sort -u | head -n1 || true)"
[[ "$web_owner" == caddy ]] || die "Ports 80/443 are served by '${web_owner:-nothing}', not Caddy. Nothing was changed."
if ss -ltnH "( sport = :$PORT )" | grep -q . && ! systemctl is-active --quiet reflect; then
  die "Port $PORT is used by something else. Change it in reflect.service, reflect.env.example, setup-droplet.sh and scripts/deploy.sh."
fi

say "Service user and directories"
id reflect >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin reflect
mkdir -p "$APP/releases" "$APP/data/blobs"
chown -R reflect:reflect "$APP/data"
chmod 750 "$APP/data"

say "Settings in /etc/reflect/reflect.env"
mkdir -p /etc/reflect
if [[ ! -f /etc/reflect/reflect.env ]]; then
  install -m 640 -o root -g reflect "$HERE/reflect.env.example" /etc/reflect/reflect.env
  echo "Created from reflect.env.example. Add SMTP settings there when you have them."
else
  echo "Exists: left alone."
fi

say "systemd unit"
install -m 644 "$HERE/reflect.service" /etc/systemd/system/reflect.service
systemctl daemon-reload
systemctl enable reflect

say "Caddy site for $DOMAIN"
site=/etc/caddy/reflect.caddy
content="$(<"$HERE/reflect.caddy")"
printf '%s\n' "${content//__PORT__/$PORT}" > "$site"
chmod 644 "$site"
caddyfile=/etc/caddy/Caddyfile
backup="$caddyfile.bak.$(date +%s)"
cp "$caddyfile" "$backup"
grep -q "import $site" "$caddyfile" || printf '\nimport %s\n' "$site" >> "$caddyfile"
if ! caddy validate --config "$caddyfile" --adapter caddyfile >/dev/null 2>&1; then
  cp "$backup" "$caddyfile"
  rm -f "$site"
  die "Caddy rejected the combined config; restored $caddyfile. Nothing else in Caddy changed."
fi
systemctl reload caddy
echo "Added $DOMAIN via $site (Caddyfile backup: $backup)."

say "Firewall"
if command -v ufw >/dev/null && ufw status | grep -q 'Status: active'; then
  ufw allow 80/tcp >/dev/null && ufw allow 443/tcp >/dev/null
  echo "ufw active: 80 and 443 allowed (other rules unchanged)."
else
  echo "No active ufw: left alone."
fi

echo
echo "Done. Now run 'make deploy' from your machine."
