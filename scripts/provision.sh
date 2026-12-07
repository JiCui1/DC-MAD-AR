#!/usr/bin/env bash
# Copies deploy/ to the droplet and runs deploy/setup-droplet.sh there as root.
# Usage: make provision   (settings in .env.deploy)
set -euo pipefail
cd "$(dirname "$0")/.."
# shellcheck source=/dev/null
[[ -f .env.deploy ]] && source .env.deploy
host="${DEPLOY_HOST:?set DEPLOY_HOST in .env.deploy (see .env.deploy.example)}"

tmp="/tmp/reflect-setup-$$"
ssh "$host" "mkdir -p $tmp"
scp -q deploy/* "$host:$tmp/"
ssh "$host" "bash $tmp/setup-droplet.sh; status=\$?; rm -rf $tmp; exit \$status"
