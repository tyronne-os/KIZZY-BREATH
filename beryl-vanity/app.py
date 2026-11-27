"""Beryl Vanity: private diffusion studio.

STANDARD  (Flagship mode OFF) : Wan 2.2 I2V 14B, Lightning 4-step, FP8 + AoT, on ZeroGPU (free PRO quota).
FLAGSHIP  (Flagship mode ON)  : Kandinsky 6.0 Pro (10-step) + VSR 2.0 -> 1080p with synced 44 kHz audio,
                                rendered as a Hugging Face Job (billed per minute).
Every clip is saved to the private vault dataset.
"""
import gc
import json
import os
import random
import re
import subprocess
import tempfile
import time
import uuid

import spaces  # must be imported before torch on ZeroGPU
import torch
import gradio as gr
import imageio_ffmpeg
import numpy as np
from huggingface_hub import HfApi, hf_hub_download
from PIL import Image, ImageOps

Image.MAX_IMAGE_PIXELS = 40_000_000  # refuse decompression-bomb images
RATIOS = ("16:9", "9:16", "1:1")
CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def clean_text(value, limit=4000):
    """Prompts are plain text for the model: strip control characters and cap the length."""
    return CONTROL.sub("", str(value or "")).strip()[:limit]


def clamp(value, low, high, default):
    try:
        return min(max(type(default)(value), low), high)
    except (TypeError, ValueError):
        return default

# ───────────────────────────── config ─────────────────────────────
VAULT = os.environ.get("BERYL_VAULT", "AIBRUH/beryl-vanity-vault")
FLAGSHIP_FLAVOR = os.environ.get("BERYL_FLAGSHIP_FLAVOR", "h200")
PRICE_PER_HOUR = {"h200": 5.00, "rtx-pro-6000": 2.75, "a100-large": 2.50, "l40sx1": 1.80}
TOKEN = os.environ.get("HF_TOKEN")
ALLOW_PAID_API = os.environ.get("BERYL_ALLOW_PAID_API", "0") == "1"  # IDE text-only calls may spend money only if set
ENHANCE = os.environ.get("BERYL_ENHANCE", "0") == "1"  # 0 = prompts go to the model verbatim (no LLM rewrite)
JOB_SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "flagship_job.py")
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
MAX_SEED = np.iinfo(np.int32).max
api = None
if TOKEN:  # a pasted-but-broken token must not break Standard renders
    try:
        HfApi(token=TOKEN).whoami()
        api = HfApi(token=TOKEN)
    except Exception as e:
        print(f"[beryl] HF_TOKEN rejected ({type(e).__name__}); Flagship + vault disabled on this Space")

# ───────────────────── STANDARD engine: Wan 2.2 I2V 14B ─────────────────────
from diffusers.models.transformers.transformer_wan import WanTransformer3DModel
from diffusers.pipelines.wan.pipeline_wan_i2v import WanImageToVideoPipeline
from diffusers.utils.export_utils import export_to_video
from torchao.quantization import Float8DynamicActivationFloat8WeightConfig, Int8WeightOnlyConfig, quantize_

WAN_ID, WAN_SHA = "Wan-AI/Wan2.2-I2V-A14B-Diffusers", "596658fd9ca6b7b71d5057529bbf319ecbc61d74"
WAN_BF16, WAN_BF16_SHA = "cbensimon/Wan2.2-I2V-A14B-bf16-Diffusers", "1f424b0caf6617cfb63822bb0298331bcf44e0e1"
LORA_REPO, LORA_SHA = "Kijai/WanVideo_comfy", "8260d429d19fd7a72304cad059160b95d843913f"
LORA_FILE = "Lightx2v/lightx2v_I2V_14B_480p_cfg_step_distill_rank128_bf16.safetensors"
AOTI_REPO = "cbensimon/WanTransformer3DModel-sm120-cu130-raa"

