# Kizzy Voice Agent: spec

Written 2026-11-27. Status: waiting for approval. No code yet.

## Goal
TJ speaks; Kizzy writes into the composer, runs the work through agents, and says what really happened.

## What the research changes
| Plan said | Finding | Spec does |
|---|---|---|
| PersonaPlex emits `[ACT:]` tags | No tool calling (NVIDIA/personaplex issue #93) | Commands come from a separate transcript of TJ's speech |
| Brain works behind PersonaPlex, voice relays it | No supported way found to feed results in mid-session | Work mode uses a voice that can speak real results |
| T4 gives 170-230 ms | No T4 benchmark found; model card lists A100/H100 with BF16 | Measure before relying on it |
| Full kizzy-modes in the pinned prompt, under 450 frames | The skill file is 17 KB; both cannot hold | Short voice card for calls, full skill for text brains |
| Long memory in the call | About 2.5 minutes of rolling window | Neocortex holds memory outside the model |
| Existing gateway carries the audio | `kaggle/gateway.py` does not proxy WebSockets | Add WebSocket pass-through |
| Keep-alive loop on Kaggle | Burns the weekly quota; may breach Kaggle terms | On when talking, idle stop stays |

## Reference research TJ shared (2026-11-27, reference only)
Its Dessa and model-comparison claims are not verified here. Do not copy its daemon as written:
- It reads the user's commands from PersonaPlex's `0x02` stream, which is the agent's own words.
- It turns off TLS certificate checks and puts persona and memory in the connection URL.
- A short blocklist is its only guard on typed shell commands.
- It assumes 32 GB of local RAM and a PersonaPlex tunnel. This machine reports 7 GB, and today's tunnel carries
  text and image services only.

## Design: one Kizzy, two voice engines
- **Work mode (build first):** mic -> turn detection -> speech to text -> intent router -> action or agent -> streaming TTS.
- **Presence mode (build second):** PersonaPlex full duplex, for conversation only. It never claims to have done work.
- **Router intents:** dictate, send, edit draft, open or switch, run task, stop, answer.
- **Legion:** one dispatcher, roles for architect, builder, tester, security reviewer. Reuse Pilot's tool limits.
  Brains: NVIDIA hosted endpoints (free for prototyping, limits vary, check the account page) or the local/Kaggle model;
  a paid coding agent only when TJ says so. Work text only goes to hosted endpoints, never persona or Neocortex.
- **Approval by voice:** reading, drafting and typing run by themselves. Deleting, sending, pushing, spending and
  shell commands are read back and need "confirm". Audio from speakers or web pages never counts as confirmation.

## Interface
- Chat stays where it is.
- Right panel is folded into the left sidebar.
- Kizzy is a floating, draggable circle with the current 2D image: idle, listening, thinking, speaking, off.
- Click or hotkey mutes the mic. Live caption under her face.

## Phases and acceptance tests
| Phase | Scope | Done when | Cost |
|---|---|---|---|
| V1 | Floating agent, right panel merged, voice controls the composer | Dictate, edit and send a message with no keyboard | $0 |
| V2 | Router, task dispatch, spoken results, voice confirm, interrupt | "Build X" produces files and a true spoken report | $0 |
| V3 | Legion roles, security review pass | One request returns code, test result and review | $0 on free endpoints |
| V4 | PersonaPlex trial on one T4, measured | Real-time factor, first-sound time and VRAM written down; keep or drop | Kaggle hours |
| V5 | Talking 2D face | Lips follow audio | to be measured |
| V6 | Move to the 32 GB GPU | One setting switches the endpoint | electricity |

Latency targets (not measured): first sound under 1.2 s in work mode. Today's measured figure is 2.4-3.1 s.

## Reuse
`server/livevoice.mjs`, `server/pilot.mjs`, `server/neocortex.mjs`, the voice gallery, the `kizzy-live-voice` Space.

## Open questions
1. What computer will hold the 32 GB card? This HP shows 7 GB RAM and no NVIDIA GPU to the system.
2. Headphones: wired or Bluetooth? Many Bluetooth headsets drop audio quality when their mic is on.

## Voice sample (V4)
10-15 s, 24 kHz mono, quiet room, natural pacing, one small laugh. Your own voice or one you have permission to use.
Check first whether PersonaPlex takes the WAV directly or needs a prepared `.pt` file.
