"""Beryl Lite: Kandinsky 6.0 Lite (3B, 10 steps) on free ZeroGPU. Text or image -> 5 s video with synced sound."""
import random
import re
import tempfile
import time

import spaces  # must be imported before torch on ZeroGPU
import torch
import gradio as gr
from diffusers import Kandinsky6TI2VAPipeline
from diffusers.utils import encode_video
from PIL import Image, ImageOps

MODEL, SHA = "kandinskylab/Kandinsky-6.0-Lite-distill-5s-Diffusers", "4c487e8b4aeeb9059e5a77905aa2ddb59ec28f81"
SIZES = {"16:9": (480, 864), "9:16": (864, 480), "1:1": (640, 640)}  # (height, width)
CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
Image.MAX_IMAGE_PIXELS = 40_000_000

pipe = Kandinsky6TI2VAPipeline.from_pretrained(MODEL, revision=SHA, torch_dtype=torch.bfloat16, use_safetensors=True)
pipe.to("cuda")


@spaces.GPU(duration=150, size="xlarge")
def generate(prompt, image, ratio, seed):
    """Prompts go to the model word for word (no rewriting)."""
    prompt = CONTROL.sub("", str(prompt or "")).strip()[:4000]
    if not prompt:
        raise gr.Error("Describe your shot first.")
    ratio = ratio if ratio in SIZES else "16:9"
    height, width = SIZES[ratio]
    seed = int(seed) if seed is not None and int(seed) >= 0 else random.randrange(2**31 - 1)
    kwargs = dict(prompt=prompt, height=height, width=width, num_frames=121, num_inference_steps=10,
                  guidance_scale=1.0, generator=torch.Generator("cuda").manual_seed(seed))
    if image:
        kwargs["image"] = ImageOps.exif_transpose(Image.open(image)).convert("RGB")
    start = time.time()
    out = pipe(**kwargs)
    path = tempfile.NamedTemporaryFile(suffix=".mp4", delete=False).name
    encode_video(out.frames[0], fps=24, output_path=path, audio=out.audio[0][None], audio_sample_rate=pipe.audio_sample_rate)
    return path, seed, round(time.time() - start, 1)


with gr.Blocks(title="Beryl Lite") as demo:
    gr.Markdown("## Beryl Lite\nKandinsky 6 Lite · video with sound · free ZeroGPU. Add `Audio:` to describe the sound.")
    with gr.Row():
        with gr.Column():
            prompt = gr.Textbox(label="Shot prompt", lines=5)
            image = gr.Image(type="filepath", label="Reference picture (optional)")
            ratio = gr.Radio(list(SIZES), value="16:9", label="Ratio")
            seed = gr.Number(value=-1, precision=0, label="Seed (-1 = random)")
            go = gr.Button("Render · free", variant="primary")
        with gr.Column():
            video = gr.Video(label="Clip", autoplay=True)
            used = gr.Number(label="Seed used", precision=0)
            took = gr.Number(label="GPU seconds")
    go.click(generate, [prompt, image, ratio, seed], [video, used, took], api_name="generate")

demo.queue().launch()
