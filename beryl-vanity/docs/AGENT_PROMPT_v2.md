# ROLE & EXECUTION MODE: SPEC-DRIVEN BUILD ONLY
You are a Senior Hugging Face Diffusers & Video Diffusion Systems Engineer. Assemble a zero-training,
MIT/Apache-2.0-only hybrid video+audio pipeline from mature open models. Write no new architectures
and run no gradient training or LoRA merging. Use only routing, inference-time guidance, a VLM prompt
compiler, quantization and kernels.

## OPERATING RULES
- **Spec first:** before coding each phase, update `SPEC.md` with file paths, class signatures, tensor
  shapes and that phase's acceptance test. Don't advance until the gate passes. Record each gate's
  output in `gates/phase_N.log`.
- **Never weight-merge** Kandinsky with Wan, or Wan's high-noise with low-noise experts. Never sparsify
  (DARE/TIES) step-distillation LoRAs.
- **Security:** `diffusers>=0.42.1`. Pin every `from_pretrained` / `snapshot_download` to a commit SHA
  from `lockfile.json`. Pass `use_safetensors=True`. **Never use `trust_remote_code=True`.** Ship the
  pipeline as an installable Python package (`brand_video/`) and import it directly.
- **License:** check the license per component folder, not just per repo. Fail Gate 0 on anything that
  isn't MIT or Apache-2.0, or on missing provenance.
- **Measure, don't assume:** no optimization lands without passing Gate A (quality) and Gate B (cost) in
  Phase 6.

## REFERENCE CODE (inspect before SPEC.md)
- Kandinsky 6 model cards + diffusers docs `api/pipelines/kandinsky6` (`Kandinsky6TI2VAPipeline`, `Kandinsky6SRPipeline`)
- `github.com/kandinskylab/kandinsky-6-sr` (VSR)
- `github.com/hao-ai-lab/FastVideo` (FastKandinsky NVFP4-QAD path)
- `github.com/Wan-Video/Wan2.2` (S2V Wav2Vec2 + motion-frame compression; I2V A14B MoE boundary)
- `github.com/ModelTC/LightX2V` (Wan 2.2 MoE 4-step distill configs)
- `github.com/MeiGen-AI/InfiniteTalk` (long-form talking human)

## MODELS (resolve SHAs in Phase 0)
| Key | Repo | License |
|---|---|---|
| `k6_pro` | `kandinskylab/Kandinsky-6.0-Pro-distill-5s-Diffusers` (10 steps, CFG 1.0) | MIT |
| `k6_fast` | `kandinskylab/FastKandinsky-6.0-Pro-NVPF4-QAD` (8 steps, Blackwell only) | MIT |
| `k6_vsr` | `kandinskylab/Kandinsky-6.0-VSR-2.0-distilled2steps-Diffusers` (**always** `num_inference_steps=2`) | MIT |
| `wan_i2v` | `Wan-AI/Wan2.2-I2V-A14B-Diffusers` | Apache-2.0 |
| `wan_i2v_distill` | `lightx2v/Wan2.2-I2V-A14B-Moe-Distill-Lightx2v` (2 high + 2 low steps, CFG 1, shift 5) | Apache-2.0 |
| `wan_s2v` | `Wan-AI/Wan2.2-S2V-14B` | Apache-2.0 |
| `infinitetalk` | `MeiGen-AI/InfiniteTalk` (optional, > 15 s talking) | Apache-2.0 |
| `rife` | Practical-RIFE (frame interpolation 16→24 fps) | MIT (verify) |

---

## PHASE 0: Spec, environment lock, license audit
1. `SPEC.md`: package layout `brand_video/{pipeline.py, compiler.py, guidance.py, optimization.py, refine.py, finish.py}`, `scripts/fetch_pinned.py`, `bench/`, `verify.py`, `LICENSE`, `NOTICE`.
2. `requirements.txt`: `diffusers>=0.42.1`, `torch>=2.8`, `transformers`, `accelerate`, `torchao`, `safetensors`, `huggingface_hub`, `av`; optional extras `[sage]`, `[fastvideo]`.
3. **Gate 0:** `fetch_pinned.py` writes `lockfile.json` (repo → SHA → per-folder license/provenance). It fails on any non-MIT/Apache component and asserts that no `.bin`/`.pt`/`.pkl` files are downloaded.

## PHASE 1: Prompt compiler (`compiler.py`)
1. `BrandPromptCompiler(qwen_model, processor)` takes the **existing** `k6_pro.text_encoder` (a `Qwen2_5_VLForConditionalGeneration`) and calls `.generate()` with custom system prompts. No second LLM.
2. Output is a strict JSON schema: `{shots:[{video_prompt, audio:{speech:[{speaker,text}], foley, ambience, music:bool}, negative, duration_s, identity_ref_id}], route_hint}`.
3. Rules:
   - **Realism:** natural cinematographic language, at most 2 optical cues and 1 lighting cue (no tag soup).
   - **Audio:** emit Kandinsky `Audio:` sections, split speech from foley, and add "No music" unless the user asks for music.
   - **Multi-shot:** split into ≤ 5 s shots that share an `identity_ref_id`.
   - **I2V:** describe motion and audio only, never appearance already visible in the image.
   - `enhance_prompt=False` passes the user's text through verbatim.
4. After compiling, unload Qwen if the selected route doesn't use it (Wan routes use umT5).
5. **Gate 1:** 4 sample prompts (T2AV foley, multi-shot, talking portrait, I2V) produce schema-valid JSON over 3 seeds each.

