# KIZZY BREATH — handoff

Written 2026-12-15 19:08 CST (America/Chicago). No keys, tokens, chats, voices or private files are stored here; never add any. Keep this file private.

---

## The new home

**`github.com/tyronne-os/KIZZY-BREATH`** (private) is now the single source of truth. It holds the full 198-commit history — every older build plus everything from this session — pushed 2026-12-15. Default branch `main`.

---

## The three GitHub repos we will delete (once KIZZY-BREATH is confirmed good)

These are the older homes. They are private and will be removed after this handoff is reviewed and KIZZY-BREATH is verified to hold everything.

### 1. `KIZZY-BUILDER-LOCKED` (private · ~34 MB · last updated 2026-11-25)
The original working repo. Full code: `server/` (the Node router, ~5900 lines), `web/` (all pages), `tools/`, `docs/`, `skills/`, `data/`, `models/`. This was the live repo for the whole project until today. Its local clone is at `/home/aermekf/KIZZY-BUILDER-LOCKED` and its `origin` remote still points here. Everything in it has been pushed into KIZZY-BREATH, so it is safe to delete.

### 2. `KIZZY-HARNESS-V1` (private · 11 KB · last updated 2026-12-02)
A fresh, quietly-named repo created after the repeated name churn ("Kizzy Builder" → "Kizzy Harness"; "Vanity" → "Highclere"). It holds only two documents — `MASTERCLASS.md` and `handoff.md` — and never received the code. Its handoff doc is the clean onboarding reference (LocalAI setup, Podman notes, standing rules). Redundant now that KIZZY-BREATH carries the code; delete.

### 3. `KIZZY-HIGHCLERE` (private · ~15 MB · last updated 2026-11-30)
The older diffusion studio repo (the pre-rename "Highclere"/vanity studio). It predates the Kizzy Harness merge and is superseded by the studio code already inside `web/studio.html` + `web/vanity-backend.html` in KIZZY-BREATH. Delete.

> After deletion, the only KIZZY repo that remains is **KIZZY-BREATH**.

---

## Everything built this session — upgrades in detail

### 1. EDU page restored (`web/edu.html`)
- Restored the **"Kizzy EDU Library"** from `Downloads/LLM Model Library Interface-project.zip`.
- A model library with three tabs — **Language / Diffusion / Voice** — 9 models each (Qwen, Llama, Mistral, Gemma, DeepSeek, Phi, FLUX, SD3.5, Wan, LTX, Whisper, Kokoro, XTTS…), pagination (15 pages), a phone-mockup frame, and a TUNE side panel (temperature / top-p / LoRA rank / learning-rate sliders + adapters).
- React 18 runs from local `vendor/` (no unpkg dependency) via a `window.__resources` mapping; the DC runtime (`web/support.js`) was vendored.
- Nav entry "EDU" added to all 7 pages with a nav.

### 2. Landing page nav + cleanup
- Uniform centered nav bar (Home · HIGHCLERE · EDU · Holla · Krewe · Utilities) moved into the topbar.
- Deleted: the flashing "KIZZY HIGHCLERE" light, "Kizzy Live" title text, the gold EDU/HOLLA buttons, the single KREWE button, and the whole bottom status bar (engine down / fetch failed / RAM / net / perms / OFFLINE-CAPABLE). The Storyville siren was kept.
- `sitenav` styling added to `web/style.css`.

### 3. Resizable + collapsible panes
- **Chat panel resizer fixed.** Root causes: `body.stage-idle #chatpane` used `!important` (beat the inline flex-basis), and a `mouseleave` listener cancelled the drag the instant the cursor left the 12px divider. Both fixed; the divider is now 12px with a 3px line and drags left/right (verified in headless Chrome: grow +206px, shrink −144px).
- Chat and voice panes have collapse buttons (⇔), persisted to localStorage.
- The floating Kizzy panel (`#kzf`, `web/kizzy-follow.js`) is resizable on every page — drag its left edge for width, top edge for height, corner for both — persisted.

### 4. Chat model: NVIDIA Nemotron Super 120B
- Default provider switched to **`nvidia-nim`** / `nvidia/nemotron-3.5-super-vl-120b-a12b`.
- Fixed `resolveModel()` to strip provider prefixes (`huggingface/`, `local/`, `nvidia-nim/`…) before the API call.
- Added `forceModel` setting so the saved browser selection can't revert the model.
- Fixed `EXPERT_PROVIDER_MAP` + `MODEL_MAP` + `EXPERT_MODEL` so Task/Work/Research/Write all point at NVIDIA NIM.
- TJ mode falls back to NVIDIA NIM when the local model isn't running (with full `maxTokens` restored — a `lockTJ()` 170-token cap had been starving the reasoning model).
- Removed a hardcoded OpenCode Go key from `server/server.mjs` DEFAULT_SETTINGS (now lives only in gitignored `data/settings.json`).
- NVIDIA key saved to `data/settings.json` (nvidia-nim) **and** `~/.config/kizzy/providers.json` (the BYO store that `byo.complete` reads).

