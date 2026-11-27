# BERYL VANITY: 60-MINUTE MASTER BUILD PROMPT (for Claude Cowork)

> Paste everything below the line into Claude Cowork. Attach `beryl_vanity.yaml` alongside it.
> Before you start, make sure the **Hugging Face connector** is connected in Cowork and that your
> HF account has Jobs billing enabled. Nothing else is needed on your machine.

---

## MISSION
Build **Beryl Vanity v0.1**, my own open video+audio diffusion system, in **60 minutes wall-clock**.
It assembles proven open models (MIT / Apache-2.0 only) with **no training and no weight merging**,
runs on Hugging Face Jobs GPUs, and is controlled entirely by `beryl_vanity.yaml`, so I can grow
from the `spark` tier (L4, $0.80/hr) to `studio` and `flagship` by editing one line.

**Done by T+60 means:**
1. A private HF model repo `AIBRUH/beryl-vanity` with the code package, config, `lockfile.json`, model card, LICENSE/NOTICE.
2. Two working routes on `l4x1`:
   - **Route A `audiovisual`:** text → 5 s 1080p video with synchronized 44 kHz audio.
   - **Route C `i2v_cinematic`:** image + text → 5 s 1080p photoreal motion.
3. `bench/results.jsonl` with GPU-seconds, $ per clip and peak VRAM for a 6-prompt smoke suite, plus the output MP4s in the work bucket.
4. `BACKLOG.md` listing the Hour-2 items in order.

## HARD RULES
- **Tools:** use the Hugging Face connector (`hf_jobs`, `hf_fs`) for all GPU work and Hub reads. Write and unit-test code in your local sandbox on CPU. Use GPU jobs only for steps marked **[GPU]**.
- **Budget:** only flavor `l4x1` ($0.80/hr). Every job gets `timeout` ≤ 20m and `detach: true`; poll its logs, and cancel a job immediately if it's clearly failing. Keep a running spend tally in `SPEND.md` (minutes × $0.0133). **If total GPU spend reaches $3.00, stop all jobs and report.**
- **Secrets:** never ask me to paste a token into chat. Pass the job token only through the connector's secret passthrough (`secrets: {"HF_TOKEN": "$HF_TOKEN"}`). If that isn't available, stop and tell me exactly what to set.
- **Security:** pin every `from_pretrained` to a SHA from `lockfile.json`; always pass `use_safetensors=True`; **never** `trust_remote_code=True`; reject any `.bin`/`.pt`/`.pkl`/`.ckpt` file.
- **Don't reinvent:** use the official pipeline classes `Kandinsky6TI2VAPipeline`, `Kandinsky6SRPipeline`, `WanImageToVideoPipeline`. Never merge Kandinsky with Wan, or Wan's high-noise expert with its low-noise expert. Never apply DARE/TIES to distillation weights.
- **Known gotchas (memorize):**
  - `Kandinsky6SRPipeline` defaults to 4 steps. **Always pass `num_inference_steps=2`.**
  - The SR model needs `transformer.set_attention_backend("flex")` and `torch._inductor.config.max_autotune = True`.
  - SR takes **decoded frames**, never latents. Mux the audio back in afterwards.
  - Kandinsky distilled: 10 steps, `guidance_scale=1.0`. Wan distilled: 4 steps (2 high + 2 low), guidance 1.0, shift 5.0.
  - CFG-family tricks (CFG-Zero\*, APG, STG) do nothing at guidance 1.0. **Use NAG only** on these runs.
  - No TeaCache/MagCache on ≤ 10-step runs. Use regional compile (`compile_repeated_blocks`), never whole-model `fullgraph` combined with offload.
  - L4 has 30 GB of system RAM. Never hold two 14B experts in RAM at once; free each component the moment its stage is done.
- **Timebox:** every phase has a deadline. If a gate isn't green by its deadline, apply that phase's **CUT** and move on. Never extend the hour. Log what was cut in `BACKLOG.md`.

## SCHEDULE MAP (point A → point B)

