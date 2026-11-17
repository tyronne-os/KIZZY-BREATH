#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")"/../.. && pwd)"
cd "$ROOT"
node apps/job-hunt/scanner.js >> logs/job-hunter.log 2>&1
date -Iseconds >> logs/job-hunter.log