pipe = WanImageToVideoPipeline.from_pretrained(
    WAN_ID, revision=WAN_SHA, torch_dtype=torch.bfloat16, use_safetensors=True,
    transformer=WanTransformer3DModel.from_pretrained(WAN_BF16, revision=WAN_BF16_SHA, subfolder="transformer", use_safetensors=True,
                                                      torch_dtype=torch.bfloat16, device_map="cuda"),
    transformer_2=WanTransformer3DModel.from_pretrained(WAN_BF16, revision=WAN_BF16_SHA, subfolder="transformer_2", use_safetensors=True,
                                                        torch_dtype=torch.bfloat16, device_map="cuda"),
).to("cuda")
pipe.load_lora_weights(LORA_REPO, revision=LORA_SHA, weight_name=LORA_FILE, adapter_name="lightx2v")
pipe.load_lora_weights(LORA_REPO, revision=LORA_SHA, weight_name=LORA_FILE, adapter_name="lightx2v_2",
                       load_into_transformer_2=True)
pipe.set_adapters(["lightx2v", "lightx2v_2"], adapter_weights=[1.0, 1.0])
pipe.fuse_lora(adapter_names=["lightx2v"], lora_scale=3.0, components=["transformer"])
pipe.fuse_lora(adapter_names=["lightx2v_2"], lora_scale=1.0, components=["transformer_2"])
pipe.unload_lora_weights()
quantize_(pipe.text_encoder, Int8WeightOnlyConfig())
if os.environ.get("BERYL_AOTI", "0") == "1":  # FP8 + precompiled ZeroGPU kernels (faster; must match diffusers version)
    quantize_(pipe.transformer, Float8DynamicActivationFloat8WeightConfig())
    quantize_(pipe.transformer_2, Float8DynamicActivationFloat8WeightConfig())
    spaces.aoti_load(module=pipe.transformer, repo_id=AOTI_REPO)
    spaces.aoti_load(module=pipe.transformer_2, repo_id=AOTI_REPO)

WAN_FPS, WAN_MIN_FRAMES, WAN_MAX_FRAMES = 16, 8, 80
NEGATIVE = ("plastic skin, waxy face, airbrushed, CGI render, doll eyes, static pose, frozen, flicker, warped hands, "
            "extra fingers, deformed face, blurry details, oversaturated, overexposed, subtitles, text, watermark, "
            "色调艳丽, 过曝, 静态, 细节模糊不清, 字幕, 最差质量, 低质量, JPEG压缩残留, 多余的手指, 畸形的, 静止不动的画面")


def wan_size(image):
    """Fit the reference into Wan's 480p envelope, multiples of 16."""
    w, h = image.size
    if w == h:
        return image.resize((640, 640), Image.LANCZOS)
    ar = min(max(w / h, 480 / 832), 832 / 480)
    tw, th = (832, round(832 / ar)) if ar > 1 else (round(832 * ar), 832)
    tw, th = (max(480, min(832, round(v / 16) * 16)) for v in (tw, th))
    return ImageOps.fit(image, (tw, th), Image.LANCZOS)


def wan_frames(seconds):
    return 1 + int(np.clip(round(float(seconds) * WAN_FPS), WAN_MIN_FRAMES, WAN_MAX_FRAMES))


def wan_duration(image, prompt, negative, steps, seconds, seed):
    w, h = wan_size(image).size
    factor = wan_frames(seconds) * w * h / (81 * 832 * 624)
    return 10 + int(steps) * 15 * factor ** 1.5


@spaces.GPU(duration=wan_duration, size="xlarge" if os.environ.get("BERYL_AOTI", "0") != "1" else "large")
def wan_generate(image, prompt, negative, steps, seconds, seed):
    image = wan_size(image)
    frames = pipe(image=image, prompt=prompt, negative_prompt=negative or NEGATIVE, height=image.height, width=image.width,
                  num_frames=wan_frames(seconds), guidance_scale=1.0, guidance_scale_2=1.0,
                  num_inference_steps=int(steps), generator=torch.Generator("cuda").manual_seed(int(seed))).frames[0]
    path = tempfile.NamedTemporaryFile(suffix=".mp4", delete=False).name
    export_to_video(frames, path, fps=WAN_FPS)
    return path


