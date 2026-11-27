# Architecture Review — Hybrid Kandinsky 6 + Wan 2.2 Video/Audio Pipeline

Review date: 2026-11-26. I checked the model IDs and licenses against the live Hugging Face Hub today.
Speed-up numbers marked *(paper)* come from the authors' own papers or model cards. Re-measure them
on your hardware (see Gate B). Don't treat them as guarantees.

---

## 0. Verdict

The overall shape is right: assemble proven open models, add no training, use a VLM prompt compiler and
route by task. Five parts of the spec would **break the build or quietly cost you money**, and the plan has
**no quality or cost measurement at all**, so you can't prove "faster, cheaper, more realistic"
without one. Fix those, and the stack can launch at the top of the open-weights tier for 5-second
human-centric clips. Be realistic about one thing: it will still trail the best closed models
on long, complex multi-shot scenes.

---

## 1. Hub verification (done today)

| Spec reference | Status | Note |
|---|---|---|
| `kandinskylab/Kandinsky-6.0-Pro-distill-5s-Diffusers` | ✅ exists, MIT | 29B, 10 PiFlow steps, `guidance_scale=1.0`, 480×864 @ 24 fps, 121 frames. Pipeline class `Kandinsky6TI2VAPipeline`. **Already does lip-sync** and has `expand_prompts=True` built in |
| `kandinskylab/Kandinsky-6.0-VSR-2.0-distilled2steps-Diffusers` | ✅ exists, MIT (published yesterday) | Use this instead of VSR 1.0. Class `Kandinsky6SRPipeline`. **You must pass `num_inference_steps=2`**: the pipeline defaults to 4 and ignores the bundle |
| `kandinskylab/FastKandinsky-6.0-Pro-NVPF4-QAD` | ✅ exists, MIT | **Not in your spec, and the biggest cost lever**: 8 steps, NVFP4 quantization-aware distilled, needs Diffusers ≥ 0.42.1 |
| GitHub `kandinskylab/kandinsky-video-sr` | ⚠️ wrong name | The model card links to `kandinskylab/kandinsky-6-sr` |
| `Wan-AI/Wan2.2-I2V-A14B`, `Wan2.2-S2V-14B` | ✅ exist, Apache 2.0 | Use the `-Diffusers` variant where one exists (`Wan2.2-I2V-A14B-Diffusers`) |
| `lightx2v/Wan2.2-I2V-A14B-Moe-Distill-Lightx2v` | ✅ exists, Apache 2.0 | 4 steps (2 high-noise + 2 low-noise), no CFG, shift 5.0. **Replaces your whole Phase 2** |
| `Phr00t/WAN2.2-14B-Rapid-AllInOne` | ✅ exists | Drop it (see §2.1). It's a community merge of LoRAs with mixed provenance, so the license can't be cleanly audited |
| `chetwinlow1/Ovi` | ✅ exists | Optional alternative audio-video model. Not needed now that Kandinsky 6 has native AV |
| `MeiGen-AI/InfiniteTalk` | ✅ Apache 2.0 | Best fit for **long** (>5 s) talking-human / dubbing |
| `ByteDance-Seed/SeedVR2-7B`, `JunhaoZhuang/FlashVSR-v1.1` | ✅ Apache 2.0 | Fallback upscalers. Kandinsky VSR 2.0 covers the default path |
| CVE-2026-44513 / 44827 / 45804 "FaceHugger" | ❓ couldn't verify | Keep the defense (SHA pins + safetensors-only + no remote code). Don't cite the IDs until you've confirmed them on NVD |
| `diffusers>=0.38.0` | ❌ too low | Pin **`diffusers>=0.42.1`** (the minimum the FastKandinsky card requires for the Kandinsky 6 pipelines) |

---

## 2. Things that would break or degrade the build

### 2.1 Phase 2 (merging Wan experts + DARE-TIES on distillation LoRAs): delete it
- **Merging the high-noise and low-noise experts destroys the reason they exist.** Wan 2.2's MoE
  switches experts at an SNR boundary. Only one expert runs per step, so the MoE adds **zero compute**.
  A merge saves only disk and residency space, and offload already handles that.