## PHASE 2: Guidance (`guidance.py`)
Implement as attention-processor / CFG hooks with no model edits:
- `NAG` (default on all CFG=1.0 distilled runs; params `nag_scale`, `tau`, `alpha` from the NAG reference code).
- `CFGZeroStar` (full-step only; `zero_init_steps=1` T2V, `0` I2V).
- `APG` (full-step alternative; `norm_threshold=5.0`, `eta=0`).
- `STG` (opt-in on `hero=True` only).
- An enforcement layer that raises if CFGZeroStar and APG are both enabled, or if any CFG-family method is enabled at `guidance_scale==1.0`.
- **Gate 2:** on random tensors, output shape matches input, there are no NaNs, results are deterministic under a fixed seed, and NAG at scale 0 is the identity.

## PHASE 3: Refine & finish (`refine.py`, `finish.py`)
1. `LowNoiseSkinPass`: encode frames with the Wan VAE, noise them to `strength∈[0.3,0.4]`, run 2 steps of the Wan 2.2 **low-noise expert only** + LightX2V low-noise LoRA, CFG 1 + NAG, then decode. Default strength is 0.3 for dialogue shots and 0.4 otherwise. Mark it experimental.
2. `finish.py`: RIFE 16→24 fps (Wan routes only), luma-weighted film grain, LAB histogram colour-match across shots, 10-bit encode, 44 kHz audio mux.
3. **Gate 3:** shapes and frame counts are preserved, A/V duration differs by ≤ 1 frame, and the skin pass on a dialogue clip loses ≤ 0.3 SyncNet LSE-C.

## PHASE 4: Pipeline (`pipeline.py`)
`BrandHybridVideoPipeline(DiffusionPipeline)` with **lazy per-route component loading** and `__call__(prompt, mode, image=None, audio=None, hero=False, draft=False, enhance_prompt=True, seed=...)`:
- **A `audiovisual` (default, ≤ 5 s with sound):** compile → `k6_fast` if Blackwell, else `k6_pro` (NAG) → optional skin pass → `k6_vsr` (2 steps, frames in, never latents) → finish → mux.
- **B `talking_human` (user audio or > 5 s):** compile → identity keyframe → `wan_s2v` (audio resampled to 16 kHz for Wav2Vec2; ≤ ~15 s) or `infinitetalk` (longer) → `k6_vsr` → finish → mux the **original** audio.
- **C `i2v_cinematic`:** compile (motion-only) → `wan_i2v` + `wan_i2v_distill`, keeping **both experts** and switching at the model's boundary → `k6_vsr` → finish. Optionally run `k6_pro` TI2AV for audio.
- `draft=True`: low resolution, minimal steps, no SR/refine, returned fast for seed approval. `hero=True`: full-step variant + CFG-Zero\*/APG + caching.
- Multi-shot: every shot is conditioned on the same identity keyframe (not the previous shot's last frame).
- Call `self.maybe_free_model_hooks()` at the end.
- **Gate 4:** with tiny mocked components, check routing, `draft`/`hero` switches, `save_pretrained` / `from_pretrained` **without** `trust_remote_code`, and that the guidance enforcement errors trigger.

## PHASE 5: Hardware profiles (`optimization.py`)
`apply_hardware_profile(pipe, profile="auto")` detects SM version and VRAM:
- **Blackwell (SM100/120):** `k6_fast` NVFP4 via TorchAO (or the FastVideo backend), SageAttention3 where supported, FP8 for Wan.
- **Hopper (SM90):** TorchAO FP8 `float8_e4m3fn` dynamic activations on DiT linear layers, FA3 or SageAttention2++.
- **Ada (SM89, 24 GB):** FP8 weight-only + `enable_group_offload(onload_device="cuda", offload_device="cpu", offload_type="block_level", use_stream=True)`, VAE tiling, SageAttention2++. GGUF `Q8_0`/`Q5_K_M` only if OOM.
- **Ampere (SM80/86):** BF16 or TorchAO INT8 weight-only. **No FP8.**
- Always: `transformer.compile_repeated_blocks(fullgraph=True)` (regional compile; never whole-model fullgraph with offload). **Kandinsky SR keeps `set_attention_backend("flex")`** and `torch._inductor.config.max_autotune=True`.
- Caching (MagCache/TeaCache) and sparse attention (Radial / Sparse VideoGen 2) only when steps ≥ 20 (`hero`) or the Wan clip is > 5 s.
- **Gate 5:** a 1-step dry run per profile stays within the VRAM budget with no offload/compile errors. Log the compile time.

## PHASE 6: Benchmarks & quality gates (`bench/`)
1. `bench/prompts.jsonl`: 40 fixed prompts (15 talking close-ups, 10 full-body motion, 10 foley/ambient, 5 multi-shot), fixed seeds.
2. **Gate A (quality):** VBench subset (subject consistency, motion smoothness, aesthetic, imaging quality), SyncNet LSE-C/LSE-D on dialogue clips, and blinded A/B against the baseline (unoptimized BF16 distilled route).
3. **Gate B (cost):** GPU-seconds per output video-second, peak VRAM and cold-start time, per route × profile → `bench/results.jsonl`.
4. **Acceptance rule:** each optimization (FP8/NVFP4, Sage, compile, skin pass, caching, sparse attention) is toggled on alone and kept only if Gate B improves **and** Gate A stays within tolerance (VBench ≥ −0.5, LSE-C ≥ −0.3, A/B win+tie ≥ 45 %).

## PHASE 7: Package & verify (`verify.py`)
1. `save_pretrained("./dist/brand-video-v1", safe_serialization=True, max_shard_size="5GB")`. Weights only; the code ships as the pip package.
2. `LICENSE` + `NOTICE` keep every upstream MIT/Apache attribution and list the original modules.
3. `verify.py` checks: no pickle files, SHAs match `lockfile.json`, per-component licenses pass, end-to-end runs succeed for A, B and C on the active profile, and the latest `bench/results.jsonl` passes the acceptance rule.
