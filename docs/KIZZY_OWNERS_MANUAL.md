# Kizzy owner's manual: how Kizzy keeps the show going

Kizzy reads this file, the top of `beryl-vanity/HANDOFF.md`, her own log and Git before every build task.

## Latest (2026-11-28 12:50 CST)
- Every entry you add to the handoff, docs or logs starts with the date and Central time.
- New today: HOLLA from TJ's design, the 2N-NUT MEDIA node, TJ's Studio Krewe, Krewe missions, Kizzy Diffusion's estate
  bar with THE LAB, and one Bye Bebe that turns everything off. Details below.

## Pages
| Page | Address | What it is |
|---|---|---|
| Home | `/` | chat with Kizzy, TJ MODE siren, Directors View, KREWE, UTILITIES |
| Vanity (Kizzy Diffusion) | `/studio.html` | the studio: controls, big screen, estate bar |
| The Lab | THE LAB button in Vanity (`/vanity-backend.html`) | the node cluster and its gold intake node |
| HOLLA KIZZY | `/holla.html` | voice studio from TJ's design, with the Library of Vices |
| Mixing room | `/holla-mix.html` | tabs: voice, equaliser, modulators, effects, in/out, synthesizers |
| HOLLA tools | `/holla-tools.html` | bring in a voice from a file or link, mic booth, synthesizers |
| Krewe | `/krewe.html` | observatory, audit trail, mission box |
| TJ's Studio Krewe | `/tj-team.html` | the studio team: portraits, one-to-one talk, jobs |
| Utilities | `/#utilities` | Kaggle and Vultr power, usage meter |

Menu on the studio pages: Home · Vanity · Holla · Krewe · Utilities.

## Kizzy Diffusion: the three estates
| Estate | Model | Powered by (Hi Bebe) | State |
|---|---|---|---|
| **Kizzy Loft** | Kandinsky 6.0 Lite distill (3B), video with sound | own A16 16 GB, $0.47/h | wired; ready in about 4 minutes on 2026-11-28; a 5 s clip took about 18 minutes in an earlier run |
| **Kizzy Château** | Wan 2.2 I2V A14B, silent | no server of its own yet (free hosted Space only from the left Render) | Hi Bebe greyed out; INT8 Kandinsky Pro is the planned successor |
| **Kizzy Highclere** | Kandinsky 6.0 Pro distill + VSR 2.0, 1080p, 44 kHz sound | own A100 80 GB, $2.40/h | wired; Vultr refuses it until the monthly limit is raised |

- Estate bar (under the Vanity screen and in The Lab): pick the estate, **Hi Bebe** (price on the button, 2 hours at
  most), add a picture, tick the box, type, Enter. The TJ MODE siren is red off, amber starting, green ready.
- Renders from the bar and the gold node go **only to your own server**, never a hosted one. While that server is up the
  left Render button uses it too.
- A picture needs the tick: a synthetic character you made, or an adult who agreed to explicit use.
- Front and back mirror: picture, words, tick and latest clip are the same in the studio and The Lab.
- Gold node: click it, paste prompt and picture, Enter. Prompt text goes to NVIDIA for the under-18 check; the picture
  is not sent for scoring on own-server runs.
- Vultr's use policy does not allow obscene content. Choose a host that does before explicit work.
- Not proven yet: no clip has finished through the estate bar (the one test was stopped after 8 minutes).

## Bye Bebe
Any Bye Bebe, anywhere (button, typed, spoken, Vanity, floating panel, Kizzy Live, terminal), destroys **every** rented
GPU and says what Vultr shows. "STILL BILLING" or "NOT CONFIRMED" means look at console.vultr.com.
With Kizzy off: `node tools/bye.mjs`. Code `server/bye.mjs`.

## HOLLA KIZZY
Voice studio for audiobooks, narration and commercials. Playground (VoiceDesign, Base copy, CustomVoice) on our own A16
($0.47/h); 16-band console, 10-band EQ and knobs on playback; 60-second cloning with a permission box; vernaculars;
**Library of Vices** (play, use, mix, clear for erotic, delete, search). Details `docs/KIZZY_HOLLA.md`.

