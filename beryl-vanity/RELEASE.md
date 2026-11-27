# Beryl Vanity v1.0.0: release and certification record

**Certified:** 2026-11-26 (US) / 2026-11-27 (UTC)
**Git tag:** `beryl-vanity-v1.0.0` (repo `tyronne-os/KIZZY-BUILDER-LOCKED`, private)
**HF Space:** `AIBRUH/beryl-vanity` @ `f3193bd62f7e3a7ae66a1750f0e30ef3cc311ac1`, tag `v1.0.0`
**Vault:** `datasets/AIBRUH/beryl-vanity-vault`, tag `v1.0.0`, snapshot `releases/beryl-vanity-v1.0.0.tar.gz` (+ `.sha256`)

## What v1.0.0 is
| Part | Where | Notes |
|---|---|---|
| 💎 Flagship | HF Job `h200`, launched by Kizzy (`beryl-vanity/flagship_local.py`) with the one local `hf` login | Kandinsky 6.0 Pro distilled `80d5e6c7…` + VSR 2.0 `97dec7eb…` → 1920×1080, 24 fps, 44.1 kHz audio |
| ● Standard | Space `AIBRUH/beryl-vanity`, ZeroGPU `xlarge` | Wan 2.2 I2V 14B (`596658fd…`, bf16 `1f424b0c…`) + LightX2V LoRA (`8260d429…`), 4–8 steps |
| Films > 5 s | Kizzy `/api/diffusion/long` | Chain (sequential, last frame → next) or Cut (parallel from one reference); local ffmpeg stitch with audio |
| Kizzy IDE | `server/server.mjs`, `server/hfvideo.mjs`, `web/app.js`, `web/index.html` | 💎 FLAGSHIP toggle, Chain/Cut picker, 5 s–5 min length with shot count and cost, ngrok Tunnel key row |

## Certification tests (all passed)
| Test | Result |
|---|---|
| Flagship single shot, pinned job libraries | 1920×1080, 5.04 s, audio, 5.8 min, uploaded to vault (`20261126-185234-12c603`) |
| Flagship from a reference (talking, same identity) | passed (`20261126-182418-f0f0fd`) |
| Standard through the hardened Space | 832×480, 4.06 s, 45 s end to end |
| Long-form Standard, Chain, 2 shots | 10.1 s stitched (`beryl_film_mwy90538qr.mp4`) |
| Long-form Flagship, Cut, 2 parallel shots | 10.1 s 1080p with continuous audio (`beryl_film_mwy9055mf1.mp4`) |
| IDE: DNS-rebinding request (Host evil.com) | 403 blocked |
| IDE: cross-origin paid render | 403 blocked |
| IDE: cross-site key swap | 403 blocked |
| IDE: script bytes posing as an image | rejected (PNG/JPEG/WebP only) |
| IDE: WebSocket from a foreign origin | refused |
| Space `/stitch` with `/etc/passwd` or a `../` path | refused |
| Secret scan of every committed change | clean (no keys or tokens) |

## Security layer
- **IDE server:** loopback-only Host allow-list (DNS rebinding), `sec-fetch-site` + Origin checks on every write, Origin + Host checks on every WebSocket, Beryl prompt cleaning (control characters, length cap), reference images verified by their magic bytes and capped at 12 MB.
- **Space:** every UI/API input validated (ratio enum, clamped seconds/steps/seed/grain, cleaned prompts), `/stitch` restricted to `.mp4` files in Gradio's temp area with ffmpeg limited to the `file` protocol, Pillow decompression-bomb limit, safetensors-only weight loading, precompiled AoT binaries off by default.
- **Flagship job and launcher:** argument allow-lists (id, vault, image path, ratio, flavor), cleaned prompt, no shell anywhere (prompts travel in an env var / stdin JSON).
- **Supply chain:** every model pinned by commit SHA; Space and job libraries pinned to the exact versions tested; the Gradio wheel is locked by SHA-256.
- **Secrets:** none in code or the repo. Flagship uses the local `hf auth login`; Kizzy keys live in the git-ignored `data/settings.json` (mode 600).

## Pinned libraries
- **Space (Python 3.10):** gradio 6.1.0 (sha256 `6589131971ea…`), diffusers 0.41.0, transformers 5.20.2, accelerate 1.15.0, safetensors 0.8.0, sentencepiece 0.2.3, peft 0.21.3, ftfy 6.3.1, imageio-ffmpeg 0.8.1, opencv-python 5.1.0.95, huggingface_hub 1.33.0, torch 2.11.0, torchao 0.17.0
- **Flagship job (Python 3.12):** diffusers 0.43.0, transformers 5.24.1, accelerate 1.16.0, safetensors 0.8.0, huggingface_hub 2.5.0, torch 2.15.0, torchvision 0.29.2, av 19.0.2, imageio-ffmpeg 0.8.1, sentencepiece 0.2.3, pillow 13.0.0

## Restoring this exact version
```bash
git fetch origin --tags && git checkout beryl-vanity-v1.0.0
```
The Space can be reset to its tagged revision from the HF repo history (`v1.0.0`). The vault snapshot holds the same tree as the git tag; check it with `sha256sum -c beryl-vanity-v1.0.0.tar.gz.sha256`.

## Next: v1.1 (planned)
Storyville (Kaggle 2×T4) wired in as extra Flagship-path power with automatic fallback to the H200. See `docs/KAGGLE_MASTER_PLAN.md`.