### 5. Response length ("longer but on subject")
- Removed every "short replies / one to three short sentences / concise" instruction across `skills/persona/core.md`, `server/local-memory.mjs`, `PERSONA`, `SYSTEM_BASE`, and `server/lead.mjs`; replaced with "answer at the length the moment deserves, stay on subject."

### 6. Build tab (Directors View)
- New **Build** tab in the center pane with three columns:
  - **Live build trace** — agent steps (read / write / edit / run) stream in as they happen, colour-coded.
  - **Files changed** — per-turn list of written/edited files with badges; click to open in Files.
  - **Preview** — renders the built app.
- Plus Rollback (git) and Clear-trace actions.

### 7. Git integration
- New endpoints: `GET /api/git/diff`, `POST /api/git/commit`, `POST /api/git/rollback` (revert uncommitted changes via `git checkout -- .` + `git clean -fd`).

### 8. Design tokens (per-project)
- In the Projects tab: primary colour, background colour, font, and corner radius, stored per-project in localStorage and passed to her builds.

### 9. Cost tracking
- Per-turn token count + estimated cost shown in the composer (`S.tokens tok · $0.0000`), with a per-model rate table.

### 10. Design mode
- New **Design** button in the composer that primes Task mode for UI work.

### 11. Voice pipeline — fully restored (the big one)
- **Kokoro TTS** (`server/voice.py`, port **:8096**): model `kokoro-v1.0.onnx` + `voices-v1.0.bin` (325 MB + 28 MB) downloaded from `thewh1teagle/kokoro-onnx`, **29 female voices** verified.
- **faster-whisper STT** (`server/stt.py`, port **:8097**): `base.en` model loaded.
- Python deps installed: `kokoro-onnx` + `onnxruntime` + `numpy` → `pylibs/`; `faster-whisper` + `ctranslate2` → `pylibs-stt/`.
- **Both pipelines parked on the USB vault** for privacy and off the main disk:
  - Voice 1 (primary): `/media/aermekf/KIZZY-VAULT/voices/`
  - Voice 2 (backup, identical): `/media/aermekf/KIZZY-VAULT/voices-backup/`
  - The app's `voices/` is a symlink → USB Voice 1. `voices` and `voices/` are gitignored (the models never enter git).
- End-to-end TTS verified through `/api/voice/tts` (WAV, 24 kHz mono).

### 12. Floating Kizzy voice agent redesign (`web/kizzy-agent.js`)
- **Circular voice wave** — a 56-bar canvas ring that surrounds her photo and reacts live: green to your mic (listening), pink to her real audio (speaking, via a Web Audio analyser), gold while thinking, amber breathing at idle.
- **Photo 25% larger** (92 px → 115 px) with a breathing idle animation.
- **Hover-only controls** — volume + settings icons appear on mouse-over her face; the volume reveals a live slider (persists, maps to her audio gain in real time).
- **Voice Studio overlay** — a larger panel (up from her face) with: 29-voice picker (loads the **actual** voice list from `/api/voice/voices`), blend voice + amount, mastering (max realism / natural / warmth / clarity / none), speed, and a "▶ Hear her" preview. Auto-saves on change.
- State-aware colour scheme, tooltips, and persistence (volume + voice settings across sessions).

### 13. Assorted fixes
- `health()` null-guarded for the removed status-bar elements.
- `presetBtn` optional-chained (it was removed from the topbar but still referenced).
- HOLLA nav unified to the global menu; HOLLA nav centred.

---

## Services & ports

| Service | Port | What |
|---|---|---|
| Kizzy app | `:8099` | `node server/server.mjs` (router, chat, static) |
| Kokoro voice (TTS) | `:8096` | `env PYTHONPATH=pylibs python3 server/voice.py` |
| faster-whisper STT | `:8097` | `env PYTHONPATH=pylibs-stt python3 server/stt.py` |

- `./start.sh` starts integrity → LocalAI (:8080) → voice (:8096) → app (:8099). The STT service is auto-started by the app (`ensureEars`). Use `./start.sh status` / `stop`.

## Model config

- Default: `nvidia-nim` / `nvidia/nemotron-3.5-super-vl-120b-a12b`, locked by `forceModel`.
- NVIDIA key in `data/settings.json` (gitignored) and `~/.config/kizzy/providers.json`.
- Hugging Face and OpenCode Go keys remain configured as fallbacks.

## Voice vault (private)