| Clock | Phase | Where | Deliverable | Gate |
|---|---|---|---|---|
| T+00–06 | 0. Lock & scaffold | CPU / connector | repo skeleton, `lockfile.json`, licenses | G0 |
| T+06–14 | 1. Compiler + NAG + finish (code) | local CPU | `compiler.py`, `guidance.py`, `finish.py` + tests | G1 |
| T+14–17 | 2. Bucket + warm-up job | [GPU] | bucket ready, env sanity on L4 | G2 |
| T+17–32 | 3. Route A end-to-end | [GPU] | 1080p MP4 with audio | G3 |
| T+32–45 | 4. Route C end-to-end | [GPU] | 1080p photoreal MP4 | G4 |
| T+45–53 | 5. Smoke bench | [GPU] | `bench/results.jsonl` | G5 |
| T+53–60 | 6. Package & release | connector | private repo pushed | G6 |

---

### PHASE 0: Lock & scaffold (T+00–06)
1. Create the package layout:
```
beryl_vanity/
  __init__.py  config.py  pipeline.py  compiler.py  guidance.py  finish.py  optimization.py  hub.py
jobs/  run_route.py  bench.py            # PEP 723 uv scripts with [tool.hf-jobs] flavor=l4x1
scripts/  fetch_pinned.py
tests/  test_compiler.py  test_guidance.py  test_finish.py  test_pipeline_routing.py
beryl_vanity.yaml  lockfile.json  SPEND.md  BACKLOG.md  README.md  LICENSE  NOTICE  pyproject.toml
```
2. `pyproject.toml` dependencies: `diffusers>=0.42.1`, `torch>=2.8`, `transformers`, `accelerate`, `torchao`, `safetensors`, `huggingface_hub`, `av`, `gguf`, `pyyaml`, `jsonschema`. Optional extras: `[sage] sageattention`.
3. `scripts/fetch_pinned.py`: for every repo in `models:` of the yaml, read its current commit SHA plus `README.md` license front-matter through `hf_fs`/`huggingface_hub`. Write `lockfile.json` as `{key: {repo, sha, license, files_used}}`. Check each **component folder** (e.g. `audio_vae/`, `vocoder/`) for its own license notes.
- **G0:** `lockfile.json` has SHAs for `k6_lite`, `k6_vsr`, `wan_i2v_base` and `wan_i2v_gguf`. All licenses are MIT or Apache-2.0. No pickle files appear in `files_used`. **CUT:** if `wan_i2v_gguf`'s license is unclear, switch `i2v_model` to `wan_i2v_fp8` (lightx2v, Apache-2.0) and note it.

### PHASE 1: Core code, CPU-tested (T+06–14)
1. **`compiler.py`, `BerylPromptCompiler`.** Wraps the Kandinsky `text_encoder` (`Qwen2_5_VLForConditionalGeneration`) and calls `.generate()` with these system rules:
   - **Realism:** natural cinematographic language. At most 2 optical cues (e.g. "50mm, shallow depth of field") and 1 lighting cue. Real skin behaviour (subtle sheen, uneven tone, fine vellus hair) described in plain words, not tag soup. Micro-motion: blinks, breathing, weight shifts.
   - **Audio:** end the prompt with `Audio:` listing speech (quoted, with the speaker), then foley, then ambience. Add `No music.` unless the user asks for music. Add `No text or logos.`
   - **I2V:** describe motion, camera and audio only. Never re-describe appearance that's visible in the image.
   - **Multi-shot:** split into ≤ 5 s shots sharing one `identity_ref_id`.
   - `enhance_prompt=False` returns the user's text verbatim.
   - Output schema: `{shots:[{video_prompt, negative, audio_block, duration_s, identity_ref_id}], route_hint}`, validated with `jsonschema`. Retry once on invalid JSON, then fall back to verbatim.
