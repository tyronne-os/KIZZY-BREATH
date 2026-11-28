# Beryl Vanity: full handoff

Written 2026-11-26 for whoever tunes Beryl next (a coding agent, Kizzy, or the owner).
Private repo. Keep this document private. It contains no keys or tokens; never add any.

---

## Pick up here (updated 2026-11-28 06:12 CST)
**2026-11-28 12:50 CST · Saved to GitHub at TJ's request** (the "Not committed" notes below are now committed). Full picture: `docs/KIZZY_OWNERS_MANUAL.md`.
Open: one finished estate clip, Vultr limit and adult-friendly host, Château server, 12 portraits, desktop screen mission, voice agent.

**2026-11-28 12:32 CST · Bye Bebe audit:** every Bye (Home, typed/spoken, floating panel, Kizzy Live, Vanity, terminal) now destroys ALL rented GPUs (`/api/bye`, `server/bye.mjs`)
and reports what Vultr shows. A Bye during creation waits and destroys. App off: `node tools/bye.mjs`. Tested in a hidden browser, real full Bye ran with nothing up. Not committed.

**2026-11-28 12:26 CST · Vanity siren:** Home's TJ MODE siren (red off, amber starting, green ready) is in the estate bar.
TJ stopped the Loft test render at about 12:26 (server destroyed, credit $244.54): no real clip through the estate path yet.

**2026-11-28 12:15 CST · Vanity opens on the diffusion canvas:** `/studio.html` shows the node cluster full width with the estate bar; Generate is the next tab.
Real Loft test render started 12:14 CST (own server, self-destroys). Not committed.

**2026-11-28 12:13 CST · Vanity estate bar + gold node:** Hi Bebe per estate under the screen, own-server-only renders, clear cluster, Enter in the gold node.
Fixed: the header Bye Bebe called a function that did not exist (never stopped her). Tested with a pretend server; no real render yet. Not committed.

**2026-11-28 10:58 CST · Small brain test (Huihui Qwen3.5 9B on the A16, `brain: "small"`):** ready in 4 min; first words 1-9 s, full reply 8-42 s;
sees pictures; recalled the code word but then repeated her previous answer; rambles and invents details. Keep Gemma 3 12B for talking.
Server destroyed; about $0.48 used. Not committed.

**2026-11-28 10:44 CST · Hands-free screen test passes:** `node tools/screen-test.mjs` (hidden Chrome, read-only). Reading 16 s, clicking 61 s.
Weak spot: she is slow to notice a click already worked. TJ's real desktop test still not passed.

**2026-11-28 10:40 CST · Screen test:** operator and checker ran on TJ's desktop, but the front window was the chat, not the page,
so its count of 3 does not count. Added: one tab per address, repeat and 8-minute limits, `logs/mission.log`, NOT VISIBLE reply, Chrome new window.
These last fixes are unit tested only; rerun with the page in front. Not committed.

**2026-11-28 10:24 CST · Krewe missions:** "mission: …" or the Krewe page; Kizzy leads operator, checker, builder and the sealed thinker (`server/mission.mjs`).
Tests pass; one live thinker-only mission worked. Screen operator not yet run live (TJ must approve screen sharing).
Pending: render 12 Studio Krewe portraits after 11:00 CST (TJ). TJ's Studio Krewe (17 members, profiles, chat) not committed.

**2026-11-28 10:15 CST · Neocortex node 2N-NUT MEDIA:** company tree (46 leaves) from TJ's staff papers, in local memory only.
Open leaves join her own-server mind; director detail is recalled by name or role in TJ mode; never sent to hosted models.
Backup: `data/secrets/neocortex-before-company.json`. Not committed.

**2026-11-28 09:26 CST · TJ's Studio Krewe:** ten specialists at `/tj-team.html`, on TJ's own server only; TJ configures them.
Unit tested, not yet run live. Details `docs/KIZZY_TJ_TEAM.md`. Krewe nav link added. Not committed.

**2026-11-28 07:30 CST · HOLLA KIZZY saved.** Landing page: wave canvas on top, bring-in row with mic booth, Qwen chat playground
(VoiceDesign, Base, CustomVoice; female voices only), lips-only stage, mixing board with real pitch, speed, tone and
modulators, effects synthesizer, logo. Qwen voice server tested live earlier today (all three ways).
Not yet tried: a message through the new chat, a real mic recording, YouTube link import.
**Lips showcase:** Loft renders on a Vultr A16 failed twice on card memory; fixed with CPU text reading and tiled
decoding; first clip still rendering at save time. **Open:** chapter reader for the audiobooks (a voice per character),
Huihui 27B test (waits on Vultr monthly limit), Highclere lips.

