# Kizzy GPU strategy (2026-11-27)

## What we measured today
- Laptop: 8 CPU threads, **6 GB RAM (about 1 GB free)**, AMD integrated graphics, no CUDA GPU.
  It can orchestrate and run one 3B model. It cannot hold speech-to-text, a bigger brain and a voice at once.
- Local models: `dolphin3-qwen2.5-3b` (Kizzy), two `phi-4-mini-heretic`, `moondream` (sight), `nomic-embed-text`.
- Spaces: `beryl-lite` and `beryl-vanity` running (free ZeroGPU); `kizzy-live-voice` paused (t4-small, paid);
  `storyville-images` paused.
- Kizzy's permissions: `computer` on; `shell`, `write`, `browser`, `external` off.

## Four lanes

| Lane | Runs | Cost | Limit |
|---|---|---|---|
| 1. Laptop | Orchestration, memory (never leaves), 3B chat, sight, Kokoro voice | free | RAM |
| 2. HF ZeroGPU | Beryl Lite and Standard renders | free | about 40 GPU-minutes a day (about 9 15 s Lite films). This was last night's wall |
| 3. Vultr session | Whisper + 12-14B brain + Chatterbox voice for work sessions; text to image; non-explicit Vanity | A16 $0.47/h or L40S $1.67/h | bills until destroyed; use policy bans obscene content |
| 4. Kaggle | Spare draft capacity | free | never reached green; not on the critical path |

Rules: one session server at a time, auto-destroy after 1 hour, Kizzy never creates a server herself.
Private or intimate (TJ mode) conversation does not go to Vultr.

## Live voice
- First choice: L40S session (comfortable, low delay). A16 is the cheap test; its speed for voice is unmeasured.
- Reuse `voice-space/app.py` (Silero, Whisper turbo, Chatterbox Turbo) on the server, reached by SSH tunnel;
  `server/livevoice.mjs` gets a configurable address instead of the fixed Space URL.
- Brain: trial one 12-14B conversation model with a commercial-use license; measure first-sound delay.

## Chat
- Everyday: local `dolphin3`. Heavy or long tasks: the session server's model while it is up.
- Check the startup warning "no verified model in models/".

## Computer use: narrow tools, not the whole desktop
Raw desktop control by a small low-refusal model, on a machine signed in to GitHub, Hugging Face and Vultr
with a card attached, is the largest risk in the system. Give her tools with limits:

| Tool | May do | Needs approval |
|---|---|---|
| `render_queue` | free Lite/Standard renders, read quota left | per batch |
| `gallery_file` | list, name, file renders into a project | no |
| `shot_list` | draft scripts and prompts to a file in her project folder | no |
| `gpu_status` | read preflight and billing lamps | no (read only) |

No shell, no paid engine, no server create or destroy, no keys. Turn `computer` off for chat once these exist.

## Scope
These tools serve Kizzy's general work and non-explicit Lulu production. They are not built as a way around
Claude's own content limits.

## Next hour
| Minutes | Work | Cost |
|---|---|---|
| 0-15 | `render_queue` + `gallery_file` tools, with approval | free |
| 15-30 | Chat check: model warning, memory pressure, one real conversation test | free |
| 30-45 | Vultr P2: SSH key, firewall, auto-destroy (changes the Vultr account) | free |
| 45-60 | Voice server setup script, tested locally; first paid boot only on your OK | under $2 |
