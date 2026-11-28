# /// script
# requires-python = ">=3.11"
# dependencies = [
#   "diffusers==0.43.0",
#   "transformers==5.24.1",
#   "accelerate==1.16.0",
#   "safetensors==0.8.0",
#   "huggingface_hub==2.5.0",
#   "torch==2.15.0",
#   "torchvision==0.29.2",
#   "av==19.0.2",
#   "imageio-ffmpeg==0.8.1",
#   "sentencepiece==0.2.3",
#   "pillow==13.0.0",
# ]
# ///
"""Beryl Vanity FLAGSHIP render: Kandinsky 6.0 Pro (distilled, 10 steps) + VSR 2.0 (2 steps) -> 1080p with 44 kHz audio.

Runs as a Hugging Face Job (default flavor h200). Reads the optional reference image from the vault
dataset and writes outputs/<id>.mp4, .png (last frame) and .json (timings) back to it.
"""
import argparse
import gc
import json
import os
import subprocess
import tempfile
import time

os.environ.setdefault("HF_XET_HIGH_PERFORMANCE", "1")

import imageio_ffmpeg
import numpy as np
import torch
from huggingface_hub import HfApi, hf_hub_download, snapshot_download
from PIL import Image

PRO = ("kandinskylab/Kandinsky-6.0-Pro-distill-5s-Diffusers", "80d5e6c7f646c5f512b684e2da0765618d805894")
VSR = ("kandinskylab/Kandinsky-6.0-VSR-2.0-distilled2steps-Diffusers", "97dec7ebe8b617aecbaac1938d265c7b6cdb35a3")
SKIP = ["assets/*", "*.bin", "*.pt", "*.pth", "*.ckpt", "*.pkl", "*.mp4", "*.webp"]
SIZES = {"16:9": (480, 864), "9:16": (864, 480), "1:1": (640, 640)}          # (height, width)
FINAL = {"16:9": (1920, 1080), "9:16": (1080, 1920), "1:1": (1440, 1440)}   # (width, height)
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()


