# Linux deployment

This runbook deploys Acme Realty to the Ubuntu 24.04 VPS at `YOUR_SERVER_IP`. The bot uses the existing SQLite database at `/opt/leader/var/leader.db`. The health endpoint and dashboard listen on `127.0.0.1`; UFW allows SSH only.

## First deployment and data cutover

Run local commands from Git Bash at the repository root. Bootstrap runs on the VPS as root:

```bash
scp -i ~/.ssh/deploy_key deploy/linux/bootstrap.sh root@YOUR_SERVER_IP:/tmp/leader-bootstrap.sh
ssh -i ~/.ssh/deploy_key root@YOUR_SERVER_IP 'bash /tmp/leader-bootstrap.sh'
```

Then run these steps in order. Telegram allows only one poller per bot token, so the laptop bot stops before the server bot ever starts, and the server's first start already has the real database:

1. Upload the local environment and Google service-account key (`HOST` is forced to `127.0.0.1`, the key path is rewritten, and local speech is disabled because 1 GB RAM cannot run it):

   ```bash
   scp -i ~/.ssh/deploy_key .env /path/to/service-account.json root@YOUR_SERVER_IP:/opt/leader/   # copy secrets manually; never commit them
   ```

2. Stop the local Windows task and the local bot process:

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File deploy\windows\uninstall-task.ps1
   Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { Stop-Process -Id $_ -Force }
   ```

3. Copy the local database and media to the VPS (it does not start anything on the first run):

   ```bash
   bash deploy/linux/migrate-data.sh --confirm
   ```

4. Package, build, install the service, and start it:

   ```bash
   bash deploy/linux/deploy.sh
   ```

Ownership: the code under `/opt/leader` is root-owned; the `leader` service user can write only `/opt/leader/var` and reads `.env` and `secrets/` through its group.

The migration command refuses to proceed while a local process listens on port 3000. It checkpoints the local SQLite database before copying it.

Set `SERVER` or `KEY` when using a different host or key, for example `SERVER=root@example.com KEY=~/.ssh/other_key bash deploy/linux/deploy.sh`.

## Daily operations

Follow service logs and check status:

```bash
ssh -i ~/.ssh/deploy_key root@YOUR_SERVER_IP 'journalctl -u leader-agent -f'
ssh -i ~/.ssh/deploy_key root@YOUR_SERVER_IP 'systemctl status leader-agent --no-pager'
```

Restart the service:

```bash
ssh -i ~/.ssh/deploy_key root@YOUR_SERVER_IP 'systemctl restart leader-agent'
```

To update the bot, run `bash deploy/linux/deploy.sh` again from Git Bash. It packages tracked and non-ignored local code while excluding `.env*`, `var/`, `scratchpad/`, `work/`, `*-results.json`, and non-whitelisted JSON files. The remote database, media, secrets, and `.env` remain in place.

Open a local SSH tunnel to the dashboard and health endpoint:

```bash
ssh -i ~/.ssh/deploy_key -L 3000:127.0.0.1:3000 root@YOUR_SERVER_IP
```

Keep that SSH session open, then visit `http://127.0.0.1:3000/admin` locally.

## Restore a database backup

Daily backups are stored in `/opt/leader/var/backups/leader-YYYY-MM-DD.db`; the server keeps the latest 14 days. Replace the date below with the backup to restore. The service must stay stopped while restoring:

```bash
ssh -i ~/.ssh/deploy_key root@YOUR_SERVER_IP
systemctl stop leader-agent
rm -f /opt/leader/var/leader.db-wal /opt/leader/var/leader.db-shm
sqlite3 /opt/leader/var/backups/leader-YYYY-MM-DD.db '.backup /opt/leader/var/leader.db'
chown leader:leader /opt/leader/var/leader.db
chmod 600 /opt/leader/var/leader.db
systemctl start leader-agent
curl -fsS http://127.0.0.1:3000/health
```

## Dashboard over HTTPS (Cloudflare quick tunnel)

The admin dashboard (`/admin`) is reachable from any browser through a free Cloudflare quick tunnel, with no Cloudflare account and no SSH tunnel. `cloudflared` runs as the `cloudflared` system user in the `leader-tunnel` unit, proxies `http://127.0.0.1:3000`, and only makes outbound connections. No firewall port is opened (ufw still allows only OpenSSH).

Set it up or get the current URL (idempotent):

```bash
bash deploy/linux/tunnel.sh
```

Or read the URL directly on the server:

```bash
ssh -i ~/.ssh/deploy_key root@YOUR_SERVER_IP "journalctl -u leader-tunnel --no-pager | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -1"
```

Limits:

- The quick-tunnel URL is random and **changes** whenever `leader-tunnel` restarts or the server reboots. Re-run `tunnel.sh` (or the command above) to get the new one.
- A stable URL needs a named tunnel, which requires a Cloudflare account and a domain. Not set up yet.
- Leave `leader-agent` alone: the tunnel only depends on it for start ordering.
