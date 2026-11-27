# Utilities: dual power dashboard and the Kaggle upgrade (concept, 2026-11-27)

Concept to agree before building. Builds on TJ's "Dual-Kaggle" documents; it does not replace them.

## Facts checked today
- TJ's account: **19.83 of 30 GPU hours left**, refreshing 2026-11-28 00:00 UTC (6:00 PM Central on Nov 27).
  `kaggle quota` reports this live and costs nothing.
- The Lulu notebook's last run: `ERROR`.
- Its idle timeout is 600 minutes (10 hours): a forgotten session burns the week.
- Laptop: 8 GB soldered, about 6 GB visible to the system, no CUDA GPU.
- The IDE holds one Kaggle token today. Slots 2 and 3 are empty.

## The rule to settle first: one account per person
Kaggle allows **one account per person**, and a staff forum reply (as reported by search) says this covers all use,
not only competitions. Penalties include bans.
- Slot 2 is valid only if Ross is a real person using their own account, with their agreement.
- Kizzy cannot own an account. A second account TJ opens "for Kizzy" is a second account for TJ.
- Slot 3 (backup) is valid only if it belongs to a third real person.
- Sharing one's account or token may also breach the terms. Each owner should read them before handing over a token.
Breaking this risks every linked account. Plan on **one account** and treat extra hours as a bonus.

**One account still does both jobs:** Kaggle's two T4s can run voice and chat on GPU 0 and video on GPU 1.

## Dashboard: Utilities tab, full page, landscape

```
 UTILITIES                                     spend today $0.00 · refresh 10 s · STOP ALL
+------------------------------------------+------------------------------------------+
| KAGGLE (free)         [TJ] [ROSS] [BACK] | VULTR (paid)                             |
| GPU hours  ##########......  19.8 / 30   | Credit     ##################  $250      |
| refreshes in 6 h 10 m                    | at A16 530 h · at L40S 149 h             |
| Session    OFF | warming | READY | FAULT | Server     NONE (nothing billing)        |
| age 0:00 of 12:00 · idle 0:00            | age · $ so far · auto-destroy in         |
| GPU0 ......  GPU1 ......                 | GPU ......                               |
| POWERING:  voice -, chat -, video -      | POWERING:  -                             |
| lamps: token · notebook · tunnel · app   | lamps: the six preflight checks          |
| [Start] [Stop help]                      | [Preflight] [Start] [Destroy]            |
+------------------------------------------+------------------------------------------+
| WHAT IS POWERING WHAT                                                              |
| Chat   -> laptop dolphin3        Voice -> off          Video -> HF ZeroGPU (free)  |
| WASTE WATCH: idle session, hours about to expire, paid server doing a free job     |
+------------------------------------------------------------------------------------+
```

Rules for the dashboard:
- Every value is read from the provider or a health check. No timers pretending to be status.
- "Unknown" is shown as unknown, never as green.
- Anything that spends or starts asks first, with the price or hours.
- Alerts: idle over 20 min; paid server up while Kaggle can do the job; hours expiring unused.
- On a phone it stacks; the landscape pair is for the laptop.

## Six upgrades

| # | Upgrade | Reasoning | New risk or upkeep |
|---|---|---|---|
| 1 | **Quota and session ledger** | Real hours per slot from `kaggle quota`; log of what each session did | Kaggle may change the CLI output |
| 2 | **Idle self-stop** (20 min) inside the notebook | Biggest saving: today's 10 h guard wastes quota | A long silent job must report itself busy |
| 3 | **One health contract** `/health`: role, GPUs, VRAM, models, idle, session age | Feeds every lamp and "what powers what" | Keep notebook and IDE versions in step |
| 4 | **Stable, locked address**: a fixed ngrok domain per account owner, a key required on every call | Replaces the Gist; today's tunnels have no password | ngrok free-plan limits; key rotation |
| 5 | **Router with roles and fallback**: voice/chat, video, laptop, ZeroGPU | One place decides; a dead session falls back at once to a free lane | Cold start is minutes, so no instant failover |
| 6 | **Kizzy reports her power** (read only): "TJ, six hours expire tonight" | Ties compute to her presence without letting her start anything | Must never nag or start sessions |

Later: model weights in private Kaggle Datasets to shorten cold starts.

## Priority
1 → 2 → dashboard (read only) → 3 → 4 → 5 → 6.

## Changes to the pasted plan
- **Gradio raw, no ComfyUI:** agreed for the new notebook. The IDE currently expects Ollama and ComfyUI
  addresses, so it needs a Gradio adapter first.
- **Gist:** drop it. A "secret" Gist is readable by anyone with the link.
- **React frontend:** it must not hold tokens. It talks to the IDE (or a small server) that holds them.
- **Wan:** Wan 2.2 14B does not fit a T4 well; use Wan 2.2 5B on Kaggle and keep 14B on ZeroGPU
  (`beryl-vanity/docs/KAGGLE_MASTER_PLAN.md`).
- **60 hours a week:** true only with two real account owners.

## Built 2026-11-27: the locked tunnel
- One account, one quick tunnel, to `kaggle/gateway.py`; Ollama and ComfyUI listen on 127.0.0.1 only.
- A new 256-bit key each run, written into the private notebook copy; sent only to the current tunnel
  (`server/storyville-key.mjs`). Start from Kizzy: the notebook refuses to run without a key.
- `/health` feeds the Utilities dashboard; `/stop` gives a real Stop button; 20-minute idle self-stop.
- Not built: a fixed ngrok address (Kaggle secrets do not reach command-line pushes), the Gradio interface,
  automatic fallback routing.

## Standing risks
- Kaggle discourages notebooks used as always-on web services; tunnels can get sessions stopped or accounts flagged.
  It is a good free lane, not a dependable one.
- Keep explicit generation off Kaggle and Vultr; both put the account at risk.
