#!/usr/bin/env bash
# Builds a release locally (checks, frontend, Linux binary), uploads it,
# switches the `current` symlink, restarts the service and checks the site.
# Never builds on the droplet. Data in /opt/reflect/data is never touched;
# migrations run automatically when the new binary starts.
# Usage: make deploy                 (settings in .env.deploy)
#        SKIP_CHECKS=1 make deploy   (skip lint and tests)
set -euo pipefail
cd "$(dirname "$0")/.."
# shellcheck source=/dev/null
[[ -f .env.deploy ]] && source .env.deploy
host="${DEPLOY_HOST:?set DEPLOY_HOST in .env.deploy (see .env.deploy.example)}"
url="${DEPLOY_URL:-https://ar.jiahuacui.com}"
port=2570
root=/opt/reflect
keep=5

case "$(ssh "$host" uname -m)" in
  x86_64) arch=amd64 ;;
  aarch64) arch=arm64 ;;
  *) echo "Unknown droplet architecture." >&2; exit 1 ;;
esac

if [[ "${SKIP_CHECKS:-0}" != "1" ]]; then
  make lint test
fi
make build # builds the frontend into backend/internal/web/dist
version="$(date -u +%Y%m%d-%H%M%S)-$(git rev-parse --short HEAD)$(git diff --quiet HEAD || echo -dirty)"
name="reflect-$version"
out="bin/release/$name"
rm -rf "$out" && mkdir -p "$out"
(cd backend && CGO_ENABLED=0 GOOS=linux GOARCH="$arch" go build -trimpath -ldflags="-s -w" -o "../$out/reflect" ./cmd/server)
echo "$version" > "$out/VERSION"
tar -czf "bin/release/$name.tar.gz" -C bin/release "$name"

echo "==> Uploading $name to $host"
scp -q "bin/release/$name.tar.gz" "$host:$root/releases/"

echo "==> Activating"
ssh "$host" bash -s <<REMOTE
set -euo pipefail
cd $root/releases
tar --no-same-owner -xzf "$name.tar.gz" && rm "$name.tar.gz"
ln -sfn "$root/releases/$name" "$root/current"
systemctl restart reflect
for i in \$(seq 1 30); do
  curl -fsS http://127.0.0.1:$port/api/healthz >/dev/null 2>&1 && break
  sleep 0.5
done
curl -fsS http://127.0.0.1:$port/api/healthz && echo
ls -1dt $root/releases/*/ | tail -n +$((keep + 1)) | xargs -r rm -rf
REMOTE

echo "==> Checking $url"
check() { # expected-code, description, url
  local got
  got="$(curl -sS -o /dev/null -w '%{http_code}' "$3")"
  if [[ "$got" == "$1" ]]; then echo "ok   $2 (HTTP $got)"; else
    echo "FAIL $2: HTTP $got, expected $1" >&2; return 1; fi
}
check 200 "API healthy" "$url/api/healthz"
check 200 "app page" "$url/"
check 200 "markers list" "$url/api/markers"
echo "==> Deployed $name to $url"
