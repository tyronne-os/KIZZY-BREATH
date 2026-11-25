#!/usr/bin/env bash
# Kizzy Builder — keep Storyville (Kaggle backend) awake and tunnels warm.
# Runs forever: pings Ollama + ComfyUI tunnels every 60s, re-discovers rotated
# tunnels via the Kizzy API, and logs status. Start in a tmux session:
#   tmux new -s storyville
#   bash /home/nola2027/Documents/kizzy/tools/keep_awake.sh
# Stop with Ctrl+C.

API="http://127.0.0.1:8099"
LOG="/home/nola2027/Documents/kizzy/logs/keep-awake.log"
INTERVAL=60

mkdir -p "$(dirname "$LOG")"
echo "=== Storyville keep-awake started $(date) ===" | tee -a "$LOG"

while true; do
  TS=$(date '+%Y-%m-%d %H:%M:%S')

  # Get current tunnels from Kizzy (auto-refreshes from Kaggle published info)
  POWER=$(curl -s -m 15 "$API/api/kaggle/power")
  BASE=$(echo "$POWER" | python3 -c "import sys,json; print(json.load(sys.stdin).get('baseUrl',''))" 2>/dev/null)
  COMFY=$(echo "$POWER" | python3 -c "import sys,json; print(json.load(sys.stdin).get('comfyuiUrl',''))" 2>/dev/null)

  OK=1
  # Ping Ollama models endpoint
  if [ -n "$BASE" ]; then
    curl -s -m 12 "$BASE/models" >/dev/null 2>&1 || OK=0
  else OK=0; fi
  # Ping ComfyUI system stats
  if [ -n "$COMFY" ]; then
    curl -s -m 12 "$COMFY/system_stats" >/dev/null 2>&1 || OK=0
  else OK=0; fi

  # Check Kaggle kernel status via CLI if token available
  KSTAT="?"
  if [ -n "${KAGGLE_API_TOKEN:-}" ]; then
    KSTAT=$(KAGGLE_API_TOKEN="$KAGGLE_API_TOKEN" ~/.local/bin/kaggle kernels status tjjacques/lulu-studio-kaggle-backend 2>/dev/null | tail -1 | grep -o 'RUNNING\|QUEUED\|ERROR' | head -1)
  fi

  if [ "$OK" = "1" ]; then
    echo "$TS | 🟢 tunnels alive | kernel=$KSTAT | ollama=${BASE:0:45} | comfy=${COMFY:0:45}" | tee -a "$LOG"
  else
    echo "$TS | 🔴 tunnel ping failed — rediscovering via Kizzy API | kernel=$KSTAT" | tee -a "$LOG"
    curl -s -m 20 -X POST "$API/api/kaggle/discover" -H 'Content-Type: application/json' -d '{"account":"primary"}' >/dev/null 2>&1
  fi

  sleep "$INTERVAL"
done