**2026-11-28 CST · HOLLA voice studio** (`/holla.html`, `server/holla.mjs`, `docs/KIZZY_HOLLA.md`): import, keep,
vernacular and mind, transplant. Cloned speech not built.
**2026-11-28 06:37 CST · HOLLA sound desk:** ten-band EQ, effects with lamps, meter, presets, save mix, export WAV (tested in the browser on a
starter voice). Per-voice "cleared for erotic novels" permission, off by default. Link import not tried. Not committed.
**2026-11-28 06:49 CST · HOLLA speaks:** Qwen3-TTS on our A16 (design, copy, ready-made), all three tested live (14-16 s for 5-8 s of
speech). Lips-only stage with dancing lights; mic booth (recording not yet tried with a real mic). Not committed.
**Next (TJ wants erotic audiobooks next week):** long-chapter reading with a voice per character, and a place to sell
that allows synthetic and adult narration.
**2026-11-28 CST · Huihui Qwen3.5 27B test:** wired (`brain: "big"` on `/api/tj-cpu`), but Vultr refused the A40:
account monthly fee limit reached. TJ to request an increase.

**2026-11-28 06:12 CST · New feature: Instant Injection** (TJ's concept: "the model changes, not the personality").
Any model plugged into the Kizzy-verse is handed Kizzy herself. On her server: Who Am I at once, then 7 more layers over
15 minutes, only in quiet moments; the siren shows "mind 3/8". Code `server/mind.mjs`, design
`docs/KIZZY_INSTANT_INJECTION.md`, test `node tools/tests/mind.test.mjs`. Built and unit-tested; not yet run live.
Rule from TJ: every new entry in the handoff, docs and logs carries date and Central time.

**No rented servers are running.** "hi bebe" builds her server again (A16, $0.471/h) in about 4 minutes.

**Working in this version**
- TJ mode: Gemma 3 12B (unfiltered, sees photos) on her own server, 2.5-4 s to first words in a five-turn test; locked to
  our own machines. Desktop Hi Bebe / Bye Bebe, one siren with meter, spoken sentence by sentence (voice on laptop).
- Task mode: Kizzy Lead builds in this folder (NVIDIA; DeepSeek first when the OpenCode plan resets), Mia voice via
  Magpie, her professional self included. She can screenshot and read her own screen (chat and pictures blanked).
- Krewe: works on this project, reaches only GitHub, Hugging Face and NVIDIA.
- Her panel on every page (`web/kizzy-follow.js`).
- Instant Injection (`server/mind.mjs`, `docs/KIZZY_INSTANT_INJECTION.md`): built and unit-tested, **never run on a live
  server yet**. Who Am I at once, 8 layers over 15 minutes.

**Open**
1. Run Instant Injection live and listen to how she sounds; tune from TJ's examples.
2. Fast start from an NVIDIA voice then swap: not built. Mic and headphones: waiting.
3. Streamed cloned voice on her server (`server/tjtalk.mjs`): written, not wired, never booted.
4. Krewe on TJ's model: only if TJ asks. Highclere render test: on TJ's go.
5. The old full-screen voice chat socket ignores every message (existing fault).

---

## Update 2026-11-27 (read this first; it overrides older sections below)

Branch `feat/beryl-studio-preview`. `main` is behind this branch.

### Where things stand
- **Beryl Vanity studio** has a new layout (`web/studio.*`): prompt, Render and item actions on the left; the centre is only the viewer; right panel = everything made since Kizzy started; Gallery in the bottom dock.
- **Full screen:** clicking any picture or video opens it full screen with zoom, pan and frame stepping (`web/fullview.js`).
- **Right panel** (`web/history.js`): closed until a project's first render; Save, Move, Share (copies to `~/Downloads/Beryl Share`), Group (project, title, tags, description), Trash.
- **Gallery trash** moves files to the computer's Trash. Copies already in the private vault stay there.
- **Invoices tab** (`web/invoices.js`, `server/usage.mjs`): real usage only. A dollar figure appears only where the owner saved a confirmed rate or marked a free trial. Ledger `data/usage.jsonl` (git-ignored).
- **No prices on Vanity buttons.** Flagship still waits for "confirm". Its backend is still being engineered by the owner.
- **Voice directing** (`server/vanity.mjs`, `tools/vanity "..."`): say "open vanity"; plain commands run locally; loose requests go to a hosted NVIDIA model with only the shot, project names and the sentence. No terminal panel in the UI (removed on request).
- **Vultr** (`server/vultr-live.mjs`): picks the cheapest fit. Voice or private computer use = A16 16 GB; both = A16 32 GB. Quotes, waits for confirm, destroys when idle. Computer use otherwise runs free on NVIDIA.
- **Lulu White is on hold until 2026-12-15** (render queue holds itself).
- **Wording policy:** do not use or market the term "AI". The corner badge was removed from Kizzy's portrait.

**Last updated: 2026-11-27, about 9 PM Central.**

### Mirrors stay in sync (owner's rule)
Deleting means deleting everywhere. A studio Trash now also removes the file from the private vault on the next backup
(`tools/vault_backup.py` reads `data/vault-deletions.jsonl`). Commit deletions to Git too, and keep `main` current.
Destroying a Vultr server already removes it at the provider. Older copies remain in Git and vault history.

### Kizzy's team (added late 2026-11-27)
- Say `team, <build design>`. A manager model (`server/team.mjs`) returns up to 5 steps; Kizzy shows them; `go` runs them, `no` drops them, `stop` halts.
- Workers are the existing ones, so their confirm gates still apply: builder (crew), screen (computer use), studio (Vanity), server (Vultr quote only).
- Manager: `HuggingFaceTB/SmolLM3-3B` when a Hugging Face key is saved in Providers (not saved today, so it uses NVIDIA `minimax-m3.1-flash`). SmolLM3 is untested here.
- Audit: model chip, Create Video, admin Save and Kizzy Studio's side tabs had no handler and are now wired. `server/browser-attach.mjs` is an unused stub nothing loads; delete or finish it.
- Computer use: tests pass on a drawn screen and the desktop portal answers, but it has never run on the real desktop. First try: "computer, open the calculator" and approve the system box.

**Model reference: [docs/KIZZY_VANITY_MODELS.md](../docs/KIZZY_VANITY_MODELS.md)** (names, limits, round-one results, GPU rules). Master portrait: `~/vault/masters/kizzy-master.png`.

### Tests move to Vultr (2026-11-28; owner: test all three on the new platform, Highclere first)
- "start the loft server" + "confirm": Kizzy Loft on a Vultr A16 ($0.47/h); Loft renders use it while it is up, otherwise the free Space. "stop the loft server". Never booted; 16 GB with offload is unproven.
- Highclere on Vultr: `beryl-vanity/highclere/app.py` on an A100 80 GB ($2.397/h, cap $3.50). "start the highclere server" + "confirm"; flagship renders use it while up. Never booted. HF credit is being reloaded 2026-11-29.

### Tier names (owner, 2026-11-28)
- Kizzy Loft (Floor/Lite), Kizzy Château (Mid/Standard), Kizzy Highclere (Top/Flagship, confirmed by the owner). Internal ids stay floor/mid/top and lite/standard/flagship.

### Krewe manual and upgrades
- `docs/KIZZY_KREWE.md` (in Kizzy's operations memory). `~/openclaw-private/upgrade.sh versions|set|back`; copies in `tools/krewe/`. Tested 2026-11-28: answers and plans; commands stay off.

### Canvas, Krewe dashboard, audit (2026-11-28)
- The backend canvas is a view inside the studio (Backend tab). Progress panel: launch sequence, live log, what we have learned. Click a node to learn it; drag a gallery clip onto the gold node to continue it; studio renders light the cluster.
- `/krewe.html` (Utilities, "Kizzy Krewe"): status, deployments, audit trail (`server/audit.mjs`, data/krewe-log.jsonl).
- Still open: Mid INT8 engine; Vanity SwarmUI server not connected to the Render button; first real Kizzy Live start (owner's last test); Krewe commands inside the container stay off until the owner says yes.

### Tiers and cap (2026-11-28; overrides the older $0.80 Flagship notes)
- `beryl-vanity/tiers.json`: Floor Lite distill ($0.30-0.50), Mid INT8 Pro ($0.80-1.50), Top Pro distill ($2.50-3.50). Cap for Kizzy Vanity renders: $3.50/h. Other GPUs (voice, Vanity SwarmUI server) keep the $0.80 cap.
- Top runs on HF Jobs `rtx-pro-6000` ($2.75/h; HF Jobs lists no H100). Mid INT8 is not built (Wan renders it). `t8mars` repo not found.

### Kizzy Vanity (renamed from Beryl Vanity) and its backend canvas
- Product name is Kizzy Vanity; internal names, folders and tags keep the old word.
- `/vanity-backend.html` (React, from the owner's design handoff) driven by `server/kvpipeline.mjs`: safety gate, retrieval (NVIDIA embeddings) over past shots and the guide, NVIDIA router, free tiers by default, realness score.
- Owner's rule: helper models only hand off; they never choose or rewrite. The model is named in the prompt ("use flagship", "[wan]", "model: lite"). Quality here is worth paying for: these clips are the base layer for future live human avatars.
- DeepSeek V4.1 Flash returns 410 on the owner's NVIDIA key, so the router is Nemotron Nano Omni.
- No real render has been run through it yet. The Krewe dashboard in Utilities is requested and not built.

### Kizzy Krewe (the claw, renamed by the owner)
- Container has `rea-agents@6.10.1` (upstream morluto/rea; avoid look-alike repos) and `cli-anything-hub==0.4.1`. Voice: "start the krewe", "krewe, <task>", "stop the krewe".
- Not switched on: shell/file tools inside the container are still denied, so the Krewe cannot yet run REA or cli-hub. No 24-hour loop is built. Both await the owner's yes.
- Owner context: videos are made in house only; customers get no generation feature.

### Flagship on a cheaper card (late 2026-11-27)
- Flagship now launches on HF Jobs `l4x1` (L4 24 GB, $0.80/h) with CPU offload; the H200 requirement and the RTX retry are gone. Never run: it may run out of memory. HF Jobs also needs prepaid credit (a 402 was seen before).
- Every run is logged (`server/flagtrials.mjs`). "rate the last flagship 8", "flagship report".

### GPU rules (latest, owner)
- Hard cap $0.80 an hour (`CAP_HOURLY`). Always start on the smallest GPU that can try the job: today that is the A16 16 GB at $0.47 for both Kizzy's voice and Vanity.
- The Vanity server runs SwarmUI (MIT), not the ComfyUI interface. SwarmUI uses ComfyUI as its engine underneath; its first run shows a setup page. Never booted for real.
- A Hugging Face token is needed only to download the gated PersonaPlex voice weights. Free Lite and Standard also use the owner's Hugging Face login.

### GPU spend: two things only (owner, late 2026-11-27)
- Kizzy's live voice on the GPU while her skills are perfected (A16, $0.47/h), and Beryl Vanity on a GPU while the human-realness signature is worked out (L40S 48 GB, $1.67/h). Computer use and models stay on NVIDIA.
- Vanity server: "start the vanity server" then "confirm"; "vanity server status"; "stop the vanity server". ComfyUI on 127.0.0.1:18188 through SSH; outputs copied to `~/vault/renders/` before destroy.
- Not built: model weights and render workflows on that server, and sending Vanity's Render button to it. Never booted for real.
- Measured voice turn without a GPU: about 3.5 s (hear 1.0, first sentence 0.25, speak 1.5, wait 0.75). A faster streaming loop is offered, not built.

### GPU Strategist (owner's rules)
- A GPU is rented for live voice only. Computer use and models stay on NVIDIA (Enterprise and startup programme). No LoRA training on rented GPUs: the owner has another method.
- `server/gpuagent.mjs`: quote, budget, waste audit, and a CPU report from live Vultr plans. Voice: "gpu plan for live voice", "gpu audit", "cpu report".
- The private screen-model server and its Voice/Computer/Both picker were removed.

### Operations brain and staff
- `server/opsbrain.mjs`: manuals searched during chat, plus the OPERATIONS node in the Neocortex. Add new manuals to `MANUALS`, new layers to `LAYERS`.
- `server/staff.mjs`: "create staff <name> to <duty>", "ask <name> …", "teach <name>: …", "show lessons", "approve lessons". Approved work collects in `data/training/staff.jsonl`.
- No model has been fine-tuned; that file is the dataset for later.

### Look and reach (owner's rules)
- Every page uses Vanity's dark purple variables (`web/style.css` :root). New pages link `/style.css`.
- Every section is registered in `SECTIONS` in `web/kizzy-agent.js`; the team has an `app` worker that opens them.
- The first-run auto-open of Admin was removed.

### Factory (self-hosting; docs/FACTORY.md)
- `node tools/factory.mjs plan|up|status|key|tunnel|push|down` for `relay` ($5/mo) and `claw` ($20/mo). Podman, no web panel.
- Voice: "deploy the relay" (quotes, then "confirm"), "factory status", "take down the relay".
- Tested with a fake Vultr only. WireGuard is not installed on the laptop (`sudo apt install wireguard`).
- Owner's instruction: no content policing they did not ask for.

### Security wrap (evening 2026-11-27)
- `docs/STORYVILLE_SECURITY.md`: push-out publishing design, tool picks, legal gates, hosting problem.
- `tools/storyville-vault.mjs`: add, approve, publish, takedown, verify under `~/vault/storyville/`.
- Port 3100 (Beryl Neocortex) now binds 127.0.0.1. Chats, memory and voice samples are no longer tracked in Git
  (history still has them; backup in `~/vault/backups/`). The owner is replacing the keys.
- Not built: the relay, the inquiry form, WireGuard setup.

### KIZZY STEALTH (owner's protocol; see docs/KIZZY_STEALTH.md)
Run `node tools/stealth-check.mjs`. Open items on 2026-11-27, owner to decide:
1. Rotate keys: older commits contain GitHub, Hugging Face, Kaggle and NVIDIA key strings. Current files are clean. Not checked whether they still work.
2. Chats, memory and voice samples are tracked in Git and on GitHub.
3. A Next.js server on port 3100 (BERYL NEOCORTEX/beryl-production) listens on all interfaces.
4. Kizzy's `computer` permission is on for the chat path without per-action approval.
The claw answered its first request on 2026-11-27. Vanity has a Home button.

### The claw (OpenClaw, built 2026-11-27)
- Rootless Podman (not Docker). Files in `~/openclaw-private/`, outside this repo: `claw.sh key|start|stop|status|check`, `openclaw.locked.json`, `build/Containerfile`, `source/` (reference only).
- Pinned npm `openclaw@2026.11.10`. Published on 127.0.0.1:18789 only, token required, no capabilities, read-only root, own volumes, no home folder. Only the memory plugin loads. It can still reach the internet and local network.
- Kizzy: "start the claw", "claw, <task>", "stop the claw", or as a team worker (`server/claw.mjs`).
- Needs: the owner runs `~/openclaw-private/claw.sh key` once. No task has been answered yet. Uses about 950 MB of RAM while up.

### Next direction: our own private "Open Claw" (owner's idea, not built)
Keep it ours, on this laptop; do not install a third-party agent with broad access. Already here: voice, memory, computer use, sandboxed builder, studio and server workers, manager. Still missing:
1. A task queue that keeps working in the background and survives restarts.
2. A scheduled check-in (heartbeat) that reports what finished or is waiting for approval.
3. A private way to reach Kizzy from a phone.
4. A skills folder: new abilities added as small reviewed files.
Keep every send, delete, spend and install behind a confirm.

### Not yet proven
- No Vultr server has ever been booted by this code. Live voice also needs a read-only Hugging Face token in `~/.config/kizzy/hf-readonly` and the PersonaPlex license accepted.
- Nothing has been tried by actual voice with the new Vanity or Vultr commands.
- No real render has been started through the director (tested against a fake studio). Flagship has never completed from this setup.
- Share and Save in the right panel were not clicked. True full screen was tried only in the app's built-in browser.

### Known issues
- Server start logs "no verified model in models/": local chat may fail until a model is pinned. Not investigated.
- The `storyville-images` Space (still pictures) is paused.
- The `hf` git remote, `sync-mirrors.sh` and `tools/mirror_hf.py` point at a deleted Space.
- The Kizzy Live bar on the main screen still shows Vultr's list price before renting (kept as a guard).
- Private guide with diagrams: `docs/private/BERYL_VANITY_GUIDE.html`, on the laptop only (git-ignored).

### Run and test
```bash
cd ~/KIZZY-BUILDER-LOCKED && ./start.sh
node tools/tests/vanity.test.mjs      # director: money and delete gates
node tools/tests/vultr-live.test.mjs  # server picker, limits, destroy (fake Vultr, no money)
```

---

## 0. Read this first

| Item | State at time of writing |
|---|---|
| Free video with sound (**Lite**) | Working. Default engine |
| Free silent image-to-video (**Standard**, Wan 2.2) | Working |
| Paid 1080p (**Flagship**, Kandinsky Pro) | **Blocked**: Hugging Face Jobs returns `402 credit balance insufficient` |
| Text to image (`storyville-images` Space) | **Broken / paused** |
| Storyville (Kaggle) | Has **never reached green**. Optional |
| Live voice (`kizzy-live-voice` Space) | Paused. Not upgraded |
| Kizzy local engine | Model installed in Ollama; the IDE's LocalAI engine on `:8080` was down |
| Code | Branch `feat/beryl-studio-preview` (not merged to `main`). Tags `beryl-vanity-v1.0.0`, `-v1.1.0` |

**Rules that never change**
1. Adults only. No sexual content involving anyone who is or appears to be under 18.
2. No sexual or intimate content of a real person without their consent. Characters are invented. "Lulu White" is presented as an AI character; do not market her as a likeness of any real person.
3. Never spend money without the owner choosing it: never send `engine: "flagship"` automatically.
4. Never put tokens in code, prompts, documents or chat.

---

## 1. What Beryl Vanity is

A private diffusion studio assembled from open models. **No training and no weight merging**: routing,
configuration, finishing and a UI around proven models. It started as a design to merge Kandinsky 6 and Wan 2.2.
The review (`docs/REVIEW.md`) rejected merging (incompatible shapes; Wan's two experts must stay separate)
and replaced it with an engine router.

```
Kizzy Builder IDE (this laptop, 127.0.0.1:8099)
  composer / ◆ BERYL studio (web/studio.*) / gallery (web/gallery.js)
        │  server/server.mjs  (router, jobs, stitching, gallery, backup)
        ├── Lite      → Space AIBRUH/beryl-lite      (free ZeroGPU)  video + sound
        ├── Standard  → Space AIBRUH/beryl-vanity    (free ZeroGPU)  Wan 2.2, silent
        ├── Flagship  → Hugging Face Job on H200     (paid)          1080p + sound
        └── Pictures  → Space AIBRUH/storyville-images (broken)
  outputs: diffusion/outputs/  ──every ~90 s──▶  datasets/AIBRUH/beryl-vanity-vault/ide/ (private)
```

---

## 2. Components and pinned versions

| Part | Model / repo | Revision | License |
|---|---|---|---|
| Lite | `kandinskylab/Kandinsky-6.0-Lite-distill-5s-Diffusers` | `4c487e8b4aeeb9059e5a77905aa2ddb59ec28f81` | MIT |
| Standard | `Wan-AI/Wan2.2-I2V-A14B-Diffusers` | `596658fd9ca6b7b71d5057529bbf319ecbc61d74` | Apache-2.0 |
| Standard transformers (bf16) | `cbensimon/Wan2.2-I2V-A14B-bf16-Diffusers` | `1f424b0caf6617cfb63822bb0298331bcf44e0e1` | repo states none; verify before commercial use |
| Standard 4-step LoRA | `Kijai/WanVideo_comfy` (LightX2V I2V 480p rank128) | `8260d429d19fd7a72304cad059160b95d843913f` | repo states none; verify before commercial use |
| Flagship | `kandinskylab/Kandinsky-6.0-Pro-distill-5s-Diffusers` | `80d5e6c7f646c5f512b684e2da0765618d805894` | MIT |
| Flagship upscaler | `kandinskylab/Kandinsky-6.0-VSR-2.0-distilled2steps-Diffusers` | `97dec7ebe8b617aecbaac1938d265c7b6cdb35a3` | MIT |

Sub-components (audio VAE, vocoder, text encoders) need their own license check before commercial launch.

---

## 3. Engine configuration

### 3.1 Lite (`beryl-vanity/lite/app.py`)
- `Kandinsky6TI2VAPipeline`, bfloat16, `use_safetensors=True`
- 10 steps, `guidance_scale=1.0` (distilled: do not change either)
- 121 frames at 24 fps (5.04 s). Sizes (h×w): 16:9 480×864, 9:16 864×480, 1:1 640×640
- 44.1 kHz audio generated with the picture. Optional reference image sets the first frame
- Prompts verbatim (no `expand_prompts`)
- `@spaces.GPU(duration=150, size="xlarge")`. The default (half) GPU slice failed with an NVML memory assert
- Space: Python 3.12.12, gradio 6.32.0, diffusers 0.43.0, transformers 5.24.1, torch 2.11.0
- Measured: 44 s GPU for one clip; 144 s wall for a 15 s film; about 270 s of daily quota per 15 s film

### 3.2 Standard (`beryl-vanity/app.py`)
- `WanImageToVideoPipeline`, both experts kept (`transformer` = high noise, `transformer_2` = low noise)
- LightX2V LoRA fused: scale 3.0 high noise, 1.0 low noise
- `guidance_scale=1.0` and `guidance_scale_2=1.0`. **Negative prompts therefore do nothing**
- Text encoder int8; transformers bf16. FP8 + precompiled AoT is **off** (`BERYL_AOTI=0`): it produced pure noise
- Max 81 frames at 16 fps (5 s); fits input into 480–832 px, multiples of 16
- **Human preset** (default on): appends motion direction, forces at least 8 steps, interpolates to 24 fps.
  Skip for one clip by starting the prompt with `raw:`; disable with Space variable `BERYL_HUMAN_PRESET=0`
- Size `xlarge` (counts double against quota). Python 3.10, diffusers 0.41.0, torch 2.11.0, huggingface_hub 1.33.0
- Preset effect measured on one shot only: small. Judge side by side before changing more

### 3.3 Flagship (`flagship_job.py`, launched by `flagship_local.py`)
- Kandinsky 6 Pro, 10 steps, guidance 1.0, 121 frames, 480×864
- VSR 2.0 at ×2.25 with **`num_inference_steps=2` (must be passed)**, attention backend `flex`,
  `torch._inductor.config.max_autotune = True`, frames in (never latents)
- Finish: crop to 1920×1080, film grain 4, H.264 CRF 14, AAC 256k
- H200 at $5/hour, about 6 minutes and about $0.50 per 5 s shot
- One retry on `rtx-pro-6000` if the job errors or gets no GPU in 10 minutes (never run for real)

### 3.4 Films longer than 5 s (`/api/diffusion/long`)
- A film is a list of 5 s shots joined by ffmpeg, audio included. Default length 15 s
- `mode: "chain"`: each shot starts from the last frame of the previous one. Flows, but **drifts**
  (a 15 s test grew extra people and lost a cup)
- `mode: "cut"`: every shot starts from the same reference. Consistent; looks like film cuts
- Lite and Standard: max 6 shots per render. Flagship: max 24
- A prompt with blank lines = one shot per paragraph

---

## 4. Maximum realness playbook

### 4.1 Reference pictures decide the result
- One sharp, well-lit reference per character and set. Match the target ratio (16:9 or 9:16)
- Keep the face large enough to read. Avoid hands cropped at the frame edge
- Reuse the same reference for every shot of a scene (`cut` mode)

### 4.2 Prompt shape
`[who stays in frame] + [one action] + [expression] + [light/camera, one cue each] + Audio: [speech in quotes, foley, ambience]. No music.`

- One action per 5 s. "turns, walks, sits, laughs and pours" becomes mush
- Say what must stay: "She is alone. The candles stay lit behind her. Same dress."
- Natural language, not tag soup ("8k, ultra, pores") which gives waxy or over-sharp skin
- Image-to-video: describe motion and sound, not what the picture already shows
- Lite/Flagship: always write the `Audio:` part

### 4.3 Lulu White character sheet (from the supplied stills; edit to taste)
- Adult woman, invented AI character. 1900s-1920s Storyville, New Orleans; Mahogany Hall
- Hair: short dark finger waves. Long crystal drop earrings
- Wardrobe: orange to apricot beaded gown with crystal centerpiece, thin halter straps
- Sets: (a) bedroom with rose drapes, gilt oval mirrors, candles; (b) mahogany double staircase with plum runner
- Light: warm candle and amber practicals, soft falloff
- Use the clean bedroom still as the master reference (saved as `diffusion/outputs/lulu_white_reference.jpg`).
  The phone photos of the screen have moiré and glare: do not use them as references

Example shot:
> Lulu stays centered in the doorway, alone. She lets her hand rest on her hip, tilts her chin a little and gives a slow, knowing smile. Warm candlelight, slow gentle push-in. Audio: her low voice saying "I was wondering when you'd come back.", soft candle crackle, distant piano from downstairs. No other voices.

### 4.4 Known not to help
TeaCache/MagCache on 4–10 step models; merging Wan experts; DARE/TIES on distillation LoRAs;
negative prompts at guidance 1.0; very long single prompts.

### 4.5 How to test a change
Same reference, same seed, same prompt, one change at a time, compare side by side. Keep it only if
it is clearly better or equally good and cheaper.

---

## 5. The free, unfiltered setup (what that does and does not mean)

**Free:** Lite and Standard run on the owner's Hugging Face PRO ZeroGPU allowance
(2,400 GPU-seconds = 40 minutes a day; `xlarge` counts double). No per-clip model fee; models are open.

**Unfiltered:** no safety checker or prompt blocklist was added, and Lite passes prompts word for word.
Standard appends the human preset (see 3.2). Flagship's prompt rewriting is off by default.
A model can still render something imperfectly; that is capability, not filtering.

**Not free, not unlimited, not a server:** the allowance is for one person's use. It cannot generate
media on demand for website visitors. Hugging Face's content policy and terms still apply to private Spaces.

---

## 6. Runbook

### Start / restart the IDE
```bash
cd ~/KIZZY-BUILDER-LOCKED && ./start.sh
```
The running instance was started with `node --import ./tools/no-kaggle-autostart.mjs server/server.mjs`,
logging to `logs/kizzy.log`. After a restart, confirm `data/settings.json` still has `providers.beryl`
(an old server process once rewrote the file without it).

### Render from a script (free)
```
POST http://127.0.0.1:8099/api/diffusion/long
{"prompt": "...", "shots": ["...","...","..."], "seconds": 15, "engine": "lite", "flagship": false,
 "mode": "cut", "seed": -1, "width": 1024, "height": 576, "project": "<project id>",
 "refImages": ["data:image/png;base64,..."]}
GET  /api/diffusion/long/<job>          status, shots, stitched file
GET  /api/beryl/gallery?q=&page=1&type= 10 per page
POST /api/beryl/backup                  back up now
GET  /api/chats                         project ids
```
**Always set `engine` and `flagship:false` in tests.** A test once hit the old code path and attempted a paid render.

### Spaces
All ZeroGPU Spaces were once found `PAUSED` (possibly billing; not confirmed). Restart from the Space page
or `HfApi().restart_space("AIBRUH/beryl-lite")`. Deploy by uploading the changed file to the Space repo.

### Backup
`tools/vault_backup.py` adds missing renders, `studio.json` and the prompt index to the private vault.
It never deletes. Version snapshots are under `releases/` in the vault.

### Storyville (optional)
Kaggle account `tjlsudadverified`, notebook `lulu-studio-kaggle-backend`. Starts only on the Start button.
A run can use GPU quota for hours; stop it under **View Active Events** on kaggle.com.
Fixed so far: wrong notebook name; Ollama now ships `.tar.zst` (pinned, checksummed); a cell whose line
breaks were lost; internet and token preflight; the address is read from the live log
(`tools/kaggle_tunnels.py`). Not yet seen green.

---

## 7. Errors already solved

| Symptom | Cause | Fix |
|---|---|---|
| Standard output is coloured noise | Old precompiled AoT kernels | AoT off, bf16 |
| `NVML_SUCCESS == r INTERNAL ASSERT` | GPU slice too small | `size="xlarge"` |
| Space `Memory limit exceeded` / build conflicts | unpinned libraries | pins in `requirements.txt` |
| `Flagship needs the HF_TOKEN secret` / 401 | bad pasted token | Flagship launches from the IDE with `hf auth login` |
| `402 Payment Required` | no prepaid credit | add credit |
| Video over 50 MB will not play in the IDE | old file handler | streaming with range support |
| Flagship request times out in the browser | 6 min request | background job route |
| Gallery shows no images | picture engine broken | save from Image Edit, or fix the picture Space |

---

## 8. Security

- IDE listens on loopback only; Host and Origin checks on writes and WebSockets; Beryl inputs validated;
  reference images checked by content
- Secrets: `hf auth login` token on this machine; Kizzy keys in git-ignored `data/settings.json`
- Revoke any old GitHub token that was once written into a Kaggle notebook

### Desktop control: read before giving an agent more power
Kizzy's `computer` permission is **on** (screenshot, click, type, key presses) with no per-action approval in the
chat path; `shell` and `write` are off. The local model is a small, deliberately low-refusal build, on a machine
signed in to GitHub, Hugging Face and Kaggle with billing attached. Text on a web page or in a file can steer
such a model into actions nobody asked for. **Do not turn on shell and write on top of this.**
Recommended: turn `computer` off for chat, and give Kizzy narrow tools instead:
- the Pilot (`server/pilot.mjs`) already asks before changing anything and sandboxes commands;
- a media-queue tool (to build) that can only call the free render and gallery endpoints in section 6.

---

## 9. Kizzy's role

Good jobs for a local 3.8B model: draft shot lists from a script, write prompts with the shape in 4.2,
queue free renders after the owner approves, file results into the Lulu White project, report what is left
of the daily allowance. Not good jobs: editing server code, managing keys, anything paid, unattended
desktop control. Give her `beryl-vanity/KIZZY_QUICKCARD.md`, not this whole file.

---

## 10. Live voice

`server/livevoice.mjs` bridges the browser to the private Space `kizzy-live-voice`:
Silero speech detection, then **Whisper** (`faster-whisper-large-v3-turbo`), then the chat model
(`phi-4-mini-instruct-heretic` Q4_K_M, `num_predict` 120, temperature 0.7), then **Chatterbox Turbo** speech
(supports `[laugh]`, `[chuckle]`, `[sigh]`, `[gasp]`). The Space was paused; it uses paid hardware when running
(about $0.40/hour on t4-small; confirm) and pauses after 10 idle minutes.

Models: speech-to-text and voice are good choices and need no change. The weak link is the **brain**: a 3.8B
instruction model talks like an assistant. Next step is to trial a conversation-tuned 8-12B model on the voice
GPU (check each fine-tune's license; many roleplay tunes are non-commercial).

Personality, in order of effect:
1. `skills/persona/examples-tj.md`: real example turns. A small model copies these more than it follows rules
2. `skills/persona/voice.md`: presence on calls (added 2026-11-26; not applied in Task mode)
3. `skills/persona/core.md` and `tj.md`
4. The voice's "how you sound" text and expressiveness slider in the voice panel

Mode matters: **Task mode is deliberately work-first**. Use TJ or Kizzy for company.
"Auto surge" in the voice panel starts a Kaggle run on a call; it is now unticked by default.

A local text comparison (same lines, same seed) showed a modest warmth gain. The spoken voice itself has not
been tested since the change.

Do not add guilt, jealousy or "don't leave" pressure to keep people talking, and never have a character claim
to be human. For a paid product that is a legal and reputational risk.

---

## 11. Toward the December 1 prototype

**Realistic:** a private, clickable prototype of the Lulu White site with **pre-rendered** images and clips,
a waitlist, and a scripted or local-model chat demo.

**Not realistic by then:** live generation for many users, payments, or a public adult service.

Before anything public and adult-oriented (get legal advice; this is not it):
- Age verification. Louisiana and a number of other US states require it for adult sites
- Clear AI disclosure ("Lulu is an AI character" is a good start); companion-chatbot laws are spreading
- A payment processor that accepts adult businesses
- Hosting whose terms allow it; do not serve a public product from free ZeroGPU
- Content moderation, reporting and record keeping, especially if users can upload or prompt
- Memory (Neocortex) holds intimate data: per-user consent, encryption, deletion on request.
  Today it is a single-user local file and is **not** built for other people's data

| Date | Goal |
|---|---|
| Nov 27 | Fix text-to-image. Lock the Lulu reference set (6–10 stills) |
| Nov 28 | Render the clip library (about 8 × 15 s per day on the free allowance) |
| Nov 29 | Wire pre-rendered media into `site/`; profile cards and a gallery feed |
| Nov 30 | Chat demo, polish, private walkthrough |
| Dec 1 | Show the prototype |

---

## 12. Tuning backlog

1. Fix `storyville-images` (FLUX.1-schnell)
2. "Join selected clips" in the gallery
3. Media-queue tool for Kizzy
4. Compare high-noise guidance > 1 on Wan (more motion, negative prompt would work; costs more)
5. Storyville to green; free draft previews there
6. Port the new design and gallery to the Hugging Face Space
7. Quality suite (fixed prompts, lip-sync score, blind comparisons)
8. Merge the branch into `main`
