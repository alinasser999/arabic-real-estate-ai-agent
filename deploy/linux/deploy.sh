#!/usr/bin/env bash
set -euo pipefail

SERVER="${SERVER:-root@YOUR_SERVER_IP}"
KEY="${KEY:-$HOME/.ssh/deploy_key}"
SSH_OPTS=(-i "$KEY" -o BatchMode=yes)

if [[ ! -f "$KEY" ]]; then
  printf '%s\n' 'SSH key file not found.' >&2
  exit 1
fi
command -v git >/dev/null
command -v tar >/dev/null
command -v ssh >/dev/null
command -v scp >/dev/null

repo_root="$(git rev-parse --show-toplevel)"
cd "$repo_root"
tmp_root="$(cd "${TMPDIR:-/tmp}" && pwd -P)"
tmp_dir="$(mktemp -d "$tmp_root/leader-deploy.XXXXXX")"
tmp_dir="$(cd "$tmp_dir" && pwd -P)"
case "$tmp_dir" in
  "$tmp_root"/leader-deploy.*) ;;
  *) printf '%s\n' 'Temporary packaging directory was outside the approved temp root.' >&2; exit 1 ;;
esac
trap 'rm -rf -- "$tmp_dir"' EXIT
file_list="$tmp_dir/package-files.txt"
archive="$tmp_dir/leader-release.tar.gz"

git ls-files -co --exclude-standard | awk '
  {
    path = $0
    count = split(path, parts, "/")
    base = parts[count]
    if (base ~ /^\.env/) next
    if (path ~ /^(var|scratchpad|work)\//) next
    if (base ~ /-results\.json$/) next
    if (base ~ /\.json$/ && base !~ /^package[^/]*\.json$/ && base !~ /^tsconfig[^/]*\.json$/ && path !~ /^config\// && path !~ /^evals\// && path !~ /^src\/[a-z-]+\.json$/) next
    print path
  }
' > "$file_list"

if [[ ! -s "$file_list" ]]; then
  printf '%s\n' 'No package files were selected.' >&2
  exit 1
fi
tar -czf "$archive" -T "$file_list"

remote_archive="/tmp/leader-deploy-$(date +%s)-$$.tar.gz"
scp "${SSH_OPTS[@]}" "$archive" "$SERVER:$remote_archive"
ssh "${SSH_OPTS[@]}" "$SERVER" "bash -s -- '$remote_archive'" <<'REMOTE'
set -euo pipefail
archive="$1"
trap 'rm -f -- "$archive"' EXIT
if [[ ${EUID} -ne 0 ]]; then
  printf '%s\n' 'Connect as root to deploy.' >&2
  exit 1
fi

# Code stays root-owned; the service user can write only /opt/leader/var (see the unit's ReadWritePaths).
tar -xzf "$archive" -C /opt/leader --no-same-owner
install -o root -g root -m 0644 /opt/leader/deploy/leader-agent.service /etc/systemd/system/leader-agent.service
cd /opt/leader
npm ci --no-audit --no-fund
NODE_OPTIONS=--max-old-space-size=768 npm run build
npm prune --omit=dev --no-audit --no-fund
chown -R leader:leader /opt/leader/var
systemctl daemon-reload
systemctl enable leader-agent
systemctl restart leader-agent

port=3000
if [[ -f /opt/leader/.env ]]; then
  configured_port="$(awk -F= '$1=="PORT" { value=$2; sub(/\r$/, "", value); if (value ~ /^[0-9]+$/) print value; exit }' /opt/leader/.env)"
  if [[ -n "$configured_port" ]]; then
    port="$configured_port"
  fi
fi
if [[ ! "$port" =~ ^[0-9]+$ ]]; then
  printf '%s\n' 'Invalid service port configuration.' >&2
  exit 1
fi

healthy=0
for ((attempt=0; attempt<30; attempt++)); do
  if curl -fsS "http://127.0.0.1:$port/health" -o /dev/null; then
    healthy=1
    break
  fi
  sleep 1
done
if [[ $healthy -ne 1 ]]; then
  printf '%s\n' 'Health check failed.' >&2
  systemctl status leader-agent --no-pager || true
  journalctl -u leader-agent -n 20 --no-pager || true
  exit 1
fi

systemctl is-active leader-agent
journalctl -u leader-agent -n 20 --no-pager
REMOTE
