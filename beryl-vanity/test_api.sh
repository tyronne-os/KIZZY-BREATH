#!/usr/bin/env bash
# Smoke-test the Beryl Vanity Space API with your `hf auth login` token.
# Usage: beryl-vanity/test_api.sh <image.png> "<prompt>" [flagship true|false] [out.mp4]
set -euo pipefail
T=$(cat ~/.cache/huggingface/token)
B=${BERYL_URL:-https://aibruh-beryl-vanity.hf.space}
IMG=$1; PROMPT=$2; FLAG=${3:-false}; OUT=${4:-beryl_test.mp4}
P=$(curl -s -H "Authorization: Bearer $T" -F "files=@$IMG" "$B/gradio_api/upload" | python3 -c "import json,sys;print(json.load(sys.stdin)[0])")
BODY=$(PROMPT="$PROMPT" P="$P" FLAG="$FLAG" python3 -c "import json,os;print(json.dumps({'data':[{'path':os.environ['P'],'meta':{'_type':'gradio.FileData'}},os.environ['PROMPT'],os.environ['FLAG']=='true','16:9',4,7,'',6,True,True,4]}))")
EID=$(curl -s -H "Authorization: Bearer $T" -H 'content-type: application/json' -d "$BODY" "$B/gradio_api/call/beryl" | python3 -c "import json,sys;print(json.load(sys.stdin)['event_id'])")
START=$(date +%s)
RES=$(curl -s -N -H "Authorization: Bearer $T" --max-time 1500 "$B/gradio_api/call/beryl/$EID" | grep -A1 "^event: complete" | grep "^data" | cut -c7-)
[ -z "$RES" ] && { echo "render failed (see Space logs)"; exit 1; }
URL=$(echo "$RES" | python3 -c "import json,sys;print(json.load(sys.stdin)[0]['url'])")
curl -s -H "Authorization: Bearer $T" -o "$OUT" "$URL"
echo "saved $OUT in $(( $(date +%s)-START ))s"
