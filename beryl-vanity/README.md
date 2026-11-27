---
title: Beryl Vanity
emoji: 💎
colorFrom: green
colorTo: yellow
sdk: gradio
sdk_version: 6.1.0
app_file: app.py
pinned: true
short_description: Private studio. Kandinsky 6 Pro + Wan 2.2
tags:
  - not-for-all-audiences
---

# Beryl Vanity v1.0.0

Private diffusion studio that powers the Kizzy Builder IDE. Personal use only; keep this Space private.

| Mode | Engine | Where it runs | Cost |
|---|---|---|---|
| **💎 FLAGSHIP** | Kandinsky 6.0 Pro distilled (10 steps) + VSR 2.0 (2 steps) → 1920×1080, 24 fps, synced 44.1 kHz audio | Hugging Face Job on `h200`, launched by Kizzy Builder (`flagship_local.py`) with the computer's `hf auth login` | ≈ $0.50 per 5 s shot, billed per minute |
| **● Standard** | Wan 2.2 I2V 14B + LightX2V 4-step LoRA, bf16, full RTX PRO 6000 (`size="xlarge"`) | This Space, ZeroGPU | free PRO daily minutes (counts double for xlarge) |
| **Films > 5 s** | 5 s shots, *Chain* (each continues from the last frame) or *Cut* (parallel from one reference), stitched by Kizzy with ffmpeg | Either engine | per shot |

Every render lands in the private dataset `AIBRUH/beryl-vanity-vault` (`outputs/<id>.mp4|png|json`).
Prompts reach the models verbatim: no filters, and no prompt rewriting unless `BERYL_ENHANCE=1` or the "Prompt enhance" box is ticked.

## Files
- `app.py`: this Space (Standard engine, studio UI, `/generate` `/beryl` `/stitch` API).
- `flagship_job.py`: the H200 render job (Kandinsky 6 Pro + VSR 2.0 + finishing + vault upload).
- `flagship_local.py`: launches `flagship_job.py` from Kizzy Builder with one local HF login.
- `test_api.sh`: smoke test for the Space API.
- `docs/`: architecture review, build prompts, config tiers, Kaggle "Lite" engine plan.

## Space settings (all optional)
- `HF_TOKEN` (secret): only needed to launch Flagship *from this Space's UI* and to save Standard renders to the vault. Kizzy Builder doesn't need it.
- `BERYL_FLAGSHIP_FLAVOR`: `h200` (default) or `rtx-pro-6000`.
- `BERYL_ALLOW_PAID_API`: `1` lets text-only `/generate` calls start paid Flagship renders. Default `0`.
- `BERYL_AOTI`: `1` = FP8 + precompiled ZeroGPU kernels (faster, but they gave noise with current diffusers). Default `0`.
- `BERYL_ENHANCE`: `1` = Kandinsky rewrites prompts with Qwen before rendering. Default `0` (verbatim).

## API (used by Kizzy Builder)
- `/generate` (image, prompt, negative, ratio, seconds, steps, seed) → (video, last_frame, seed)
- `/beryl` (image, prompt, flagship, ratio "16:9|9:16|1:1", seconds, seed, negative, steps, audio, upscale, grain) → (video, last_frame, seed)
- `/stitch` (files) → video

Licenses: Kandinsky 6.0 (MIT), Wan 2.2 (Apache-2.0), LightX2V LoRA (Apache-2.0). Every model revision is pinned by commit SHA in `app.py` / `flagship_job.py`.
