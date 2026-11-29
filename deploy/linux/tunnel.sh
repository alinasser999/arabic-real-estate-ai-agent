#!/usr/bin/env bash
# Exposes the leader-agent admin dashboard (127.0.0.1:3000) over HTTPS through a
# free Cloudflare quick tunnel. Outbound-only: no firewall port is opened.
# Idempotent: safe to re-run. The unit is only restarted when its content changes.
set -euo pipefail

SERVER="${SERVER:-root@YOUR_SERVER_IP}"
KEY="${KEY:-$HOME/.ssh/deploy_key}"
SSH_OPTS=(-i "$KEY" -o BatchMode=yes)

if [[ ! -f "$KEY" ]]; then
  printf '%s\n' 'SSH key file not found.' >&2
  exit 1
fi

ssh "${SSH_OPTS[@]}" "$SERVER" 'bash -s' <<'REMOTE'
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

if ! command -v cloudflared >/dev/null 2>&1; then
  apt-get update -qq
  apt-get install -y -qq curl ca-certificates gnupg >/dev/null
  curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg | gpg --dearmor --yes -o /usr/share/keyrings/cloudflare-main.gpg
  printf '%s\n' 'deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main' > /etc/apt/sources.list.d/cloudflared.list
  apt-get update -qq
  apt-get install -y -qq cloudflared
fi

if ! id cloudflared >/dev/null 2>&1; then
  useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin cloudflared
fi

UNIT=/etc/systemd/system/leader-tunnel.service
NEW=$(mktemp)
cat > "$NEW" <<'EOF'
[Unit]
Description=Cloudflare quick tunnel for leader-agent admin dashboard
Documentation=https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/
After=network-online.target leader-agent.service
Wants=network-online.target

[Service]
User=cloudflared
ExecStart=/usr/bin/cloudflared tunnel --no-autoupdate --url http://127.0.0.1:3000
Restart=always
RestartSec=5
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
MemoryMax=150M

[Install]
WantedBy=multi-user.target
EOF

if ! cmp -s "$NEW" "$UNIT"; then
  install -m 644 "$NEW" "$UNIT"
  systemctl daemon-reload
  systemctl enable leader-tunnel >/dev/null
  systemctl restart leader-tunnel
fi
rm -f "$NEW"
systemctl enable --now leader-tunnel >/dev/null
REMOTE

# Wait up to ~30s for the quick-tunnel URL to appear in the journal.
URL=""
for _ in $(seq 1 15); do
  URL=$(ssh "${SSH_OPTS[@]}" "$SERVER" "journalctl -u leader-tunnel --no-pager | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -1" || true)
  [[ -n "$URL" ]] && break
  sleep 2
done

if [[ -z "$URL" ]]; then
  printf '%s\n' 'Tunnel URL not found yet. Check: journalctl -u leader-tunnel' >&2
  exit 1
fi

printf 'Dashboard: %s/admin\nHealth:    %s/health\n' "$URL" "$URL"
printf '%s\n' 'Note: this quick-tunnel URL changes when leader-tunnel restarts or the server reboots. Re-run this script to get the new one.'
