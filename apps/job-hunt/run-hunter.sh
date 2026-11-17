#!/usr/bin/env bash
set -euo pipefail
ROOT="/home/nola2027/Documents/kizzy"
NODE="/home/nola2027/.local/bin/node"
cd "$ROOT"
"$NODE" apps/job-hunt/scanner.js >> logs/job-hunter.log 2>&1
date -Iseconds >> logs/job-hunter.log