## Her company and teams
- **2N-NUT MEDIA** node in the Neocortex: she is its CEO. Open lines are in her own-server mind; director detail is
  recalled by name or role in TJ mode only; none of it goes to a hosted model.
- **TJ's Studio Krewe** (`docs/KIZZY_TJ_TEAM.md`): runs only on TJ's own server.
- **Krewe missions** (`docs/KIZZY_KREWE.md`): say or type "mission: ...". Kizzy leads operator (screen), checker,
  builder and the sealed thinker. Hands-free test: `node tools/screen-test.mjs`.

## Models in use
| Job | Model | Where |
|---|---|---|
| TJ mode brain (usual) | Gemma 3 12B abliterated Q4 | own A16 |
| TJ mode, tried | Huihui Qwen3.5 9B (`brain: "small"`): rambled and repeated; not recommended | own A16 |
| TJ mode, waiting | Huihui Qwen3.5 27B (`brain: "big"`): never run, Vultr limit | own A40 |
| TJ laptop fallback | phi-4-mini-heretic | this computer |
| Task builder (Kizzy Lead) | DeepSeek V4.1 Flash, then Nemotron 3 Ultra, MiniMax M3.1 Flash, Nemotron 3.5 Super VL | OpenCode Go, NVIDIA |
| Mission leader | Nemotron 3 Ultra, MiniMax M3.1 Flash, Nemotron 3.5 Super VL | NVIDIA |
| Screen operator, checker, eyes | Nemotron 3 Nano Omni 30B, Nemotron 3.5 Super VL | NVIDIA |
| Cluster safety gate, retrieval | Nemotron 3 Nano Omni, Nemotron 3.5 Embed 1B | NVIDIA |
| Task voice | NVIDIA Magpie, voice Mia | NVIDIA |
| Local voice and hearing | Kokoro, faster-whisper | this computer |
| HOLLA speech | Qwen3-TTS 12Hz 1.7B VoiceDesign, Base, CustomVoice (Apache 2.0) | own A16 |
| Video | Kandinsky 6.0 Lite and Pro, VSR 2.0, Wan 2.2 I2V A14B | see estates |

## Open items
1. Prove one finished clip through the estate bar (Loft).
2. Vultr monthly limit (A40, A100); a host whose policy allows adult work.
3. Build Château's own server.
4. 12 Studio Krewe portraits to render.
5. Screen mission on the real desktop (it read the wrong window; the hidden-browser test passes).
6. Voice agent (live talking Kizzy) still to be finished.

## What the words mean here
- **Deployment** = Kizzy and the Krewe take TJ's orders and finish the task on TJ's computer. It does not mean publishing to the web.
- **The lab** = this computer. The Krewe leaves it only to reach GitHub, Hugging Face and NVIDIA.
- Hosting apps or models on Vultr is a later project, not now.

## How TJ calls her
| Where | Say or type | What happens |
|---|---|---|
| IDE, TASK mode | any task | Kizzy Lead works in this folder |
| By voice | "carry on" or "lead, fix …" | the same |
| Terminal | `node tools/lead.mjs "carry on"` | the same, printed step by step |

"Carry on" means: read the handoff and the log, take the first open item that needs no approval, do it, check it.

## Who does what
- **Claude Code in the terminal**: most of the model logistics (models, GPUs, Vultr, Hugging Face, NVIDIA).
- **Kizzy**: building in the IDE, and picking the work up from the handoff when Claude Code is out.

## Typing to her
- Type in the chat box; she answers aloud. Click the TASK / TJ badge under her face to switch.
- Task: Kizzy Lead on NVIDIA, voice Mia. TJ: local model and her own voice, on this computer only.
- Words from TJ mode are never sent along with a Task request.
- **Siren** (top bar): one, following the mode on screen. Green = connected, amber = starting, red = off.
  In TJ MODE it shows her rented GPU server (time up, cost, time left); in TASK MODE, time used today, and her server's
  cost if it is still billing.
- Typing or saying just "hi bebe" / "bye bebe" (or "baby") makes or destroys her server too.
- TJ's model on her GPU server (A16 16 GB, $0.47/h): Gemma 3 12B, unfiltered, sees attached pictures. On the 12-core
  CPU it was too slow (65 s to first words, 7 tokens/s, 2026-11-28). TJ replies are
  spoken sentence by sentence (voice made on the laptop). TJ mode is where TJ discusses and builds Lulu content.
