#!/usr/bin/env bash
# Hi Bebe: wake Kizzy and keep this computer awake until "Bye Bebe". Safe to click twice.
cd "$(dirname "$(readlink -f "$0")")" || exit 1
mkdir -p logs
PIDFILE=logs/awake.pid
say() { echo "$1"; [ -n "$BEBE_DRY_RUN" ] || { command -v notify-send >/dev/null && notify-send "Hi Bebe" "$1"; }; }
holding() { [ -f "$PIDFILE" ] && grep -qa 'Bebe is here' "/proc/$(cat "$PIDFILE")/cmdline" 2>/dev/null; }

if holding; then
  say "Already awake."
else
  # Holds off screen blanking and suspend for as long as this process lives.
  setsid -f bash -c 'echo $$ > "$0"; exec gnome-session-inhibit --inhibit idle:suspend --app-id kizzy --reason "Bebe is here" sleep infinity' "$PWD/$PIDFILE" > logs/awake.log 2>&1 < /dev/null
  for _ in 1 2 3 4 5; do holding && break; sleep 1; done
  if holding; then say "Staying awake until you click Bye Bebe."; else say "Could NOT keep the computer awake. See logs/awake.log"; fi
fi

[ -n "$BEBE_DRY_RUN" ] && exit 0
# HI_BEBE makes her speak first and open her ears.
HI_BEBE=1 exec ./hi-baby.sh
