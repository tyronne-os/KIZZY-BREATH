#!/usr/bin/env bash
# Saves the Hugging Face token Kizzy Live needs. Asks for the key (hidden), checks it, saves it. Done.
# The token is never printed, never put in Git, and never on a command line other programs can see.
set -euo pipefail
umask 077
FILE="$HOME/.config/kizzy/hf-readonly"
MODEL="nvidia/personaplex-7b-v1"

read -rsp 'Paste your Hugging Face READ token (hidden), then Enter: ' TOKEN; echo
TOKEN="${TOKEN//[[:space:]]/}"
[[ "$TOKEN" =~ ^hf_[A-Za-z0-9]{20,}$ ]] || { echo "That is not a Hugging Face token (it starts with hf_). Nothing saved."; exit 1; }

hf() { printf 'header = "Authorization: Bearer %s"\n' "$TOKEN" | curl -sS -m 20 -K - "$@"; }

WHO="$(hf https://huggingface.co/api/whoami-v2)" || { echo "Could not reach Hugging Face. Nothing saved."; exit 1; }
ROLE="$(printf '%s' "$WHO" | python3 -c 'import json,sys
try: print(json.load(sys.stdin)["auth"]["accessToken"]["role"])
except Exception: print("")')"
[ -n "$ROLE" ] || { echo "Hugging Face refused that token. Nothing saved."; exit 1; }
if [ "$ROLE" = "write" ]; then echo "That token can WRITE to your account. Make a Read token and run this again. Nothing saved."; exit 1; fi

mkdir -p "$(dirname "$FILE")"
printf '%s\n' "$TOKEN" > "$FILE"
chmod 600 "$FILE"
echo "Saved ($ROLE token), readable only by you."

CODE="$(hf -o /dev/null -w '%{http_code}' "https://huggingface.co/api/models/$MODEL/auth-check")" || CODE=000
case "$CODE" in
  200) echo "DONE. This token can download the voice model. In Kizzy say: start Kizzy Live" ;;
  *)   echo "One step left: open https://huggingface.co/$MODEL , accept the license, and make sure the token may read gated models." ;;
esac