- **DARE-TIES at `density=0.2` on step-distillation LoRAs drops 80 % of the distillation delta.**
  DARE was built for merging *task* fine-tunes. A distillation LoRA is a trajectory correction, and if you
  sparsify it, 4-step sampling turns blurry or burnt. Stacking rCM *and* LightX2V double-corrects the
  same trajectory.
- **Replacement:** load `Wan2.2-I2V-A14B-Diffusers` and keep both experts. Apply the official
  `lightx2v/Wan2.2-I2V-A14B-Moe-Distill-Lightx2v` weights (high-noise) plus its recommended low-noise LoRA.
  Use 4 steps, CFG 1.0, shift 5.0. This is a published, maintained recipe with reference code
  (`ModelTC/LightX2V`).

### 2.2 Route A passes "latents" to the VSR, which can't work
The generator decodes with `AutoencoderKLHunyuanVideo`, and the SR works in **KVAE** latent space. The card
says plainly that the SR pipeline takes frames. Pass decoded frames and mux the 44 kHz audio back in at the end.

### 2.3 The guidance stack fights itself and adds cost
| Technique | Keep? | Why |
|---|---|---|
| **NAG** | ✅ **default on distilled runs** | It's the only one that gives negative prompts real effect at CFG 1.0, and it adds ~1 extra attention branch, not a full extra forward pass |
| **CFG-Zero\*** | ✅ full-step runs only | It's a no-op at CFG 1.0. Pick it **or** APG, not both: both rewrite the same CFG combination |
| **APG** | ✅ full-step runs only (alternative) | Use it when skin oversaturates at high CFG |
| **STG** | ❌ drop from defaults | Adds a third forward pass per step (≈ +50 % cost on CFG runs). Allow it only as an opt-in "hero render" flag |
| **FreeInit** | ❌ drop | It works by re-running the whole sampler 2–5× (*paper*), which defeats the cost goal |
| **FreeLong** | ❌ drop | Designed for UNet-era models. For multi-shot, use a fixed identity keyframe per shot (§3.4) |

### 2.4 The optimization profile has hardware errors
- **A100 has no FP8 tensor cores.** Use BF16 or TorchAO INT8 weight-only on Ampere. Restrict FP8 to Ada/Hopper.
- **FlashAttention-3 is Hopper-only.** Blackwell (RTX 5090 / RTX PRO 6000 / B200): use SageAttention3 or the
  FastKandinsky FP4 attention path. Ada/Hopper: SageAttention2++. **The Kandinsky SR transformer requires
  `set_attention_backend("flex")`** (per its card), so don't override it globally.
- **TeaCache on 2–10 step distilled models**: caching reuses residuals between *adjacent similar* steps,
  and with 4–10 steps there are almost none. Gains are near zero and artifacts are real. Enable caching
  (TeaCache / MagCache / EasyCache) **only** on ≥ 20-step runs.
- **`torch.compile(fullgraph=True, mode="max-autotune")` on a whole DiT + group offload**: the offload
  hooks break the full graph. Use **`transformer.compile_repeated_blocks(fullgraph=True)`** (regional
  compilation, which is what the Kandinsky cards use). It compiles in seconds and coexists with offload.
- **GGUF** works but de-quantizes on the fly (slower than FP8 or NVFP4). Use it only where VRAM forces it.

### 2.5 `trust_remote_code=True` contradicts your own security rule
Loading a custom pipeline through `trust_remote_code` *is* the remote-code-execution path you're pinning
SHAs to prevent. Ship `pipeline.py` as a normal pip-installable package and
`from brand_video import BrandHybridVideoPipeline`. The Hub repo then holds weights only.

### 2.6 License audit at repo level isn't enough
Kandinsky 6 bundles sub-components (`MMAudioVAE`, a BigVGAN-style vocoder, CLIP). Gate 0 must check each
component folder's provenance, not just the top-level `license: mit` tag. Some upstream audio VAE weights
have shipped under non-commercial terms in the past, so verify that before commercial launch.