- Voice 1: `/media/aermekf/KIZZY-VAULT/voices/` · Voice 2 (backup): `/media/aermekf/KIZZY-VAULT/voices-backup/`
- The USB is ext4 (28.9 GB, 27 GB free) mounted at `/media/aermekf/KIZZY-VAULT`. If it isn't writable, run `sudo chown -R aermekf:aermekf /media/aermekf/KIZZY-VAULT`.
- It also carries the old distro's memory: `kizzy/latest/` (card.md, memory.md, learned.md, voice.conf, profile.json) and three `kizzy-2026-12-08_*.tar.gz` backups (the largest holds the full `guard/history` git repo with the old agent/studio/voice code).

## LTX-2.5 video via SwarmUI + render speed (2026-12-16)

- **SwarmUI 0.9.8.4** is installed on the Vultr instance at `/root/swarm-install/SwarmUI`, run via `./launch-linux.sh --launch_mode none`, bound to `127.0.0.1:7801` only (reach it through an SSH tunnel; nothing is exposed publicly). **ComfyUI is only the hidden engine** — SwarmUI auto-installed it under `dlbackend/ComfyUI` and self-starts one backend per A16 GPU on shifting ports (7821+). Never use the ComfyUI UI directly.
- **LTX-2.5 (22B)** lives at `/root/models/ltx-2.5` on the instance (188 GB): distilled + dev `comfy-int8-convrot` diffusion (21 GB each), Gemma4-12B int8 text encoder (15 GB), video/audio VAEs, LoRA, latent spatial/temporal upscalers. Symlinked into both SwarmUI `Models/{diffusion_models,text_encoders,clip,VAE,Lora,latent_upscale_models}` and the ComfyUI model dirs. **Do not symlink into `Models/Stable-Diffusion`** — that registers LTX as a checkpoint and breaks generation ("VAE is invalid: None" from the audio-VAE loader).
- **Proven renders** via the SwarmUI API (`GenerateText2Image`, `images:1`, `videomodel` + `initimage` + `videoframes:241` + `videofps:24` for I2V): a text-to-video test MP4, and Pose 1 (over-shoulder, from `~/Downloads/her face/lulu-side.jpg`) → `~/ltx-posing-10s.mp4` (1152×768 @ 24 fps). Pose 2 (full-back, `lulu-theback-4.jpg`), close-up glamour (`EDEN-PERFECTION1.jpg`), silhouette turn, and a back-view strap-adjust finale were rendering/queued in parallel on the two backends at last check.
- **Speed (same quality) — the big lesson:** SwarmUI defaults video to **1152×768** ("Image Aspect, Model Res") and *ignores* width/height in I2V, so each 241-frame segment takes ~50 min with VRAM at 14.7/15 GB (CPU-offload paging). For future segments use: `videoresolution: "Image"` + width/height **640×416** for diffusion, then the on-disk **latent spatial upscaler ×2** before decode (final ~1280×832 — LTX's intended workflow), and `torchcompile: true` (~1 min compile per backend, then faster; output identical). Keep distilled int8 / 8 steps. `VAETileSize` saves VRAM but is *slower* — tiling is an OOM fallback only.
- **SwarmUI ops:** graceful restarts only — hard kills corrupt the LiteDB (`Data/Users.ldb`: "page type must be collection page"; fix = stop, move `Users.ldb*` aside, relaunch). Relaunch: `cd /root/swarm-install/SwarmUI && setsid nohup ./launch-linux.sh --launch_mode none > /root/swarm-ui.log 2>&1 < /dev/null &`. Backend ports shift on every restart; SwarmUI tracks them internally.
- **Still pending:** point the Highclere flagship engine in `server/server.mjs` at the SwarmUI API (replacing the Kandinsky/HF-job path), then mux per-staff Qwen3 cloned voices over silent LTX renders with ffmpeg.
- **New hardware:** a 32 GB Dell arrives 2026-12-16 for offline use (planned).

## Standing rules (carry into every project)

1. **No secrets in repo/docs/chat.** Keys live in `data/settings.json` and `~/.config/kizzy/providers.json` (both owner-only, both gitignored). Never print or commit them.
2. **No push/publish/delete/money/GPU-rental without TJ's explicit word.** Commits are local and small.
3. **Nothing points at Hugging Face or any model hub for private work** unless TJ says so. Local + NVIDIA NIM are the sanctioned paths.
4. **Never restart or kill the running Kizzy server** — TJ restarts it (`bash tools/kizzy-go.sh` or `./start.sh`).
5. **Date + US Central time on every entry** (`TZ=America/Chicago date '+%Y-%m-%d %H:%M %Z'`).
6. Adults-only content; nothing sexual involving a child or childlike voice; consent required for real people.
