#!/usr/bin/env bash
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
  printf '%s\n' 'Run bootstrap.sh as root.' >&2
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get upgrade -y
apt-get install -y curl ca-certificates ufw fail2ban unattended-upgrades sqlite3 build-essential fonts-noto-core fonts-dejavu-core

if [[ ! -e /swapfile ]]; then
  if ! fallocate -l 2G /swapfile; then
    dd if=/dev/zero of=/swapfile bs=1M count=2048 status=progress
  fi
  chmod 600 /swapfile
  mkswap /swapfile
fi
if ! swapon --show=NAME --noheadings | grep -Fxq /swapfile; then
  swapon /swapfile
fi
if ! grep -qE '^[[:space:]]*/swapfile[[:space:]]' /etc/fstab; then
  printf '%s\n' '/swapfile none swap sw 0 0' >> /etc/fstab
fi
cat > /etc/sysctl.d/99-leader.conf <<'EOF'
vm.swappiness=10
EOF
sysctl --system >/dev/null

node_version="$(node -v 2>/dev/null || true)"
if [[ ! "$node_version" =~ ^v24\. ]]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi

if ! id -u leader >/dev/null 2>&1; then
  useradd --system --home-dir /opt/leader --no-create-home --shell /usr/sbin/nologin leader
fi
# Code is root-owned and read-only to the service; `leader` may write only var/.
install -d -o root -g root -m 0755 /opt/leader
install -d -o leader -g leader -m 0755 /opt/leader/var /opt/leader/var/media
install -d -o leader -g leader -m 0700 /opt/leader/var/backups
install -d -o root -g leader -m 0750 /opt/leader/secrets

ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw --force enable

install -d -m 0755 /etc/fail2ban/jail.d
cat > /etc/fail2ban/jail.d/sshd.local <<'EOF'
[sshd]
enabled = true
EOF
systemctl enable --now fail2ban
systemctl restart fail2ban

if [[ -s /root/.ssh/authorized_keys ]]; then
  install -d -o root -g root -m 0700 /etc/ssh/sshd_config.d
  cat > /etc/ssh/sshd_config.d/00-leader.conf <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
EOF
  chmod 600 /etc/ssh/sshd_config.d/00-leader.conf
  sshd -t
  systemctl reload ssh
fi

install -d -m 0755 /etc/systemd/journald.conf.d
cat > /etc/systemd/journald.conf.d/99-leader.conf <<'EOF'
[Journal]
SystemMaxUse=200M
EOF
systemctl restart systemd-journald

cat > /etc/cron.daily/leader-backup <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
umask 077
db=/opt/leader/var/leader.db
backup_dir=/opt/leader/var/backups
if [[ -f "$db" ]]; then
  runuser -u leader -- sqlite3 "$db" ".backup $backup_dir/leader-$(date +%F).db"
  find "$backup_dir" -maxdepth 1 -type f -name 'leader-*.db' -mtime +13 -delete
fi
EOF
chmod 755 /etc/cron.daily/leader-backup

printf '%s\n' 'Bootstrap completed.'