---

## 3. Realism upgrades (inference-time, no training)

### 3.1 Route by what each model is best at
- **Kandinsky 6 Pro** is the only model here with native, synchronized 44 kHz audio and in-model lip-sync.
  Make it the default for ≤ 5 s clips **with sound**, including short dialogue. Your Route B isn't needed
  for those.
- **Wan 2.2 A14B low-noise expert** is the strongest open model here for skin, hair and fabric detail.
- **Wan S2V / InfiniteTalk** only when the user *supplies* audio, or the clip is > 5 s.

### 3.2 New stage: low-noise "skin pass" (the main realism gain)
Wan 2.2's low-noise expert was trained exactly for the last part of the trajectory, where texture forms.
Use it as a refiner on any route's output:

```
frames (480p) ─► Wan2.2 VAE encode ─► add noise to t≈0.3–0.4 ─► 2 steps low-noise expert
              (+ lightx2v low-noise LoRA, CFG 1, NAG neg: "plastic skin, waxy, airbrushed")
              ─► decode ─► Kandinsky VSR 2.0 (2 NFE/tile) ─► 1080p
```
- Cost: about 2 extra low-noise steps at 480p, a small fraction of the main render.
- Risk: re-noising can soften lip-sync. **Gate it**: keep it only if SyncNet LSE-C drops ≤ 0.3 against the
  unrefined clip, and default to strength 0.3 on dialogue shots and 0.4 on non-dialogue shots.
- Mark this **experimental** until it passes Gate B on your prompt suite. It's standard SDEdit-style
  refinement, but this exact model pairing hasn't been benchmarked publicly.

### 3.3 Finishing (the cheapest realism there is)
Diffusion upscalers over-clean skin, and that "too clean" look reads as AI. After VSR:
1. **Re-inject film grain** (luma-weighted, about ISO 400 strength) with ffmpeg `noise` or a 20-line
   torch op.
2. **Frame rate**: Wan A14B is native **16 fps**. Interpolate to 24 fps with RIFE (Practical-RIFE, MIT),
   which costs milliseconds per frame. Don't generate more frames instead.
3. **Export** 10-bit H.264/H.265 at a high bitrate. 8-bit banding in skin gradients is a common tell.

### 3.4 Multi-shot consistency
Chaining each shot's **last frame** into the next I2V compounds colour and identity drift. Instead,
generate one **identity keyframe** per character and lighting setup (Kandinsky T2I-style first frame
or a user image). Condition **every** shot on it. Then colour-match shots to shot 1 (histogram match in
LAB, cheap).

### 3.5 Prompt compiler
- The Kandinsky `text_encoder` is a full `Qwen2_5_VLForConditionalGeneration` (LM head included), so your
  compiler can call `.generate()` on that same object with **your** system prompts. That makes it a
  superset of the built-in `expand_prompts`.
- On Wan routes the denoiser uses **umT5**, not Qwen. So: run the compiler, **unload Qwen**, then load the
  denoiser. "Shared resident instance" saves VRAM only on Route A.
- Don't over-stuff realism tags ("35mm, skin pores, 8k"). Qwen-encoded models respond to natural
  cinematographic description. Tag soup produces exaggerated pores and over-sharp texture. Keep it to 1–2
  optical cues and one lighting cue.

---

## 4. Cost reduction, ranked by real-world impact

