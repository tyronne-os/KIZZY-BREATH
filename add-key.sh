#!/usr/bin/env bash
# Add a provider key from the terminal. The key stays hidden, and out of shell history and process lists.
#   ./add-key.sh nvidia-nim | nvidia-enterprise | runway | huggingface | opencode-go | opencode-zen | anthropic
id="${1:-nvidia-nim}"
curl -sf -o /dev/null http://127.0.0.1:8099/ || { echo "The app is not running. Double-click Hi Baby first."; exit 1; }
read -rsp "Paste the key for $id, then press Enter (nothing will show): " key; echo
echo "Got ${#key} characters. Checking, this can take a minute..."
printf '%s' "$key" | python3 -c 'import json,sys; print(json.dumps({"id": sys.argv[1], "key": sys.stdin.read().strip()}))' "$id" \
  | curl -s --max-time 300 -H 'content-type: application/json' --data-binary @- http://127.0.0.1:8099/api/byo/connect \
  | python3 -c 'import json,sys
try: d = json.load(sys.stdin)
except Exception: sys.exit("NOT saved: the app gave no answer")
print(("SAVED: %s" % ("%s credits" % d["credits"] if "credits" in d else "%s models" % d["count"])) + (" (WARNING: %s)" % d["warning"] if d.get("warning") else "") if d.get("ok") else "NOT saved: %s" % d.get("error"))'
unset key
