#!/usr/bin/env bash
# Push the current commit to GitHub, upload the same files to the private Hugging Face Space, then compare.
# Commit your work first. Stops if either side fails.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
[ -z "$(git status --porcelain)" ] || { echo "Commit your changes first:"; git status --short; exit 1; }
[ "$(gh repo view tyronne-os/KIZZY-BUILDER-LOCKED --json isPrivate --jq .isPrivate)" = true ] || { echo "GitHub repo is not private: stopping"; exit 1; }
git push origin main
python3 tools/mirror_hf.py --upload
