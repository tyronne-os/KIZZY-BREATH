#!/usr/bin/env bash
# Kizzy Krewe upgrades.   upgrade.sh versions                 what is installed and what is newest (looks only)
#                         upgrade.sh set <tool> <version>     rebuild with that exact version, test it, keep a way back
#                         upgrade.sh back                     return to the image from before the last upgrade
# Tools: openclaw, rea (rea-agents, upstream morluto/rea), clihub (cli-anything-hub, HKUDS/CLI-Anything).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
FILE="$HERE/build/Containerfile"
IMAGE=localhost/kizzy-claw:2026.11.10   # the name claw.sh starts; upgrades replace what is behind it
declare -A PKG=( [openclaw]="openclaw" [rea]="rea-agents" [clihub]="cli-anything-hub" )

pinned() { case "$1" in clihub) grep -oE "${PKG[$1]}==[0-9][0-9A-Za-z.]*" "$FILE" | head -1 | sed 's/.*==//' ;; *) grep -oE " ${PKG[$1]}@[0-9][0-9A-Za-z.]*" "$FILE" | head -1 | sed 's/.*@//' ;; esac; }
newest() {
  case "$1" in
    clihub) curl -s -m 20 "https://pypi.org/pypi/${PKG[$1]}/json" | python3 -c 'import json,sys; print(json.load(sys.stdin)["info"]["version"])' ;;
    *) npm view "${PKG[$1]}" version 2>/dev/null ;;
  esac
}

case "${1:-versions}" in
  versions)
    for t in openclaw rea clihub; do printf '%-9s installed %-12s newest %s\n' "$t" "$(pinned "$t")" "$(newest "$t" || echo '?')"; done ;;
  set)
    t="${2:-}"; v="${3:-}"
    [ -n "${PKG[$t]:-}" ] || { echo "tools: openclaw, rea, clihub"; exit 1; }
    [[ "$v" =~ ^[0-9][0-9A-Za-z.-]{0,30}$ ]] || { echo "give an exact version, e.g. upgrade.sh set rea 6.10.1"; exit 1; }
    cp "$FILE" "$FILE.before"
    podman image exists "$IMAGE" && podman tag "$IMAGE" localhost/kizzy-claw:before-upgrade
    if [ "$t" = clihub ]; then sed -i "s/${PKG[$t]}==[0-9A-Za-z.-]*/${PKG[$t]}==$v/" "$FILE"; else sed -i "s/ ${PKG[$t]}@[0-9A-Za-z.-]*/ ${PKG[$t]}@$v/" "$FILE"; fi
    echo "Building with $t $v …"
    if podman build -q -t "$IMAGE" "$HERE/build" > "$HERE/build.log" 2>&1 &&
       podman run --rm --network none --entrypoint sh "$IMAGE" -c 'openclaw --version && rea --version && cli-hub --version' > /dev/null 2>&1; then
      echo "Done. Restart with: $HERE/claw.sh start     (to undo: $HERE/upgrade.sh back)"
    else
      cp "$FILE.before" "$FILE"; podman tag localhost/kizzy-claw:before-upgrade "$IMAGE" 2>/dev/null || true
      echo "The new version failed to build or run. Nothing changed. Details: $HERE/build.log"; exit 1
    fi ;;
  back)
    podman image exists localhost/kizzy-claw:before-upgrade || { echo "No earlier image to return to."; exit 1; }
    podman tag localhost/kizzy-claw:before-upgrade "$IMAGE"; [ -f "$FILE.before" ] && cp "$FILE.before" "$FILE"
    echo "Back to the previous version. Restart with: $HERE/claw.sh start" ;;
  *) echo "use: upgrade.sh versions | set <tool> <version> | back" ;;
esac