| # | Strategy | Evidence | Where |
|---|---|---|---|
| 1 | **Draft → approve → final.** Render 4-step previews at low res with a fixed seed. Run the full chain only on approved seeds | Most generations get discarded, so this is the biggest saving in practice | All routes |
| 2 | **Step distillation everywhere by default** (Kandinsky 10-step PiFlow, Wan 4-step LightX2V). A 50-step CFG run is ~100 forward passes; distilled is 4–10 | Model cards; ~10–25× fewer DiT evaluations | Routes A–C |
| 3 | **FastKandinsky NVFP4-QAD (8 steps)** on Blackwell. QAD, unlike plain post-training quantization, was trained to keep quality at 4-bit | FastVideo/Kandinsky card + Hao AI Lab blog (speed chart on RTX 5090) | Route A, Blackwell |
| 4 | **Generate at 480p, upscale with one shared SR** (Kandinsky VSR 2.0, 2 NFE/tile) for *every* route, including Wan output. Drops a second upscaler dependency | Card | All |
| 5 | **FP8 (Ada/Hopper) or INT8 (Ampere)** on DiT linear layers via TorchAO | ~1.3–1.6× typical on Hopper | Wan, Kandinsky non-FP4 |
| 6 | **SageAttention2++ / 3** | ~2–3× attention-kernel speed-up vs FA2 (*paper*). End-to-end gain is smaller and depends on resolution | Not on SR (needs flex) |
| 7 | **Sparse attention for long or high-res Wan runs**: Radial Attention or Sparse VideoGen 2 | ~1.9–2.3× on Wan/HunyuanVideo at default length (*paper*), more on longer clips | Wan full-step, long clips only |
| 8 | **Residual caching** (MagCache / TeaCache / EasyCache) | ~2× at 50 steps (*paper*) | ≥ 20-step "hero" runs only |
| 9 | **Keep models warm per route** (one route per GPU worker, no reload per request). Loading a 29B model can take longer than generating with it | Ops practice | Serving |
| 10 | **Optional fast backend**: FastVideo / SGLang Diffusion / vLLM-Omni already ship Kandinsky 6 support with tuned kernels. Diffusers stays the reference core, and you can switch backends by config | Card links | Serving |

**Dependency reduction:** drop Phr00t AIO, PEFT merge code, FreeInit/FreeLong, STG-by-default and the
second upscaler. The core becomes `diffusers`, `transformers`, `torchao`, `safetensors`, `huggingface_hub`,
plus SageAttention (optional) and ffmpeg.

---

## 5. Missing: the measurement gate that proves "without breaking"

Add two gates that every optimization must pass:

**Gate A (quality suite).** Fix about 40 prompts: 15 talking/close-up humans, 10 full-body motion, 10
foley/ambient, 5 multi-shot. Use fixed seeds. Measure:
- VBench subset (subject consistency, motion smoothness, aesthetic and imaging quality)
- SyncNet LSE-C / LSE-D on dialogue clips
- a blinded A/B human preference vs. the previous baseline (≥ 3 raters; target ≥ 50 % win/tie)

**Gate B (cost).** For every route × hardware profile, record GPU-seconds per output video-second,
peak VRAM and cold-start time. Store results in `bench/results.jsonl`.

**Rule:** an optimization merges only if Gate B improves and Gate A doesn't regress beyond tolerance
(VBench −0.5 pts, LSE-C −0.3, A/B win+tie ≥ 45 %). This is how you make it faster and cheaper "without
breaking".

---

## 6. Revised route table

| Route | When | Chain |
|---|---|---|
| **A `audiovisual`** (default) | ≤ 5 s, needs sound/dialogue | compile → Kandinsky 6 Pro distill (or FastKandinsky NVFP4 on Blackwell), NAG → [skin pass] → VSR 2.0 → grain → mux 44 kHz |
| **B `talking_human`** | user-supplied audio, or > 5 s | compile → identity keyframe → Wan S2V-14B (≤ ~15 s) or InfiniteTalk (long) w/ 16 kHz Wav2Vec2 → VSR 2.0 → RIFE 16→24 → mux original audio |
| **C `i2v_cinematic`** | user image, silent or with generated foley | compile (motion-only) → Wan 2.2 I2V A14B + LightX2V 4-step, NAG → VSR 2.0 → RIFE → optional Kandinsky TI2AV for audio |
| **`hero` flag** | final deliverable | same route at full steps + CFG-Zero\* or APG + caching + optional STG |

See `AGENT_PROMPT_v2.md` for the revised, paste-ready build spec.