# ───────────────────────────── finishing (CPU, no GPU quota) ─────────────────────────────
def finish(src, grain=4, smooth=False):
    """Film grain + optional motion-interpolated 24 fps + high-quality H.264. Keeps any audio."""
    out = tempfile.NamedTemporaryFile(suffix=".mp4", delete=False).name
    vf = []
    if smooth:
        vf.append("minterpolate=fps=24:mi_mode=mci:mc_mode=aobmc:vsbmc=1")
    if grain:
        vf.append(f"noise=alls={int(grain)}:allf=t")
    vf.append("format=yuv420p")
    subprocess.run([FFMPEG, "-y", "-i", src, "-vf", ",".join(vf), "-c:v", "libx264", "-crf", "15", "-preset", "medium",
                    "-c:a", "copy", "-movflags", "+faststart", out], check=True, capture_output=True)
    return out


def last_frame(video):
    png = tempfile.NamedTemporaryFile(suffix=".png", delete=False).name
    subprocess.run([FFMPEG, "-y", "-sseof", "-0.2", "-i", video, "-frames:v", "1", "-update", "1", png],
                   check=True, capture_output=True)
    return png


def vault_save(clip_id, video, png, meta):
    if not api:
        return
    meta_path = tempfile.NamedTemporaryFile(suffix=".json", delete=False, mode="w").name
    json.dump(meta, open(meta_path, "w"), indent=2)
    for src, dst in [(video, f"outputs/{clip_id}.mp4"), (png, f"outputs/{clip_id}.png"), (meta_path, f"outputs/{clip_id}.json")]:
        api.upload_file(path_or_fileobj=src, path_in_repo=dst, repo_id=VAULT, repo_type="dataset",
                        commit_message=f"beryl {meta.get('engine')} {clip_id}")


def new_id():
    return time.strftime("%Y%m%d-%H%M%S") + "-" + uuid.uuid4().hex[:6]


# ───────────────────────────── FLAGSHIP engine: Kandinsky 6 Pro job ─────────────────────────────
def flagship_render(prompt, image_path, ratio, seed, audio, upscale, enhance, grain):
    """Generator: yields status strings, finally returns (video, png, meta)."""
    if not api:
        raise gr.Error("FLAGSHIP renders launch from Kizzy Builder with your hf login. "
                       "Use the 💎 FLAGSHIP toggle there, or turn FLAGSHIP MODE off here for Standard.")
    clip_id = new_id()
    args = ["--id", clip_id, "--vault", VAULT, "--ratio", ratio, "--seed", str(int(seed)), "--audio", str(int(audio)),
            "--upscale", str(int(upscale)), "--enhance", str(int(enhance)), "--grain", str(int(grain))]
    if image_path:
        api.upload_file(path_or_fileobj=image_path, path_in_repo=f"inputs/{clip_id}.png", repo_id=VAULT, repo_type="dataset")
        args += ["--image", f"inputs/{clip_id}.png"]
    job = api.run_uv_job(JOB_SCRIPT, script_args=args, env={"BERYL_PROMPT": prompt}, flavor=FLAGSHIP_FLAVOR,
                         timeout="45m", secrets={"HF_TOKEN": TOKEN}, labels={"app": "beryl-vanity", "clip": clip_id})
    started, rate = time.time(), PRICE_PER_HOUR.get(FLAGSHIP_FLAVOR, 5.0)
    while True:
        stage = str(api.inspect_job(job_id=job.id).status.stage).split(".")[-1].upper()
        mins = (time.time() - started) / 60
        yield f"◆ FLAGSHIP · {FLAGSHIP_FLAVOR} · {stage.lower()} · {mins:.1f} min · ≈ ${mins * rate / 60:.2f}"
        if stage == "COMPLETED":
            break
        if stage in ("ERROR", "CANCELED", "CANCELLED", "DELETED"):
            raise gr.Error(f"Flagship job {job.id} ended: {stage}. Open huggingface.co/jobs to read its logs.")
        time.sleep(8)
    video = hf_hub_download(VAULT, f"outputs/{clip_id}.mp4", repo_type="dataset", token=TOKEN)
    png = hf_hub_download(VAULT, f"outputs/{clip_id}.png", repo_type="dataset", token=TOKEN)
    meta = json.load(open(hf_hub_download(VAULT, f"outputs/{clip_id}.json", repo_type="dataset", token=TOKEN)))
    meta["cost_usd_est"] = round((time.time() - started) / 3600 * rate, 3)
    return video, png, meta


