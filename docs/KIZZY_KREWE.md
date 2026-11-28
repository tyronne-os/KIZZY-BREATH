# Kizzy Krewe: instruction manual (tested 2026-11-28)

Kizzy Krewe is our private OpenClaw: a builder crew sealed in a rootless Podman container, controlled by Kizzy.

## How to use the Krewe
| Say to Kizzy | What happens |
|---|---|
| "start the krewe" | The container starts (about half a minute; uses about 1.3 GB of memory) |
| "krewe, plan a …" | The Krewe answers with a plan, draft or research note |
| "stop the krewe" | Frees the memory |
| "team, …" then "go" | The manager can give the Krewe a step alongside builder, screen, studio, server, app and staff |
| "open krewe dashboard" | Status, deployments and the audit trail |

In a terminal: `~/openclaw-private/claw.sh key | start | stop | status | check`

## What the Krewe can and cannot do today (2026-11-28)
- Can: take Kizzy's orders, run commands, and read, change and test this project (`ide/` inside its box), including REA and CLI-Anything.
- Network: GitHub, Hugging Face and NVIDIA over HTTPS only, through the `kizzy-gate` container. Everything else has no road out.
- Cannot see: keys, `data/`, logs, memory, voices, private docs or Git history (covered inside the box), or the rest of the computer.
- Its changes to the project are real files on this computer: review them in Git before saving.
- Deployment means finishing TJ's task on this computer. Nothing is published.
- Earlier setups: `claw.sh.open-net` (no gate) and `openclaw.locked.json.chat-only` (no commands) are in `~/openclaw-private/`.

## Installed capabilities
| Capability | Package | Version | What it is for |
|---|---|---|---|
| OpenClaw | `openclaw` (npm, MIT) | 2026.11.10 | the crew itself |
| REA, Reverse Engineer Anything | `rea-agents` (npm, upstream `morluto/rea`, MIT) | 6.10.1 | study how an app or binary behaves in order to rebuild it. Use only on software you are authorised to analyse. Look-alike repositories exist: keep this exact package |
| CLI-Anything | `cli-anything-hub` (PyPI, `HKUDS/CLI-Anything`, Apache-2.0) | 0.4.1 | drive desktop software from the command line; `cli-hub list`, `cli-hub search <word>` |

## How to upgrade the Krewe
```bash
~/openclaw-private/upgrade.sh versions            # installed vs newest, looks only
~/openclaw-private/upgrade.sh set openclaw 2026.11.11   # exact version, rebuilt and tested
~/openclaw-private/upgrade.sh back                # undo the last upgrade
~/openclaw-private/claw.sh start                  # run the new image
```
A failed build or test changes nothing. Upgrade one tool at a time.

## Capabilities worth considering next (checked on GitHub, not installed)
| Project | Licence | Why |
|---|---|---|
| OpenHands/OpenHands | MIT | a full software-engineering agent |
| browser-use/browser-use | MIT | the crew drives a web browser |
| microsoft/playwright-mcp | Apache-2.0 | browser control and testing as a tool server |
| Aider-AI/aider | Apache-2.0 | pair-programming on a Git repository (less active lately) |

Adding one means a line in `~/openclaw-private/build/Containerfile` with a pinned version, then a rebuild.

## Test record, 2026-11-28
Later the same day: random sites and direct connections blocked; GitHub, Hugging Face and NVIDIA reached; project readable and writable; private folders empty inside the box; ran the project's tests on Kizzy's order.
Note: the first version of the covering copied `data/` into the box's temporary memory for a few minutes. Fixed (`notmpcopyup`); that box was destroyed.

### Earlier record
Passed: container starts; refuses calls without the token; answers and plans; runs commands inside its box (switched on 2026-11-28); `rea` and `cli-hub` run inside the container; system folders are read-only.
Fixed: `cli-hub` could not write its folder.
Not tested: a real "team … go" run with the Krewe.