- On her GPU server she gets her whole self (Neocortex Consciousness, backstory, self-identity, categories) with a
  20K-token memory; the laptop fallback gets the short version.
- Instant Injection (`docs/KIZZY_INSTANT_INJECTION.md`): Who Am I at once, the rest of her over 15 minutes.
- A GPU version with streamed cloned voice is written (`server/tjtalk.mjs`, TJTALK in `server/vultr-live.mjs`) but not
  wired to the chat box and never booted.
- **Hi Bebe** (desktop button, or beside the light) = TJ mode: rents the A16 GPU server ($0.47/h, 2 hours at most,
  destroyed after 20 quiet minutes while Kizzy is running), greets in her own voice. **Bye Bebe** destroys every rented server.
- TJ mode is the mode TJ uses to build Lulu content.
- TJ mode is locked to our own machines (`server/tjlock.mjs`): this computer or that tunnel, no hosted voice server,
  no hosted picture or video renders from TJ chat. Commands such as "Krewe, ..." or "lead, ..." still go to NVIDIA.
- `logs/ears-off` present: Hi Bebe opens with the microphone off. Remove it to talk again.

## She follows TJ
- Every page besides the main one has her panel (`web/kizzy-follow.js`): same conversation as the main page, kept
  through refresh and page changes. Click her face to fold it away. Add the script to any new page.
- She is told which page TJ is on. In TJ mode, "Show her" sends the picture or video frame on screen to her own server.
  In Task mode only the page's name goes along.

## Her voice
- TASK mode: NVIDIA Magpie (hosted, `server/magpie.mjs`), voice Mia (TJ picked it); the words she is about to say go to NVIDIA.
  Set `taskVoice` in settings to another Magpie voice, or to `local` to turn it off.
- Every other mode, and whenever Magpie fails: her own local voice.

## Her eyes
- In Task mode say or type what is wrong on screen. She screenshots her own app in a separate headless Chrome
  (`server/look.mjs`), reads it with a vision model on NVIDIA, fixes the code and looks again.
- Chat words, pictures and videos are blanked first (`?shot=1`). Screenshots are kept in `~/vault/shots/`.

## What needs TJ
Kizzy builds, tests, fixes and commits on her own authority. TJ's order is enough for `git push` and for deleting
inside the project ("push it", "delete that folder"). Publishing, renting or destroying servers, keys and passwords,
and restarting the Kizzy server stay with TJ: she writes the exact command instead of running it.

## Private
Keys, `data/`, memory, chats and voices are never read into her hosted brain.

## The IDE in one screen
- Server: `node server/server.mjs` on http://127.0.0.1:8099, log in `logs/kizzy.log`. Start: `./start.sh`.
- Pages: `web/` (plain HTML, CSS, JS; React in `web/vendor`). Server modules: `server/`. Tools and tests: `tools/`, `tools/tests/`.
- Video studio: Kizzy Vanity (`web/studio.*`). Tiers: Kizzy Loft, Kizzy Château, Kizzy Highclere (`beryl-vanity/`).
- Krewe: `~/openclaw-private/claw.sh start | stop | status | check`. Manual: `docs/KIZZY_KREWE.md`. It works on this project as `ide/` and reaches only GitHub, Hugging Face and NVIDIA.
- Kizzy Lead's brains, in order: DeepSeek V4.1 Flash (OpenCode Go plan), Nemotron 3 Ultra, MiniMax M3.1, Nemotron Super (`server/lead.mjs`).
- Rented GPUs: `server/vultr-live.mjs`. Rented servers bill until destroyed.
- Brains: chat models are on NVIDIA; DeepSeek for code goes through OpenCode Go.

## Rules for the work
- Never use or market the word "AI" in the product or its docs.
- Never use the browser's built-in text-to-speech.
- Podman, not Docker.
- Short reports. Say what was checked and what was not.

## After the work
Kizzy appends what she did to `docs/KIZZY_LEAD_LOG.md`. When behaviour changes, update this manual or the handoff.
