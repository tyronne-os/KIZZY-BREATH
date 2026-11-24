# Kizzy · offline builder + chat manager

Updated 2026-11-24 (US Central).

## What changed

### Chat and project management
- The old “Kizzy is up” welcome card is gone.
- The composer opens on **Chats & projects**: create/resume/rename/delete chats, create/rename/delete projects, with counts and last-touched times.
- Chats are now persisted server-side in `data/chats/index.json` (600-file safe atomic writes) instead of browser-only `localStorage`.
- Header controls: `chats` (back to manager), `+ new` (new chat in the current project).
- Streaming conversations autosave; reopening a chat restores messages and token count.

### Always-current context
- `/api/health` and `/api/chats` return a live CST/CDT clock (`America/Chicago`).
- Every chat and agent system prompt gets an authoritative `LIVE CONTEXT` block with the exact local date/time and a `2026-11` workspace baseline.
- The composer footer shows the running local clock.

### Local builder / computer use
- New **Builder** tab in the work area.
- `/api/builder/status` reports permissions, desktop bridge readiness, and the live clock.
- `/api/builder/tool` runs local tools: `fs.list`, `fs.read`, `fs.write`, `shell.exec`, plus 16 desktop tools via `computer-use-linux` (`get_app_state`, `screenshot`, `click`, `type_text`, `press_key`, windows, etc.).
- The agent loop can call the same `computer.*` tools with fenced ` ```tool ` blocks.
- All builder/agent tool calls are appended to `data/builder-audit.jsonl`.

### Offline hardening
- External routes (`/api/job-hunt/jev/*`, `/api/beryl/buzz/*`, `/api/admin/ingest`) are blocked unless `permissions.external` is explicitly enabled.
- The Chrome navigator and URL ingest reject non-loopback URLs by default.
- Default Browser URL is `about:blank`; Preview opens the local UI.
- `GET /api/settings` redacts provider API keys; redacted values are not written back on save.
- CSRF guard rejects cross-origin mutating requests.
- Skill names are sanitized before writing.
- Added the missing `/api/security/recheck` endpoint used by the client.

## Important limitation

The local weights were **not retrained**. There is no offline way to make Qwen3 genuinely know events after its training cutoff. What is new is an authoritative runtime date/time context (US Central, DST-aware) and a November 2026 workspace baseline injected into every prompt, plus local tools to verify facts from files. When the model does not know something, it is instructed to say so rather than invent it.

## Permissions today

`computer: true`, `shell: false`, `write: false`, `browser: false`, `external: false`.
Shell, file writes, browser/CDP and external network remain opt-in in Settings; nothing here opens remote access (no SSH/VNC/RDP/TeamViewer/AnyDesk/Chrome Remote/CUPS).

## Verification performed

- `node --check` on `server/server.mjs` and `web/app.js`.
- Restart via `./start.sh` — model integrity OK, LocalAI `:8080`, voice `:8096`, UI `:8099`.
- `GET /api/chats`, `POST /api/chats`, `PATCH`/`DELETE` for chats and projects.
- Browser: home renders, new chat works, a prompt about the date returned “Tuesday, November 24, 2026 at 2:46:28 PM CST”, chat persisted and resumed with token count.
- Builder tab: status `Desktop bridge ready`, `computer.list_windows` returned live windows.
- External route probe returned `403 external network disabled`.
