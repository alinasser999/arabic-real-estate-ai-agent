#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 || "$1" != --confirm ]]; then
  printf '%s\n' 'This replaces server data. Run migrate-data.sh --confirm only for the planned cutover.' >&2
  exit 2
fi
SERVER="${SERVER:-root@YOUR_SERVER_IP}"
KEY="${KEY:-$HOME/.ssh/deploy_key}"
SSH_OPTS=(-i "$KEY" -o BatchMode=yes)

if [[ ! -f "$KEY" ]]; then
  printf '%s\n' 'SSH key file not found.' >&2
  exit 1
fi
if [[ ! -f var/leader.db || ! -d var/media ]]; then
  printf '%s\n' 'Expected local var/leader.db and var/media were not found.' >&2
  exit 1
fi
command -v node >/dev/null
command -v tar >/dev/null
command -v ssh >/dev/null
command -v scp >/dev/null

if command -v powershell.exe >/dev/null 2>&1; then
  POWERSHELL=powershell.exe
elif command -v powershell >/dev/null 2>&1; then
  POWERSHELL=powershell
else
  printf '%s\n' 'PowerShell is required to verify that the local bot is stopped.' >&2
  exit 1
fi
if ! "$POWERSHELL" -NoProfile -Command '$listeners = @(Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue); if ($listeners.Count -gt 0) { exit 1 }' >/dev/null 2>&1; then
  printf '%s\n' 'A local process is listening on port 3000. Stop the Windows task and bot before cutover.' >&2
  exit 1
fi

node -e 'const {DatabaseSync}=require("node:sqlite");const db=new DatabaseSync("var/leader.db");const result=db.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get();db.close();if(result?.busy){console.error("Local SQLite checkpoint is busy.");process.exitCode=1;}'

tmp_root="$(cd "${TMPDIR:-/tmp}" && pwd -P)"
tmp_dir="$(mktemp -d "$tmp_root/leader-migrate.XXXXXX")"
tmp_dir="$(cd "$tmp_dir" && pwd -P)"
case "$tmp_dir" in
  "$tmp_root"/leader-migrate.*) ;;
  *) printf '%s\n' 'Temporary migration directory was outside the approved temp root.' >&2; exit 1 ;;
esac
trap 'rm -rf -- "$tmp_dir"' EXIT
media_archive="$tmp_dir/media.tar.gz"
tar -czf "$media_archive" -C var/media .

remote_stage="/tmp/leader-migration-$(date +%s)-$$"
cleanup_remote_stage() {
  ssh "${SSH_OPTS[@]}" "$SERVER" "rm -rf -- '$remote_stage'" >/dev/null 2>&1 || true
}
trap 'rm -rf -- "$tmp_dir"; cleanup_remote_stage' EXIT
ssh "${SSH_OPTS[@]}" "$SERVER" "set -e; systemctl stop leader-agent 2>/dev/null || true; umask 077; mkdir -m 0700 -- '$remote_stage'"
data_files=(var/leader.db)
[[ ! -f var/leader.db-wal ]] || data_files+=(var/leader.db-wal)
[[ ! -f var/leader.db-shm ]] || data_files+=(var/leader.db-shm)
scp "${SSH_OPTS[@]}" "${data_files[@]}" "$SERVER:$remote_stage/"
scp "${SSH_OPTS[@]}" "$media_archive" "$SERVER:$remote_stage/media.tar.gz"

ssh "${SSH_OPTS[@]}" "$SERVER" "bash -s -- '$remote_stage'" <<'REMOTE'
set -euo pipefail
stage="$1"
trap 'rm -rf -- "$stage"' EXIT
if [[ ${EUID} -ne 0 ]]; then
  printf '%s\n' 'Connect as root to migrate data.' >&2
  exit 1
fi

install -o leader -g leader -m 0600 "$stage/leader.db" /opt/leader/var/leader.db
for suffix in wal shm; do
  if [[ -f "$stage/leader.db-$suffix" ]]; then
    install -o leader -g leader -m 0600 "$stage/leader.db-$suffix" "/opt/leader/var/leader.db-$suffix"
  else
    rm -f -- "/opt/leader/var/leader.db-$suffix"
  fi
done
install -d -o leader -g leader -m 0755 /opt/leader/var/media
tar -xzf "$stage/media.tar.gz" -C /opt/leader/var/media --no-same-owner
chown -R leader:leader /opt/leader/var
if [[ ! -f /etc/systemd/system/leader-agent.service ]]; then
  printf '%s
' 'Data copied. Service not installed yet: run deploy.sh next.'
  exit 0
fi
systemctl start leader-agent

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
  printf '%s\n' 'Health check failed after data migration.' >&2
  systemctl status leader-agent --no-pager || true
  journalctl -u leader-agent -n 20 --no-pager || true
  exit 1
fi
systemctl is-active leader-agent
REMOTE