# ───────────────────────────── main create handler ─────────────────────────────
# Human realism preset for Wan (Standard): motion direction only, since the picture already fixes the looks.
# Off for one render: start the prompt with "raw:". Off for the Space: variable BERYL_HUMAN_PRESET=0.
HUMAN_PRESET = os.environ.get("BERYL_HUMAN_PRESET", "1") == "1"
HUMAN_MOTION = ("Natural human motion: subtle breathing, soft irregular blinks, small weight shifts, the eyes lead each head turn, "
                "facial expression changes gradually, hair and fabric settle with the movement. Realistic skin texture, soft natural light, "
                "steady 35mm film camera unless the shot says otherwise.")


def human_direction(prompt):
    """Returns (prompt for Wan, preset applied)."""
    if prompt.lower().startswith("raw:"):
        return prompt[4:].strip(), False
    if not HUMAN_PRESET:
        return prompt, False
    return prompt.rstrip(". ") + ". " + HUMAN_MOTION, True


def create(image, prompt, flagship, ratio, seconds, seed, randomize, negative, steps, audio, upscale, enhance, grain, smooth):
    prompt = clean_text(prompt)
    if not prompt:
        raise gr.Error("Describe your shot first.")
    negative = clean_text(negative, 2000)
    ratio = ratio if ratio in RATIOS else "16:9"
    seconds = clamp(seconds, 1.0, 5.0, 5.0)
    steps = clamp(steps, 4, 8, 6)
    grain = clamp(grain, 0, 12, 4)
    seed = random.randint(0, MAX_SEED) if randomize else clamp(seed, 0, MAX_SEED, 42)
    if flagship:
        gen = flagship_render(prompt, image, ratio, seed, audio, upscale, enhance, grain)
        try:
            while True:
                yield next(gen), gr.update(), gr.update(), seed
        except StopIteration as done:
            video, png, meta = done.value
        yield (f"◆ FLAGSHIP done · {meta['size'][0]}×{meta['size'][1]} · audio {'on' if meta['audio'] else 'off'} · "
               f"≈ ${meta['cost_usd_est']:.2f} · saved to vault", video, png, seed)
        return
    if image is None:
        raise gr.Error("Standard (Wan 2.2) animates a reference image: add one, or switch FLAGSHIP MODE on for text-to-video with sound.")
    yield "● STANDARD · Wan 2.2 14B · rendering on ZeroGPU…", gr.update(), gr.update(), seed
    prompt, preset = human_direction(prompt)
    if preset:
        steps, smooth = max(int(steps), 8), True  # more detail passes, and 16 -> 24 fps for smoother movement
    raw = wan_generate(ImageOps.exif_transpose(Image.open(image)).convert("RGB"), prompt, negative, steps, seconds, seed)
    video = finish(raw, grain=grain, smooth=smooth)
    png = last_frame(video)
    clip_id = new_id()
    try:
        vault_save(clip_id, video, png, {"id": clip_id, "engine": "standard", "model": WAN_ID, "prompt": prompt,
                                          "seed": seed, "steps": int(steps), "seconds": float(seconds), "human_preset": preset})
        saved = "saved to vault" if api else "not saved (add HF_TOKEN secret)"
    except Exception as e:  # never lose the render over a storage hiccup
        saved = f"vault save failed: {e}"
    yield f"● STANDARD done · free ZeroGPU quota · {saved}", video, png, seed


# ───────────────────────────── assets + script studio ─────────────────────────────
def list_assets():
    if not api:
        return [], {}
    files = sorted((f for f in api.list_repo_files(VAULT, repo_type="dataset") if f.startswith("outputs/") and f.endswith(".png")),
                   reverse=True)[:36]
    items, index = [], {}
    for i, f in enumerate(files):
        local = hf_hub_download(VAULT, f, repo_type="dataset", token=TOKEN)
        clip = f[len("outputs/"):-4]
        items.append((local, clip))
        index[i] = clip
    return items, index


