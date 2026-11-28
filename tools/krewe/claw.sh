#!/usr/bin/env bash
# Kizzy's private OpenClaw, sealed in rootless Podman.  claw.sh key | start | stop | status | check
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
IMAGE=localhost/kizzy-claw:2026.11.10
NAME=kizzy-claw
GATE=kizzy-gate
# the project the Krewe works on; keys, data, memory, voices and Git history are covered up inside the box
IDE="${KIZZY_IDE:-$HOME/KIZZY-BUILDER-LOCKED}"
MAP=--userns=keep-id:uid=1000,gid=1000
umask 077

token() {  # random secret for this laptop only; Kizzy reads it from this file
  [ -s "$HERE/gateway.env" ] || printf 'OPENCLAW_GATEWAY_TOKEN=%s\n' "$(openssl rand -hex 32)" > "$HERE/gateway.env"
}

case "${1:-status}" in
  key)  # you type your NVIDIA key here; it is not shown, logged or put in Git
    read -rsp 'NVIDIA API key (hidden): ' k; echo
    [ -n "$k" ] || { echo "Nothing entered."; exit 1; }
    printf 'NVIDIA_API_KEY=%s\n' "$k" > "$HERE/model.env"
    echo "Saved. Run: $0 start" ;;
  start)
    token
    for c in "$NAME" "$GATE"; do podman rm -f "$c" >/dev/null 2>&1 || true; done
    podman network exists kizzy-lab || podman network create --internal kizzy-lab >/dev/null
    podman network exists kizzy-out || podman network create kizzy-out >/dev/null
    podman volume exists kizzy-claw-state || podman volume create kizzy-claw-state >/dev/null
    podman volume exists kizzy-claw-work || podman volume create kizzy-claw-work >/dev/null
    # the locked settings are re-applied on every start, so changes made from inside do not stick
    podman run --rm -i $MAP --network none --entrypoint sh -v kizzy-claw-state:/home/node/state:U "$IMAGE" \
      -c 'cat > /home/node/state/openclaw.json' < "$HERE/openclaw.locked.json"
    podman run --rm -i $MAP --network none --entrypoint sh -v kizzy-claw-work:/home/node/work:U "$IMAGE" \
      -c 'mkdir -p /home/node/work/ide; cat > /home/node/work/AGENTS.md' < "$HERE/agents.md"
    mount=(); hide=()
    if [ -d "$IDE" ]; then
      mount=(-v "$IDE:/home/node/work/ide")
      for d in .git .claude data logs voices kizzy_voice docs/private; do [ -d "$IDE/$d" ] && hide+=(--tmpfs "/home/node/work/ide/$d:notmpcopyup,mode=0700"); done
    fi
    # the gate is the only door: the Krewe's network has no road out of its own
    podman run -d --name "$GATE" --network kizzy-out --network kizzy-lab -p 127.0.0.1:18789:18789 \
      --cap-drop=ALL --security-opt=no-new-privileges --read-only --memory=200m \
      -v "$HERE/gate.js:/gate.js:ro" --entrypoint node "$IMAGE" /gate.js >/dev/null
    extra=(); [ -s "$HERE/model.env" ] && extra=(--env-file "$HERE/model.env")
    # published on this laptop's loopback only; no home folder, no host network, no extra privileges
    podman run -d --name "$NAME" --network kizzy-lab $MAP \
      -e HTTPS_PROXY=http://kizzy-gate:3128 -e HTTP_PROXY=http://kizzy-gate:3128 -e https_proxy=http://kizzy-gate:3128 -e http_proxy=http://kizzy-gate:3128 \
      -e NO_PROXY=localhost,127.0.0.1 -e NODE_USE_ENV_PROXY=1 \
      --cap-drop=ALL --security-opt=no-new-privileges --read-only --tmpfs /tmp --tmpfs /home/node/.cache --tmpfs /home/node/.npm --tmpfs /home/node/.cli-hub:mode=1777 \
      --memory=1500m --pids-limit=300 \
      -v kizzy-claw-state:/home/node/state -v kizzy-claw-work:/home/node/work "${mount[@]}" "${hide[@]}" \
      --env-file "$HERE/gateway.env" "${extra[@]}" "$IMAGE" gateway run >/dev/null
    echo "Starting. Check with: $0 check" ;;
  stop)   podman stop -t 5 "$NAME" >/dev/null 2>&1 && echo "Stopped." || echo "It was not running."; podman stop -t 2 "$GATE" >/dev/null 2>&1 || true ;;
  status) podman ps -a --filter "name=$NAME" --format '{{.Names}}: {{.Status}}' | grep . || echo "Not created." ;;
  check)
    token; . "$HERE/gateway.env"
    echo "without token: $(curl -s -o /dev/null -w '%{http_code}' -m 10 http://127.0.0.1:18789/v1/models)"
    echo "with token:    $(curl -s -o /dev/null -w '%{http_code}' -m 10 -H "Authorization: Bearer $OPENCLAW_GATEWAY_TOKEN" http://127.0.0.1:18789/v1/models)"
    [ -s "$HERE/model.env" ] && echo "model key: saved" || echo "model key: not set (run: $0 key)" ;;
  *) echo "use: $0 key | start | stop | status | check"; exit 1 ;;
esac