2. **`guidance.py`, NAG.** An attention-processor hook implementing Normalized Attention Guidance: `z = z_pos + scale·(z_pos − z_neg)`, L1-norm ratio clipped at `tau`, blended by `alpha`. It attaches to cross-attention only. Parameters come from the yaml. Raise if any CFG-family method is enabled while `guidance_scale == 1.0`.
3. **`finish.py`.** RIFE 16→24 fps (Wan route; if a RIFE install fails, fall back to ffmpeg `minterpolate=fps=24:mi_mode=mci` and log it). Center-crop/scale to 1920×1080. Grain via ffmpeg `noise=alls=5:allf=t`. Encode libx265 `yuv420p10le` crf 16. Mux the AAC 256k audio, with the duration check ≤ 1 frame.
4. **`config.py`.** Loads the yaml, resolves `tier`, and exposes a typed object. **`optimization.py`:** `apply_profile(pipe, tier)`, with FP8 weight-only via TorchAO `Float8WeightOnlyConfig` on DiT `nn.Linear` layers only (skip modulation, embedding and output layers), SageAttention if it imports (else SDPA), model CPU offload and VAE tiling. Never touch the SR attention backend.
- **G1:** `pytest` is green on CPU. Compiler tests use a tiny mocked LM returning canned JSON for 4 prompts (T2AV foley, talking portrait, I2V, 2-shot story). NAG at scale 0 returns its input unchanged, with no NaNs and identical shapes. The finish test round-trips a 2-second synthetic clip through ffmpeg. **CUT:** skip RIFE and use the ffmpeg fallback.

### PHASE 2: Bucket + warm-up (T+14–17) [GPU]
1. Create the bucket `AIBRUH/beryl-vanity-work`. If buckets aren't available, use a private dataset repo `AIBRUH/beryl-vanity-work` instead.
2. Run a 2-minute `l4x1` job that prints `torch.cuda.get_device_name()`, the SM version, free VRAM and RAM, and confirms that `diffusers`, `torchao` and `sageattention` import. Mount the model repos read-only as volumes (`hf://models/<repo>:/models/<key>:ro`) instead of downloading them. Set `TORCHINDUCTOR_CACHE_DIR=/work/inductor_cache` on the rw-mounted bucket so compile results persist between jobs.
- **G2:** the job reports an L4 at SM 8.9 with ~24 GB VRAM. If a volume mount is slow, copy the needed weights to local NVMe once per job. **CUT:** if sageattention won't install, use SDPA.

### PHASE 3: Route A `audiovisual` (T+17–32) [GPU]
`jobs/run_route.py --route audiovisual --mode final`:
1. Load `Kandinsky6TI2VAPipeline` from `/models/k6_lite` (bf16), then `apply_profile`.
2. **RAM-safe order:** run the compiler and prompt encoding with the Qwen text encoder, then move the text encoder to CPU or delete it before denoising if RAM is above 85 %.
3. Generate 480×864, 121 frames, 10 steps, guidance 1.0, NAG on, fixed seed. Free the pipeline.
4. Load `Kandinsky6SRPipeline` from `/models/k6_vsr`: flex attention, `compile_repeated_blocks(fullgraph=True)`, `resolution_scale=2.25`, **`num_inference_steps=2`**, VAE tiling.
5. Run `finish.py` (crop to 1920×1080, grain, 10-bit encode, mux the 44 kHz audio).
6. Write the MP4 plus `run.json` (timings per stage, peak VRAM, RAM, $ cost) to the bucket.
- **G3:** a 1920×1080, 5 s MP4 with an audible synced track exists in the bucket; no OOM; total job ≤ 12 min.
- **CUT 1:** if RAM OOMs, load the text encoder with TorchAO int8 weight-only.
- **CUT 2:** if SR OOMs, set `tiles_batch_size=1` and `min_overlap=0.15`.
- **CUT 3:** if still failing, ship 480p plus SR in the backlog.