def open_asset(index, evt: gr.SelectData):
    clip = index.get(evt.index) if isinstance(index, dict) else None
    clip = clip or index.get(str(evt.index))
    if not clip:
        return gr.update(), "Pick a clip."
    video = hf_hub_download(VAULT, f"outputs/{clip}.mp4", repo_type="dataset", token=TOKEN)
    try:
        meta = json.load(open(hf_hub_download(VAULT, f"outputs/{clip}.json", repo_type="dataset", token=TOKEN)))
    except Exception:
        meta = {}
    return video, f"**{clip}** · {meta.get('engine', '?')} · seed {meta.get('seed', '?')}\n\n{meta.get('prompt', '')}"


def split_script(script):
    blocks = [b.strip() for b in (script or "").replace("\r", "").split("\n\n") if b.strip()]
    return [[i + 1, b] for i, b in enumerate(blocks[:12])]


SAFE_ROOTS = tuple(os.path.realpath(d) for d in {tempfile.gettempdir(), os.environ.get("GRADIO_TEMP_DIR", "/tmp/gradio")})


def stitch_paths(paths):
    paths = [os.path.realpath(str(p)) for p in (paths or [])][:24]
    if not paths:
        raise gr.Error("Nothing to stitch.")
    for p in paths:
        if not (p.startswith(SAFE_ROOTS) and p.lower().endswith(".mp4") and os.path.isfile(p)):
            raise gr.Error("Stitch only accepts uploaded or rendered .mp4 files.")
    listing = tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False)
    listing.write("".join("file '" + p.replace("'", "'\\''") + "'\n" for p in paths))
    listing.close()
    out = tempfile.NamedTemporaryFile(suffix=".mp4", delete=False).name
    subprocess.run([FFMPEG, "-y", "-protocol_whitelist", "file", "-f", "concat", "-safe", "0", "-i", listing.name, "-c:v", "libx264", "-crf", "15",
                    "-c:a", "aac", "-movflags", "+faststart", out], check=True, capture_output=True)
    return out


def render_script(shots, image, flagship, ratio, seed, audio, upscale, grain):
    rows = shots.values.tolist() if hasattr(shots, "values") else (shots or [])
    prompts = [str(r[1]).strip() for r in rows if len(r) > 1 and str(r[1]).strip()]
    if not prompts:
        raise gr.Error("Split a script into shots first.")
    parts, ref = [], image
    for n, shot in enumerate(prompts, 1):
        status = None
        for status, video, png, _ in create(ref, shot, flagship, ratio, 5, int(seed) + n, False, "", 6, audio,
                                             upscale, ENHANCE, grain, False):
            yield f"Shot {n}/{len(prompts)} · {status}", gr.update()
        parts.append(video)
        ref = png if not flagship else image  # Standard chains last frames; Flagship keeps one identity reference
    yield f"✓ {len(parts)} shots stitched", stitch_paths(parts)


# ───────────────────────────── IDE-compatible API (Kizzy Builder) ─────────────────────────────
def api_generate(image, prompt, negative, ratio, seconds, steps, seed):
    """Same signature as the old Kizzy video Space. Image → Standard (free). Text only → Flagship if allowed."""
    seed = int(seed) if int(seed) >= 0 else random.randrange(MAX_SEED)
    flagship = image is None
    if flagship and not ALLOW_PAID_API:
        raise gr.Error("Text-only calls use paid FLAGSHIP renders. Set BERYL_ALLOW_PAID_API=1 on the Space to allow it.")
    r = float(ratio or 1.0)
    ratio_label = "16:9" if r > 1.2 else ("9:16" if r < 0.83 else "1:1")
    video = png = None
    for _, video, png, _ in create(image, prompt, flagship, ratio_label, seconds, seed, False, negative,
                                   min(max(int(steps), 4), 8), True, True, ENHANCE, 4, False):
        pass
    return video, png, seed


def api_beryl(image, prompt, flagship, ratio, seconds, seed, negative, steps, audio, upscale, grain):
    video = png = None
    for _, video, png, seed in create(image, prompt, bool(flagship), ratio, seconds, seed, int(seed) < 0, negative,
                                      steps, audio, upscale, ENHANCE, grain, False):
        pass
    return video, png, seed


