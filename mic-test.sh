#!/usr/bin/env bash
# Records 5 seconds, tells you how loud it was, plays it back, then deletes it.
f=$(mktemp --suffix=.wav)
trap 'rm -f "$f"' EXIT
echo "Speak now for 5 seconds..."
timeout 5 pw-record --rate 16000 --channels 1 "$f"
python3 - "$f" <<'PY'
import array, sys, wave
try:
    with wave.open(sys.argv[1]) as w:
        s = array.array('h', w.readframes(w.getnframes()))
except Exception as e:
    sys.exit(f"Could not read the recording: {e}")
peak = max((abs(x) for x in s), default=0) / 32768
verdict = "NO SIGNAL: wrong input device or mic off" if peak < 0.01 else "QUIET: move closer or raise the volume" if peak < 0.1 else "CLIPPING: lower the volume" if peak > 0.98 else "GOOD"
print(f"Loudest point: {peak:.0%} -> {verdict}")
PY
echo "Playing it back..."
pw-play "$f"
