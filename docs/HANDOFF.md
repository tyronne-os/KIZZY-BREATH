# Kizzy Build Handoff & Rebuild Guide
**Date:** 2026-11-17
**Version:** kizzy-snap-20261117-2200+
**Repo:** tyronne-os/Kognitively-KIZZY (private)

## What Kizzy Is
Local-first private AI workspace running on Zorin OS 18.1, 8-core AMD Mendocino, 7GB RAM.
Full-screen dual playground 25% chat composer / 75% project area.
Powered by local uncensored Qwen models via LocalAI, Kokoro voice studio, browser/computer-use access, job-hunting automation.

## Core Tech Stack
- **Inference:** LocalAI v4.12.1 on :8080
- **Voice:** Kokoro voice studio on :8096, female-only voices
- **UI:** Custom Forge/Kizzy UI on :8099
- **Models:** 
  - mradermacher/Qwen3-1.7B-abliterated Q4_K_M ~13.6 tok/s 1.11 GB (active)
  - HauhauCS/Qwen3.5-4B-Uncensored Q4_K_M pinned revision c09cdbcdb1fefad6d335809d445621b5f5ba0c6e
- **Integrity:** server/integrity.mjs, manifest pinned to publisher LFS oid, quarantine on mismatch
- **Zero-trust:** No external connections, no netFetch, no stealth modules

## Key Features Built
- Dual playground 25/75 draggable split
- Claude-style composer with file upload, mic press-to-talk, read-aloud per message, CHAT/TASK/WORK/TJ mode toggle
- Expert personas: kizzy, task, work, tj, research, write, beryl
- Local skills system in `/skills/`
- Git integration with status pill
- Security daily audit for CDP browser automation
- USB backup system with 12-hour trailing snapshots, immutable restore
- Desktop launcher with gold metallic K-in-heart icon

## Directory Layout
```
/home/nola2027/Documents/kizzy/
  server/server.mjs          # Main server
  server/integrity.mjs
  web/index.html / app.js / style.css
  tools/kizzy-backup.mjs
  tools/model-verify.mjs
  models/manifest.json
  skills/
  docs/
  start.sh
```
USB mirror: `/media/kizzy-memory/kizzy-snaps/`

## Startup
```bash
cd ~/Documents/kizzy
./start.sh
```
Starts LocalAI, Voice, Server in order with integrity gate.

## Recent Changes
- Renamed Forge → Kizzy across codebase
- Removed all external connections, zero-trust
- Added TJ Mode and Beryl Krewe multi-model staff
- Added security daily audit for CDP
- Added desktop launcher
- Added Miranda provider to OpenCode config
- Added TJ's Staff section in composer

## Rebuild Instructions
1. Clone repo to ~/Documents/kizzy
2. Install LocalAI backend: `local-ai run --address 127.0.0.1:8080 --models-path ./models --backends-path ./backends`
3. Verify models hash via `node tools/model-verify.mjs`
4. Start server: `node server/server.mjs`
5. Open http://127.0.0.1:8099
6. Restore USB backups if needed via `tools/kizzy-backup.mjs restore`

## Security Notes
- All models integrity verified, quarantine dir ~/.local/state/kizzy/quarantine
- CDP port 9222 localhost-only, daily audit logs to ~/.local/state/kizzy/security.log
- No external APIs, zero-trust

## Handoff Contacts
- Repo: tyronne-os/Kognitively-KIZZY
- USB: /media/kizzy-memory/
- Backups: ~/.local/state/kizzy/backups/

## Next Steps
- Purple UI theme pending
- Beryl → Kizzy promotion pipeline design complete
- Beryl 4D human realism research
- Lulu White Mohangany Hall digital human project

---
This is a living build. See docs/BERYL_TO_KIZZY_PIPELINE.md for future architecture.
