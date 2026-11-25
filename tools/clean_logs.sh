#!/usr/bin/env bash
# Kizzy Builder — reclaim disk space from runaway logs.
# RUN WITH: sudo bash tools/clean_logs.sh
set -e

echo "=== BEFORE ==="
df -h / | tail -1

# 1. Kill the 57GB Opera netlink-spam log + rotated copy
truncate -s 0 /var/log/syslog.1 2>/dev/null || echo "skip syslog.1"
rm -f /var/log/syslog.2.gz /var/log/syslog.3.gz /var/log/syslog.4.gz 2>/dev/null || true

# 2. Vacuum systemd journal down to 200MB
journalctl --vacuum-size=200M 2>/dev/null || true

# 3. Stop the root cause: silence Opera's netlink error spam permanently
cat > /etc/rsyslog.d/99-opera-noise.conf <<'EOF'
# Silence Chromium/Opera netlink socket spam (was generating 57GB in 10 days)
:msg,contains,"Failed to recv from netlink socket" ~
& stop
EOF
systemctl restart rsyslog 2>/dev/null || true

# 4. Add logrotate guard so rotated logs stay bounded
cat > /etc/logrotate.d/kizzy-syslog-guard <<'EOF'
/var/log/syslog {
    rotate 7
    daily
    maxsize 100M
    compress
    missingok
    notifempty
    postrotate
        /usr/lib/rsyslog/rsyslog-rotate 2>/dev/null || true
    endscript
}
EOF

echo "=== AFTER ==="
df -h / | tail -1
echo "=== log sizes now ==="
ls -lh /var/log/syslog* 2>/dev/null || true
du -sh /var/log/journal 2>/dev/null || true
echo "DONE — space reclaimed for Kizzy gallery."
