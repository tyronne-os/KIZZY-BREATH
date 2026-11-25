# Kizzy Video Plan — Learning From Runway Characters

Reference: Runway Dev API + Runway Characters engineering (2026). API key stored
in gitignored `data/settings.json` under `providers.runway` (reference only;
never routed by default). Base URL `https://api.dev.runwayml.com`, version
header `X-Runway-Version: 2024-11-06`.

## Part 1 — How Runway Achieves Realism (expert notes)

Runway Characters turns ONE reference image into a 24fps conversational video
character. The engineering that creates "life":

1. **Single-image conditioning** — style, face, body extracted from one photo;
   no fine-tuning. Subject should be centered, forward-facing, shoulders-up,
   well-lit, simple background, horizontal aspect (their documented best practice
   — matches our KIZZY.jpeg / close-up task images).
2. **Autoregressive frame-by-frame generation** — not iterative denoising of a
   whole clip. Frames streamed as produced; 4 pixel frames per latent step.
3. **Overlapped pipeline** — diffusion transformer + VAE decoder run concurrently
   on separate devices: effective cost ≈ max(diffusion, decode), not sum.
   151ms diffusion / 4 frames = 37ms model-time per frame, under the 41.6ms
   (24fps) budget.
4. **KV-cache management** — ring cache, RoPE + FP8 applied once per write,
   delta rotation on position resets; 5,788-slot cache with only 757 new tokens.
5. **CUDA graphs + fused Triton kernels** — cut kernel-launch overhead, fuse
   tensor-parallel all-reduce into FP8 GEMM.
6. **Voice agent in the loop** — 1.42s voice turn + 0.49s video pipeline ≈
   2.1s median end-of-speech-to-first-frame. Voice quality drives perceived
   liveness more than video speed.
7. **Natural motion primitives** — eye movements, lip-sync, facial expression,
   head motion, listening vs speaking states. "Feels alive" = these micro-behaviors.
8. **Product ecosystem** — vision (camera/screen share), custom voice (clone from
   sample), tool calling, knowledge base. Relational, not performative.

Key insight for us: realism ≈ (voice quality × latency × micro-expression) with
single-image identity lock — NOT brute-force model size.

## Part 2 — Runway's GUI Layout (to reproduce in Kizzy)

Their video/image builder is deliberately minimal — 3 steps, no clutter:

1. **Drop an image** (or reference images) — one primary visual anchor.
2. **Pick or clone a voice** — preset voices + instant clone from a sample.
3. **Type instructions / prompt** → Generate → preview → download.

Left nav has a "Live" icon for Characters; creation flow is a focused single
panel: image thumbnail, voice chip, prompt box, ratio + duration controls,
Generate button, then a result player. Our Kizzy already has this shape in
"Show Me" — we upgrade it to a proper Runway-style studio panel.

## Part 3 — Kizzy Video Roadmap (phased, realistic about our hardware)

We do NOT have 4×H100 locally. Storyville = 2×T4 on Kaggle. So we use:

### Phase A — Now (local + Storyville, no new infra)
- [x] Native Ollama chat path (fast, no timeout)
- [x] ComfyUI image generation (tested ~6–21s)
- [ ] ComfyUI video workflows: SVD img2vid, AnimatedDiff, LTXV already present
      (243 video nodes confirmed). Wire `POST /api/diffusion/video` using
      `SVD_img2vid_Conditioning` + `SaveAnimatedWEBP` from uploaded face images.
- [ ] Prompt bank: ZANE ENGINE writes 15s cinematic prompts tied to E7 themes.

### Phase B — Runway API as quality reference / premium tier (key stored)
- [ ] `POST /v1/image_to_video` with `seedance2_5_flash` for cheap 480/720p drafts
      (draft:true), then enhance to 1080p with `draftTaskId` (Runway's own
      cost-saving pattern from their docs).
- [ ] `POST /v1/avatars` — upload Kizzy reference image (data URI) + voice clone
      from HOW I SOUND + personality from WHO AM I + knowledge from E7
      (documentIds up to 50). This is the exact Runway recipe for a live character.
- [ ] `POST /v1/avatar_videos` with `gwm1_avatars` from a text script for
      talking-head clips.
- [ ] Poll `GET /v1/tasks/:id` → download output → save to gallery/USB.
- NOTE: Runway content moderation applies; adult content may be blocked there.
      Keep uncensored generation on Storyville/ComfyUI; use Runway as the
      QUALITY BENCHMARK and for SFW studio/brand clips.

### Phase C — Live avatar (learn + approximate, not replicate 57B exactly)
- [ ] Approximate the loop with what we have: Kokoro/ZONOS voice (streaming) →
      lip-sync via ComfyUI/LivePortrait-style node on the Kaggle T4 → WebRTC to UI.
- [ ] Micro-expression layer in the prompt/behavior: eye movement, blink, smile,
      listening vs speaking state — the things Runway identified as "alive".
- [ ] Add latency HUD (voice ms / video ms / total) like Runway's pipeline telemetry.

## Part 4 — GUI Spec for Kizzy Videos (Runway-style)

```
┌─ KIZZY VIDEO STUDIO ───────────────────────────────────────┐
│ [1] SOURCE IMAGE   [thumbnail] [Upload / Pick from gallery]│
│ [2] VOICE          [wave chip] [Clone from HOW I SOUND]    │
│ [3] PROMPT         [ text area — ZANE ENGINE suggestions ] │
│     MODE: ○ Image  ○ 15s Clip  ○ Live Avatar               │
│     MODEL: (o) Storyville/LTXV  ( ) Runway Seedance Flash  │
│     RATIO: 16:9  DURATION: 15s   [⚡ GENERATE]             │
│ ─────────────────────────────────────────────────────────── │
│ RESULT: [player]  [Save to gallery] [USB] [Regenerate]     │
└────────────────────────────────────────────────────────────┘
```

Key UX rules copied from Runway: minimal steps, one image anchor, voice chosen
before generation, draft preview before expensive render, download always
available, and a "Live" entry point separate from the builder.

## Part 5 — Latest models available through Runway API (reference routing)
- Video: seedance2_5 / seedance2_5_flash, gen4.5, kling_4, hailuo3, wan3, veo3.1
- Image: gen4_image, gpt_image_2_6, nano_banana_2.1, minimax_h3_image
- Real-time: gwm1_avatars (Characters)
- Audio: eleven_v4, seed_audio, eleven_v4_turbo
- Upscale: magnific_precision_upscaler_v2, magnific_video_upscaler_creative

## Success metrics
- Draft clip turnaround < 2 min on Storyville
- Runway quality benchmark documented with side-by-side clips
- Live avatar loop < 3s perceived latency (voice-to-frame)
- Every generated clip lands in gallery with save/delete + USB export