# ───────────────────────────── UI ─────────────────────────────
CSS = """
:root, .dark { --beryl:#5fe3c0; --beryl-2:#2bb594; --gold:#e8c26a; --bg:#0d0e10; --panel:#17181b; --line:#26282d; }
body, .gradio-container { background: var(--bg) !important; }
.gradio-container { max-width: 1480px !important; }
#side { background: var(--panel); border:1px solid var(--line); border-radius:18px; padding:18px 14px; min-height: 86vh; }
#brand h1 { font-family: 'Playfair Display', Georgia, serif; font-style: italic; font-weight:700; font-size: 30px;
            letter-spacing:.5px; margin:0; background: linear-gradient(90deg,#9ff5dc,#5fe3c0,#e8c26a);
            -webkit-background-clip:text; color:transparent; }
#brand p { color:#8a8f98; font-size:12px; margin:2px 0 0; letter-spacing:2px; text-transform:uppercase; }
#nav label { border-radius:10px !important; }
#hero h2 { text-align:center; font-weight:400; font-size:30px; color:#eceef1; margin: 26px 0 18px; }
#composer { background: var(--panel); border:1px solid var(--line); border-radius:22px; padding:14px; }
#composer textarea { background: transparent !important; border:none !important; font-size:16px; }
#chips { gap:8px; align-items:center; }
#flag { border:1px solid var(--gold) !important; border-radius:999px !important; padding:4px 12px !important; }
#flag label span { color: var(--gold) !important; font-weight:700; letter-spacing:1px; }
#go { border-radius:999px !important; min-width:56px !important; background: linear-gradient(135deg,#9ff5dc,#2bb594) !important;
      color:#05211a !important; font-weight:800; }
#status { color:#9aa0a8; font-size:13px; text-align:center; }
#assets { background: var(--panel); border:1px solid var(--line); border-radius:18px; padding:12px; }
"""
HEAD = '<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@1,700&display=swap" rel="stylesheet">'
THEME = gr.themes.Base(primary_hue="emerald", neutral_hue="zinc", font=[gr.themes.GoogleFont("Inter"), "sans-serif"])

