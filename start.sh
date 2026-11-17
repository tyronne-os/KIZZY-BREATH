#!/usr/bin/env bash
# KIZZY · start everything, in order, with the integrity gate first.
#   ./start.sh          start (idempotent)
#   ./start.sh stop     stop all three services
#   ./start.sh status   show what is up
set -uo pipefail
cd "$(dirname "$0")"

ROOT="$PWD"
LOG="$ROOT/logs"
mkdir -p "$LOG"
PYLIBS="$ROOT/pylibs"

c_green=$'\033[32m'; c_red=$'\033[31m'; c_amber=$'\033[33m'; c_dim=$'\033[90m'; c_off=$'\033[0m'
say()  { printf '%s\n' "$*"; }
ok()   { printf '%s✓%s %s\n' "$c_green" "$c_off" "$*"; }
bad()  { printf '%s✗%s %s\n' "$c_red" "$c_off" "$*"; }
dim()  { printf '%s%s%s\n' "$c_dim" "$*" "$c_off"; }

is_up() { curl -s --max-time 2 "$1" >/dev/null 2>&1; }

stop_all() {
  for f in kizzy.pid localai.pid voice.pid; do
    if [ -f "$LOG/$f" ]; then
      pid=$(cat "$LOG/$f")
      kill "$pid" 2>/dev/null && ok "stopped ${f%.pid} ($pid)" || dim "  ${f%.pid} already gone"
      rm -f "$LOG/$f"
    fi
  done
}

status_all() {
  is_up http://127.0.0.1:8080/v1/models && ok "LocalAI  :8080" || bad "LocalAI  :8080 down"
  is_up http://127.0.0.1:8096/health   && ok "voice    :8096" || bad "voice    :8096 down"
  is_up http://127.0.0.1:8099/api/health && ok "KIZZY UI :8099" || bad "KIZZY UI :8099 down"
}

case "${1:-start}" in
  stop)   stop_all; exit 0 ;;
  status) status_all; exit 0 ;;
esac

say ""
say "  KIZZY · local agent workspace"
dim  "  ─────────────────────────────────────────────"

# ── 1. integrity gate ───────────────────────────────────────────
say ""
say "  [1/4] model integrity"
if node tools/model-verify.mjs > "$LOG/integrity.log" 2>&1; then
  sed 's/^/        /' "$LOG/integrity.log" | tail -8
  ok "models verified against pinned publisher digests"
else
  sed 's/^/        /' "$LOG/integrity.log"
  bad "integrity check failed — refusing to start the engine"
  dim "        a failing model was moved to ~/.local/state/kizzy/quarantine"
  exit 1
fi

# ── 2. inference engine ─────────────────────────────────────────
say ""
say "  [2/4] LocalAI engine"
if is_up http://127.0.0.1:8080/v1/models; then
  ok "already running on :8080"
else
  setsid nohup local-ai run \
    --address 127.0.0.1:8080 \
    --models-path "$ROOT/models" \
    --backends-path "$ROOT/backends" \
    > "$LOG/localai.log" 2>&1 < /dev/null &
  echo $! > "$LOG/localai.pid"
  dim "  pid $(cat "$LOG/localai.pid") — loading weights (first load takes a few seconds)"
  for i in $(seq 1 90); do
    if is_up http://127.0.0.1:8080/v1/models; then ok "engine up after ${i}s"; break; fi
    sleep 1
  done
  is_up http://127.0.0.1:8080/v1/models || { bad "engine did not come up — see logs/localai.log"; exit 1; }
fi

# ── 3. voice ────────────────────────────────────────────────────
say ""
say "  [3/4] Kokoro voice service"
if is_up http://127.0.0.1:8096/health; then
  ok "already running on :8096"
else
  setsid nohup env PYTHONPATH="$PYLIBS" python3 server/voice.py > "$LOG/voice.log" 2>&1 < /dev/null &
  echo $! > "$LOG/voice.pid"
  for i in $(seq 1 40); do
    if is_up http://127.0.0.1:8096/health; then ok "voice up after ${i}s"; break; fi
    sleep 1
  done
  is_up http://127.0.0.1:8096/health || bad "voice service did not come up — see logs/voice.log"
fi

# ── 4. UI ───────────────────────────────────────────────────────
say ""
say "  [4/4] KIZZY UI"
if is_up http://127.0.0.1:8099/api/health; then
  ok "already running on :8099"
else
  setsid nohup node server/server.mjs > "$LOG/kizzy.log" 2>&1 < /dev/null &
  echo $! > "$LOG/kizzy.pid"
  for i in $(seq 1 20); do
    if is_up http://127.0.0.1:8099/api/health; then ok "UI up after ${i}s"; break; fi
    sleep 1
  done
fi

say ""
dim  "  ─────────────────────────────────────────────"
say "  ${c_amber}http://127.0.0.1:8099${c_off}"
say ""
# ── 5. immutable snapshot backup ──────────────────────────────────
say "  [5/5] snapshot backup"
if node tools/kizzy-backup.mjs > "$LOG/backup.log" 2>&1; then
  sed 's/^/        /' "$LOG/backup.log"
else
  dim "  backup non-fatal — see logs/backup.log"
fi

status_all
say ""
dim  "  logs: $LOG   ·   stop: ./start.sh stop"
say ""
