# Beryl Vanity × Kaggle: Master Plan (third engine: **LITE**)

Goal: wire Kaggle's free 2× T4 GPUs (32 GB VRAM total) into Beryl Vanity through a fixed **ngrok** address,
so Kizzy Builder has a third, free engine. No change to Flagship or Standard.

---

## 0. What Kaggle can and can't do for Beryl (decide with eyes open)

| Fact about Kaggle "GPU T4 ×2" | What it means for Beryl |
|---|---|
| 2 separate 16 GB T4s (not one 32 GB card) | A model must fit on one card, or be split by hand (text encoder on GPU 1, video model on GPU 0) |
| Turing (sm75): fast fp16, **no fast bf16, no FP8, no FlashAttention-2** | Models trained in bf16 run in fp16 (overflow risk, which gets its own gate). No FP8/NVFP4 tricks |
| ~29 GB system RAM, 12 h max session, ~30 GPU h/week | Weights stay on the GPUs, the notebook stops itself when idle, and quota is tracked |
| Internet on + phone-verified account required | Already true for your Lulu notebook |

**Fits on Kaggle**
1. **Kandinsky 6 Lite (3B, distilled, MIT)**: **text → video with synced 44 kHz audio, free.** This fills Beryl's
   one real gap: Standard (Wan) needs a reference image and is silent, and Flagship costs money.
   Placement: Lite transformer + VAE + audio VAE + vocoder on **GPU 0** (~9 GB fp16). The Qwen2.5-VL text encoder
   goes on **GPU 1** (16.6 GB fp16 doesn't fit 16 GB, so int8 ≈ 8.5 GB).
2. **Post-production worker**: RIFE 16→24 fps for Wan shots, colour-matching between shots, loudness levelling,
   stitching. That's CPU+GPU work your free ZeroGPU minutes shouldn't pay for.
3. **Overflow Standard**: Wan 2.2 TI2V-5B (fp16, fits one T4) for when the ZeroGPU daily minutes run out.
   It's lower quality than the 14B, so it's labelled "Standard-Lite" in the UI.

**Doesn't fit (stays where it is)**
- Kandinsky 6 **Pro** (29B, bf16): ~58 GB, and T4s are far too slow for it. It stays on HF Jobs (Flagship).
- Kandinsky **VSR 2.0**: it needs flex-attention + compile, which isn't reliable on sm75. Treat it as an experiment (gate L5) only.
- Wan 2.2 **14B**: too big for one T4 without heavy quantization plus slow offload. It stays on ZeroGPU.

**Honest risks**
- **Kaggle's terms** discourage using notebooks as always-on web services, and tunnels can get sessions killed or an
  account flagged. Keep it personal, short-lived (auto-stop when idle) and within quota. You already run Lulu this way;
  this adds no new kind of risk, but it isn't zero.
- **fp16 numerics**: Kandinsky Lite was trained in bf16. In fp16 it may give black/NaN frames. Gate L3 tests it,
  and the fallback is fp32 for the normalization layers (slower).
- **Speed on T4 is unmeasured.** Target ≤ 6 min per 5 s Lite clip at 480p. Gate L4 measures it before the router trusts it.
- **ngrok free-plan bandwidth is limited.** So the tunnel carries **JSON only**: finished videos go straight from
  Kaggle into your private HF vault, and Kizzy downloads them from there.

---

## 1. Architecture

```
Kizzy Builder (local, your one `hf` login)
  └─ Beryl router  ── FLAGSHIP on ───────────────▶ HF Job (H200): Kandinsky 6 Pro + VSR 2.0      (paid)
                   ── off + reference image ─────▶ Space ZeroGPU: Wan 2.2 14B                  (free quota)
                   ── off + text only / draft ───▶ Kaggle LITE via ngrok: Kandinsky 6 Lite T2AV (free, 30 h/wk)
                   ── ZeroGPU quota exhausted ───▶ Kaggle LITE: Wan 2.2 5B overflow
                   ── film assembly ─────────────▶ Kaggle post-worker (RIFE, colour-match, stitch) → else local ffmpeg
Kaggle notebook "beryl-lite" (2× T4)
  ├─ FastAPI worker on :8000 → ngrok fixed domain  https://<your-name>.ngrok-free.app
  ├─ every request must carry header X-Beryl-Key (shared secret)
  └─ uploads results to datasets/AIBRUH/beryl-vanity-vault (outputs/<id>.mp4|png|json)
```

### Worker API (JSON over the tunnel)
| Route | In | Out |
|---|---|---|
| `GET /health` | – | `{ok, gpus:[{name, free_gb}], engines:["lite","wan5b","post"], idle_s, session_left_h}` |
| `POST /v1/render` | `{engine:"lite"\|"wan5b", prompt, image_b64?, ratio, seed, audio, seconds}` | `{job}` |
| `POST /v1/post` | `{op:"rife"\|"colormatch"\|"stitch", vault_paths:[...], ref?}` | `{job}` |
| `GET /v1/jobs/{job}` | – | `{status, progress, vault_path?, error?}` |

### Router rules (Kizzy `server.mjs`)
- The worker counts as online only if `/health` answered within 60 s. When it's offline, the router falls back to
  Standard (when there's an image) or tells you "Kaggle is off: Start it, or turn FLAGSHIP on". It never silently spends money.
- Kizzy gets a **"Start Kaggle"** button: `kaggle kernels push` starts the notebook in the background with T4×2 + internet.
  It polls `/health` until it's up (~4–6 min cold start) and shows quota used this week.
- The worker **auto-stops after 20 min idle** and ends its own session, so it doesn't burn your 30 h.

---

## 2. Your keys: where each one goes (never paste keys into chat)

| Key | Where | How |
|---|---|---|
| **Kaggle API token** (new) | Kizzy composer → model menu → **Kaggle Powered Models · key** | Saved in `data/settings.json` (private file); Kizzy passes it to the `kaggle` CLI as `KAGGLE_API_TOKEN` to start and stop the notebook |
| **ngrok authtoken** (new) | Kizzy composer → model menu → **ngrok Tunnel · key**, *and* Kaggle → notebook → Add-ons → **Secrets** → `NGROK_AUTH_TOKEN` | Kizzy keeps it as `providers.kaggle.ngrokToken`; the notebook reads its Kaggle Secret (same name Lulu uses) |
| **ngrok fixed domain** | ngrok dashboard → Domains → claim your free static domain | Not a secret. Enter it in the second box of **ngrok Tunnel · key** (saved as `providers.kaggle.ngrokDomain`) |
| **Beryl worker key** | Kizzy generates it and shows it once | Add it as Kaggle Secret `BERYL_WORKER_KEY`. It stops strangers who find the URL |
| **HF write token for the vault** | Kaggle Secret `HF_TOKEN` (already in your Lulu setup) | Lets Kaggle drop finished videos straight into your vault, keeping the tunnel light. *(Option: skip it and let Kizzy pull files over the tunnel instead. That's one login, but it uses ngrok bandwidth)* |

---

## 3. Build schedule: about 60 minutes, gated (same method as the Beryl build)

| Clock | Phase | Gate |
|---|---|---|
| T+00–08 | **L0 Keys + scaffold.** `kaggle.json` in place (`kaggle kernels list` works); ngrok domain claimed; Kaggle secrets added; repo files `beryl-vanity/kaggle/{beryl_lite.ipynb, worker.py, kernel-metadata.json}` | `kaggle` CLI authenticated; secrets attached |
| T+08–20 | **L1 Worker.** FastAPI app with routes from §1, X-Beryl-Key check, job queue (one GPU job at a time per card), vault upload, idle auto-stop, ngrok with the fixed domain (`pyngrok`, authtoken from Kaggle Secrets) | `/health` reachable at the fixed URL from this computer; returns 401 without the key |
| T+20–32 | **L2 Lite engine.** Load `kandinskylab/Kandinsky-6.0-Lite-distill-5s-Diffusers` pinned by SHA: transformer/VAE/audio on cuda:0 fp16, Qwen encoder int8 on cuda:1. 10 steps, guidance 1.0, 480×864, 121 frames, audio on, prompts verbatim | Model loads with no out-of-memory error; weights cached in `/kaggle/working` |
| T+32–40 | **L3 fp16 numerics.** Render one test clip | No NaN or black frames, audio present. **Fallback:** keep norms/modulation in fp32 and re-test |
| T+40–48 | **L4 Speed + quota.** Time cold start, per-clip time, GPU memory; write to `bench/kaggle.jsonl` | ≤ 6 min per clip, otherwise mark Lite "drafts only" |
| T+48–55 | **L5 Router.** Kizzy: `providers.berylKaggle`, "Start Kaggle" button, routing rules from §1, health badge, fallback messages. `/api/diffusion/video` + `/long` both understand engine `lite` | Text-only prompt with FLAGSHIP off → renders on Kaggle; Kaggle off → clear message, no paid fallback |
| T+55–60 | **L6 Post-worker + wrap.** RIFE + colour-match available to long-form films (Standard chains get 24 fps; seams colour-matched to shot 1) | A 2-shot Standard film comes back at 24 fps with matched colour |
| later | **L7 (optional)** Wan 2.2 5B overflow; VSR 2.0 on T4 experiment; Kaggle Dataset as a weights cache for faster cold starts | – |

---

## 4. What you'll have when it's done
- **Three engines in one toggle bar:** 💎 Flagship (Kandinsky 6 Pro, paid, max realism + sound) · ● Standard (Wan 14B,
  free ZeroGPU, animates an image) · ◆ **Lite** (Kandinsky 6 Lite on Kaggle, free, **text → video with sound**).
- **Cheaper film workflow:** draft every shot on Lite for free, approve seeds, then re-render only the keepers on Flagship.
- **Smoother long-form:** Standard chains interpolated to 24 fps, and shot seams colour-matched, by the Kaggle post-worker.
- **One HF login on this computer** still drives Flagship and the vault. Kaggle holds only its own secrets.
