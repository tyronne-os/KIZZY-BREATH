#!/usr/bin/env bash
# Bye Bebe: end the Kaggle session, check Vultr, turn Kizzy off and let the computer sleep again.
#   ./bye-bebe.sh              as above (the computer stays on)
#   BEBE_DRY_RUN=1 ./bye-bebe.sh   only say what would happen
cd "$(dirname "$(readlink -f "$0")")" || exit 1
export PATH="$HOME/.local/bin:/usr/local/bin:$PATH"
APP=http://127.0.0.1:8099
PIDFILE=logs/awake.pid
DRY=$BEBE_DRY_RUN
NOTES=()
note() { echo "$1"; NOTES+=("$1"); }
pid_on() { ss -ltnp 2>/dev/null | grep "127.0.0.1:$1 " | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2; }
field() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)" 2>/dev/null; }

# 1. GPUs first, while the app is still up to reach them.
if curl -sf -o /dev/null --max-time 3 "$APP/api/health"; then
  running=$(curl -s -m 100 "$APP/api/kaggle/power" | field "d['running']")
  if [ "$running" = True ]; then
    if [ -n "$DRY" ]; then note "Would stop the running Kaggle session."
    else
      ok=$(curl -s -m 40 -H 'content-type: application/json' -d '{"action":"stop"}' "$APP/api/kaggle/power" | field "d['ok']")
      [ "$ok" = True ] && note "Kaggle session is stopping." || note "KAGGLE IS STILL RUNNING: stop it on kaggle.com (View Active Events)."
    fi
  elif [ "$running" = False ]; then note "No Kaggle session running."
  else note "Could not check Kaggle. Look at kaggle.com."; fi
  servers=$(curl -s -m 90 "$APP/api/vultr/preflight" | field "'unknown' if d['billing'] is None else len(d['billing'])")
  case "$servers" in
    0) note "Vultr: nothing billing." ;;
    ''|unknown) note "Could not check Vultr. Look at the Vultr console." ;;
    *) note "VULTR IS STILL BILLING ($servers server): destroy it in the Vultr console." ;;
  esac
else
  note "Kizzy was already off, so Kaggle and Vultr were not checked."
fi

# 2. Kizzy, her voice and the local models.
if [ -n "$DRY" ]; then
  note "Would turn off the app, voice and local models, and let the computer sleep."
else
  for port in 8099 8096 8080; do pid=$(pid_on $port); [ -n "$pid" ] && kill "$pid"; done
  if command -v ollama >/dev/null; then
    ollama ps 2>/dev/null | awk 'NR>1 {print $1}' | while read -r m; do ollama stop "$m" >/dev/null 2>&1; done
  fi
  rm -f logs/kizzy.pid logs/voice.pid logs/localai.pid

  # 3. Release the stay-awake hold (only if the pid is really ours).
  if [ -f "$PIDFILE" ]; then
    pid=$(cat "$PIDFILE")
    grep -qa 'Bebe is here' "/proc/$pid/cmdline" 2>/dev/null && { pkill -P "$pid"; kill "$pid"; } 2>/dev/null
    rm -f "$PIDFILE"
  fi
  note "Kizzy is off. The computer can sleep again."
fi

text=$(printf '%s\n' "${NOTES[@]}")
[ -n "$DRY" ] && exit 0
if echo "$text" | grep -qE 'STILL|Could not'; then
  # Something may still cost hours or money: leave a window up rather than a passing notification.
  command -v zenity >/dev/null && zenity --warning --title="Bye Bebe" --width=420 --text="$text" 2>/dev/null
else
  command -v notify-send >/dev/null && notify-send "Bye Bebe" "$text"
fi
