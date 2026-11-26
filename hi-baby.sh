#!/usr/bin/env bash
# Hi Baby: start the chat model, her voice and the app, then open it. Safe to click twice.
#   ./hi-baby.sh        start
#   ./hi-baby.sh stop   turn her voice and the app off
cd "$(dirname "$(readlink -f "$0")")" || exit 1
export PATH="$HOME/.local/bin:/usr/local/bin:$PATH"
mkdir -p logs
APP=http://127.0.0.1:8099
VOICE=http://127.0.0.1:8096/health
OLLAMA=http://127.0.0.1:11434/api/tags

say() { echo "$1"; command -v notify-send >/dev/null && notify-send "Hi Baby" "$1"; }
up() { curl -sf -o /dev/null --max-time 3 "$1"; }
wait_for() { for _ in $(seq 1 "$2"); do up "$1" && return 0; sleep 1; done; return 1; }
pid_on() { ss -ltnp 2>/dev/null | grep "127.0.0.1:$1 " | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2; }

if [ "$1" = stop ]; then
  for port in 8099 8096; do pid=$(pid_on $port); [ -n "$pid" ] && kill "$pid"; done
  say "Voice and app are off."
  exit 0
fi

if ! up "$OLLAMA"; then
  setsid -f nohup ollama serve > logs/ollama.log 2>&1 < /dev/null
  wait_for "$OLLAMA" 30 || say "The chat model did not start. See logs/ollama.log"
fi

# Rebuild her chat model if it has gone missing.
if up "$OLLAMA" && ! ollama list 2>/dev/null | grep -q '^phi-4-mini-heretic'; then
  say "Restoring her chat model..."
  ollama create phi-4-mini-heretic -f Kizzy.Modelfile >> logs/ollama.log 2>&1 || say "Could not restore the chat model. See logs/ollama.log"
fi

if ! up "$VOICE"; then
  setsid -f nohup env PYTHONPATH="$PWD/pylibs" python3 server/voice.py > logs/voice.log 2>&1 < /dev/null
  wait_for "$VOICE" 60 || say "Her voice did not start. See logs/voice.log"
fi

if ! up "$APP"; then
  setsid -f nohup node --import ./tools/no-kaggle-autostart.mjs server/server.mjs > logs/kizzy.log 2>&1 < /dev/null
  wait_for "$APP" 40 || { say "The app did not start. See logs/kizzy.log"; exit 1; }
fi

pid_on 8099 > logs/kizzy.pid
pid_on 8096 > logs/voice.pid
# Say so at startup if a connection needs signing in again.
command -v gh >/dev/null && ! gh api user >/dev/null 2>&1 && say "GitHub needs sign-in: run  gh auth login"
command -v hf >/dev/null && ! hf auth whoami >/dev/null 2>&1 && say "Hugging Face needs sign-in: run  hf auth login"
say "She's ready."
[ -n "$HI_BABY_NO_BROWSER" ] || xdg-open "$APP" >/dev/null 2>&1