with gr.Blocks(title="Beryl Vanity") as demo:
    asset_index = gr.State({})
    with gr.Row(equal_height=False):
        # ── sidebar
        with gr.Column(scale=1, min_width=200, elem_id="side"):
            gr.HTML('<div id="brand"><h1>Beryl Vanity</h1><p>private diffusion studio</p></div>')
            nav = gr.Radio(["Create", "Script Studio", "Assets"], value="Create", show_label=False, elem_id="nav")
            gr.Markdown(f"<small>Standard · Wan 2.2 14B · ZeroGPU<br>Flagship · Kandinsky 6 Pro · {FLAGSHIP_FLAVOR}<br>"
                        f"Vault · `{VAULT}`</small>")
        # ── main
        with gr.Column(scale=5):
            with gr.Group(visible=True) as page_create:
                gr.HTML('<div id="hero"><h2>What are we creating today?</h2></div>')
                with gr.Column(elem_id="composer"):
                    with gr.Row():
                        ref = gr.Image(type="filepath", label="Reference", height=150, scale=1, sources=["upload", "clipboard"])
                        prompt = gr.Textbox(show_label=False, lines=5, scale=4,
                                            placeholder="Describe your shot: subject, action, camera, light. Add `Audio:` for sound (Flagship).")
                    with gr.Row(elem_id="chips"):
                        flagship = gr.Checkbox(label="FLAGSHIP MODE", value=api is not None, elem_id="flag", scale=0, min_width=180)
                        ratio = gr.Dropdown(["16:9", "9:16", "1:1"], value="16:9", show_label=False, scale=0, min_width=90)
                        seconds = gr.Slider(1, 5, value=5, step=0.5, label="Seconds", scale=1)
                        seed = gr.Number(value=42, label="Seed", precision=0, scale=0, min_width=110)
                        randomize = gr.Checkbox(label="🎲", value=True, scale=0, min_width=60)
                        go = gr.Button("↑", elem_id="go", scale=0)
                    with gr.Accordion("Advanced", open=False):
                        with gr.Row():
                            audio = gr.Checkbox(label="Audio (Flagship)", value=True)
                            upscale = gr.Checkbox(label="1080p super-res (Flagship)", value=True)
                            enhance = gr.Checkbox(label="Prompt enhance (Flagship, rewrites your prompt)", value=ENHANCE)
                            smooth = gr.Checkbox(label="Smooth to 24 fps (Standard)", value=False)
                        with gr.Row():
                            steps = gr.Slider(4, 8, value=6, step=1, label="Steps (Standard)")
                            grain = gr.Slider(0, 12, value=4, step=1, label="Film grain")
                        negative = gr.Textbox(label="Negative (Standard)", value=NEGATIVE, lines=2)
                status = gr.Markdown("Flagship = Kandinsky 6 Pro, max realism + sound (paid per minute). "
                                     "Off = Wan 2.2 Standard (free quota, needs a reference image).", elem_id="status")
                with gr.Row():
                    out_video = gr.Video(label="Render", autoplay=True, height=520, scale=3)
                    out_last = gr.Image(label="Last frame → next shot", type="filepath", height=260, scale=1)
            with gr.Group(visible=False) as page_script:
                gr.HTML('<div id="hero"><h2>Script Studio</h2></div>')
                script = gr.Textbox(lines=10, label="Script (one shot per paragraph, ≤ 5 s each)")
                with gr.Row():
                    split_btn = gr.Button("Split into shots")
                    render_btn = gr.Button("Render all shots", variant="primary")
                shots = gr.Dataframe(headers=["#", "Shot prompt"], datatype=["number", "str"], interactive=True, wrap=True)
                script_status = gr.Markdown()
                film = gr.Video(label="Stitched film", height=480)
            with gr.Group(visible=False) as page_assets:
                gr.HTML('<div id="hero"><h2>Assets</h2></div>')
                refresh = gr.Button("Refresh vault")
                gallery = gr.Gallery(columns=4, height=520, allow_preview=False, show_label=False)
                with gr.Row():
                    asset_video = gr.Video(height=420, scale=3)
                    asset_info = gr.Markdown()

    nav.change(lambda p: [gr.update(visible=p == n) for n in ("Create", "Script Studio", "Assets")], nav,
               [page_create, page_script, page_assets], api_name=False)
    go.click(create, [ref, prompt, flagship, ratio, seconds, seed, randomize, negative, steps, audio, upscale, enhance,
                      grain, smooth], [status, out_video, out_last, seed], api_name=False)
    split_btn.click(split_script, script, shots, api_name=False)
    render_btn.click(render_script, [shots, ref, flagship, ratio, seed, audio, upscale, grain], [script_status, film],
                     api_name=False)
    refresh.click(list_assets, None, [gallery, asset_index], api_name=False)
    gallery.select(open_asset, asset_index, [asset_video, asset_info], api_name=False)

    # Hidden API surface for the Kizzy Builder IDE.
    with gr.Row(visible=False):
        a_img = gr.Image(type="filepath")
        a_prompt, a_neg = gr.Textbox(), gr.Textbox()
        a_ratio, a_secs, a_steps, a_seed = gr.Number(), gr.Number(), gr.Number(), gr.Number()
        a_flag, a_audio, a_up = gr.Checkbox(), gr.Checkbox(), gr.Checkbox()
        a_label, a_grain = gr.Textbox(), gr.Number()
        a_video, a_last, a_used = gr.Video(), gr.Image(type="filepath"), gr.Number()
        a_files = gr.File(file_count="multiple")
        a_out = gr.Video()
        b1, b2, b3 = gr.Button(), gr.Button(), gr.Button()
    b1.click(api_generate, [a_img, a_prompt, a_neg, a_ratio, a_secs, a_steps, a_seed], [a_video, a_last, a_used],
             api_name="generate")
    b2.click(api_beryl, [a_img, a_prompt, a_flag, a_label, a_secs, a_seed, a_neg, a_steps, a_audio, a_up, a_grain],
             [a_video, a_last, a_used], api_name="beryl")
    b3.click(lambda files: stitch_paths([f if isinstance(f, str) else f.name for f in files]), a_files, a_out,
             api_name="stitch")

if __name__ == "__main__":
    demo.queue(default_concurrency_limit=2).launch(css=CSS, theme=THEME, head=HEAD, ssr_mode=False)