def to_pil(frames):
    if isinstance(frames, np.ndarray) or torch.is_tensor(frames):
        arr = frames.cpu().numpy() if torch.is_tensor(frames) else frames
        if arr.dtype != np.uint8:
            arr = (np.clip(arr, 0, 1) * 255).round().astype(np.uint8)
        return [Image.fromarray(f) for f in arr]
    return list(frames)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--id", required=True)
    ap.add_argument("--vault", required=True)
    # Long prompts go through the BERYL_PROMPT env var (the jobs client stats every arg as a path).
    ap.add_argument("--prompt", default=os.environ.get("BERYL_PROMPT", ""))
    ap.add_argument("--ratio", default="16:9")
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--image", default="")
    ap.add_argument("--audio", type=int, default=1)
    ap.add_argument("--upscale", type=int, default=1)
    ap.add_argument("--offload", type=int, default=0)  # small cards: keep idle parts in system memory
    ap.add_argument("--enhance", type=int, default=1)
    ap.add_argument("--grain", type=int, default=4)
    a = ap.parse_args()
    # Validate everything that reaches the GPU job.
    import re
    if not re.fullmatch(r"[0-9]{8}-[0-9]{6}-[0-9a-f]{6}|test[0-9]{3}", a.id):
        raise SystemExit("bad --id")
    if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", a.vault):
        raise SystemExit("bad --vault")
    if a.image and not re.fullmatch(r"inputs/[0-9]{8}-[0-9]{6}-[0-9a-f]{6}\.png", a.image):
        raise SystemExit("bad --image")
    a.ratio = a.ratio if a.ratio in SIZES else "16:9"
    a.grain = min(max(a.grain, 0), 12)
    a.prompt = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", a.prompt).strip()[:4000]
    if not a.prompt:
        raise SystemExit("empty prompt")

    from diffusers import Kandinsky6SRPipeline, Kandinsky6TI2VAPipeline
    from diffusers.utils import encode_video

    api = HfApi()
    t = {"start": time.time()}
    work = tempfile.mkdtemp()
    height, width = SIZES.get(a.ratio, SIZES["16:9"])

    pro_dir = snapshot_download(PRO[0], revision=PRO[1], ignore_patterns=SKIP)
    vsr_dir = snapshot_download(VSR[0], revision=VSR[1], ignore_patterns=SKIP) if a.upscale else None
    t["download"] = time.time()

    pipe = Kandinsky6TI2VAPipeline.from_pretrained(pro_dir, torch_dtype=torch.bfloat16, use_safetensors=True)
    if a.offload:
        pipe.enable_model_cpu_offload()
    else:
        pipe.to("cuda")
    sample_rate = pipe.audio_sample_rate
    kwargs = dict(prompt=a.prompt, height=height, width=width, num_frames=121, num_inference_steps=10,
                  guidance_scale=1.0, generator=torch.Generator("cuda").manual_seed(a.seed))
    if a.image:
        ref = hf_hub_download(a.vault, a.image, repo_type="dataset")
        kwargs["image"] = Image.open(ref).convert("RGB")
    if not a.audio:
        kwargs["sample_audio"] = False
    if a.enhance:
        kwargs["expand_prompts"] = True
    t["load"] = time.time()
    out = pipe(**kwargs)
    frames = to_pil(out.frames[0])
    audio = out.audio[0][None] if a.audio and getattr(out, "audio", None) is not None else None
    t["generate"] = time.time()
    del pipe, out
    gc.collect()
    torch.cuda.empty_cache()

    if a.upscale:
        torch._inductor.config.max_autotune = True  # required by the SR card for flex-attention tiles
        sr = Kandinsky6SRPipeline.from_pretrained(vsr_dir, torch_dtype=torch.bfloat16, use_safetensors=True).to("cuda")
        sr.transformer.set_attention_backend("flex")
        sr.transformer.compile_repeated_blocks(fullgraph=True)
        frames = to_pil(sr(video=frames, resolution_scale=2.25, num_inference_steps=2,
                           generator=torch.Generator("cuda").manual_seed(a.seed)).frames[0])
        del sr
        torch.cuda.empty_cache()
    t["upscale"] = time.time()

    raw = os.path.join(work, "raw.mp4")
    if audio is not None:
        encode_video(frames, fps=24, output_path=raw, audio=audio, audio_sample_rate=sample_rate)
    else:
        encode_video(frames, fps=24, output_path=raw)

    fw, fh = FINAL.get(a.ratio, FINAL["16:9"]) if a.upscale else (width, height)
    vf = (f"scale={fw}:{fh}:force_original_aspect_ratio=increase:flags=lanczos,crop={fw}:{fh}"
          + (f",noise=alls={a.grain}:allf=t" if a.grain > 0 else "") + ",format=yuv420p")
    final = os.path.join(work, "beryl.mp4")
    subprocess.run([FFMPEG, "-y", "-i", raw, "-vf", vf, "-c:v", "libx264", "-crf", "14", "-preset", "slow",
                    "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", final], check=True)
    last = os.path.join(work, "last.png")
    frames[-1].save(last)
    t["finish"] = time.time()

    meta = {"id": a.id, "engine": "flagship", "model": PRO[0], "sha": PRO[1], "vsr": VSR[0] if a.upscale else None,
            "prompt": a.prompt, "ratio": a.ratio, "seed": a.seed, "size": [fw, fh], "audio": bool(audio is not None),
            "seconds": {k: round(v - t["start"], 1) for k, v in t.items() if k != "start"}}
    meta_path = os.path.join(work, "meta.json")
    json.dump(meta, open(meta_path, "w"), indent=2)
    for src, dst in [(final, f"outputs/{a.id}.mp4"), (last, f"outputs/{a.id}.png"), (meta_path, f"outputs/{a.id}.json")]:
        api.upload_file(path_or_fileobj=src, path_in_repo=dst, repo_id=a.vault, repo_type="dataset",
                        commit_message=f"beryl flagship {a.id}")
    print("BERYL_DONE", json.dumps(meta))


if __name__ == "__main__":
    main()