### PHASE 4: Route C `i2v_cinematic` (T+32–45) [GPU]
`jobs/run_route.py --route i2v_cinematic --image <test.jpg>`:
1. Load `WanImageToVideoPipeline` from `/models/wan_i2v_base` (VAE, umT5, image encoder, scheduler with `shift=5.0`). Load **both** transformers (`transformer` = high-noise, `transformer_2` = low-noise) from the `wan_i2v_gguf` Q6_K files via `from_single_file(..., quantization_config=GGUFQuantizationConfig(compute_dtype=torch.bfloat16))`. Use model CPU offload so only the active expert is on the GPU.
2. Compile a motion-only prompt (the compiler can run on a small CPU-friendly path, or reuse the Route A text encoder output cached in the bucket; don't load Qwen 7B next to Wan on L4).
3. Generate 480×848, 81 frames, 4 steps, guidance 1.0, NAG on, fixed seed.
4. Run VSR 2.0 (same as Phase 3, step 4), then finish (RIFE 16→24, crop to 1920×1080, grain, encode).
- **G4:** a 1080p, 5 s MP4 in the bucket; no OOM; job ≤ 15 min.
- **CUT 1:** if GGUF loading fails, use `wan_i2v_fp8` (lightx2v scaled FP8) through the LightX2V engine (`ModelTC/LightX2V`, config `wan_moe_i2v_distill`) with its offload, as a subprocess stage.
- **CUT 2:** if RAM OOMs, drop to Q5_K_M.
- **CUT 3:** if still failing at T+45, move Route C to the backlog.

### PHASE 5: Smoke bench (T+45–53) [GPU]
`jobs/bench.py`: one job, 6 prompts: 2 talking close-ups (Route A, short spoken line), 2 foley/ambient (A), 2 I2V portraits (C). Fixed seeds, `mode=draft` for 4 of them and `final` for 2. Log to `bench/results.jsonl`: route, mode, stage timings, GPU-seconds per output second, $ per clip, peak VRAM/RAM. Also save a contact sheet (one frame per clip) to the bucket.
- **G5:** 6 rows logged; $ per final clip computed. **CUT:** run 3 prompts.

### PHASE 6: Package & release (T+53–60)
1. Create the private repo `AIBRUH/beryl-vanity` (code + yaml + `lockfile.json` + `bench/results.jsonl`; **no third-party weights**, which stay referenced by pinned SHA).
2. **`README.md` (model card):** name **Beryl Vanity**, routes, tiers, `$/clip` from the bench, and a usage block:
```python
from beryl_vanity import BerylVanity
bv = BerylVanity.from_config("beryl_vanity.yaml")
bv(prompt="...", mode="final", route="audiovisual").save("out.mp4")
```
3. `LICENSE` (MIT for my code) plus a `NOTICE` that credits Kandinsky Lab (MIT), Wan-AI (Apache-2.0), LightX2V (Apache-2.0), Qwen (Apache-2.0) and any GGUF quantizer, each with its pinned SHA.
4. Write `BACKLOG.md` in this order:
   1. Route B `talking_human` (Wan2.2-S2V-14B for ≤ 15 s with user audio; InfiniteTalk for longer)
   2. Low-noise **skin pass** (Wan low-noise expert, 2 steps, strength 0.3–0.4, gated by SyncNet LSE-C drop ≤ 0.3), which needs the `studio` tier
   3. `studio` tier: pre-quantize Kandinsky 6 **Pro** to FP8 once on `a100-large`, save it to my repo, run it on `l40sx1`
   4. `flagship` tier: FastKandinsky 6 Pro NVFP4-QAD 8 steps on `rtx-pro-6000`, then compare $/clip against spark
   5. Full 40-prompt quality gate (VBench subset + SyncNet + blind A/B) with the accept/reject rule: a change is kept only if $/clip drops and quality stays within tolerance
   6. Identity keyframe + LAB colour-match for multi-shot
   7. Optional serving backend (FastVideo / SGLang Diffusion) behind the same config
- **G6:** the repo exists and is private, `pip install git+https://huggingface.co/AIBRUH/beryl-vanity` imports cleanly in a CPU job, and `SPEND.md` shows the total.

## FINAL REPORT (send this to me at T+60)
- Links: repo, bucket, the 2 hero MP4s, the contact sheet.
- A table of gates G0–G6 (green / cut and why).
- Total GPU spend and $ per final clip per route.
- The top 3 backlog items with an estimated cost per tier.
