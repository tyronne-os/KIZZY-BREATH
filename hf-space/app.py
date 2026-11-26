import random
import subprocess
import tempfile

import gradio as gr
import imageio_ffmpeg
import spaces
import torch
from diffusers import AutoencoderKLWan, WanImageToVideoPipeline, WanPipeline
from diffusers.utils import export_to_video
from PIL import Image, ImageOps

MODEL = "Wan-AI/Wan2.2-TI2V-5B-Diffusers"
FPS = 24

vae = AutoencoderKLWan.from_pretrained(MODEL, subfolder="vae", torch_dtype=torch.float32)
t2v = WanPipeline.from_pretrained(MODEL, vae=vae, torch_dtype=torch.bfloat16)
t2v.to("cuda")
# Same weights, second front end for animating a reference picture.
i2v = WanImageToVideoPipeline(
    tokenizer=t2v.tokenizer, text_encoder=t2v.text_encoder, vae=t2v.vae,
    scheduler=t2v.scheduler, transformer=t2v.transformer, expand_timesteps=True,
)


def size_for(ratio):
    """Roughly 480p area at the requested aspect ratio, in multiples of 32."""
    ratio = min(max(ratio, 0.5), 2.0)
    area = 832 * 480
    width = int(round((area * ratio) ** 0.5 / 32)) * 32
    height = int(round((area / ratio) ** 0.5 / 32)) * 32
    return width, height


def gpu_seconds(image, prompt, negative, ratio, seconds, steps, seed):
    return int(min(240, 45 + float(seconds) * int(steps) * 0.9))


@spaces.GPU(duration=gpu_seconds)
def generate(image, prompt, negative, ratio, seconds, steps, seed):
    seconds = min(max(float(seconds), 1.0), 5.0)
    frames = int(seconds * FPS) // 4 * 4 + 1
    seed = int(seed) if int(seed) >= 0 else random.randrange(2**31)
    args = dict(prompt=prompt, negative_prompt=negative or None, num_frames=frames,
                num_inference_steps=int(steps), guidance_scale=5.0,
                generator=torch.Generator("cuda").manual_seed(seed))
    if image:
        picture = ImageOps.exif_transpose(Image.open(image)).convert("RGB")
        width, height = size_for(picture.width / picture.height)
        picture = ImageOps.fit(picture, (width, height))
        result = i2v(image=picture, width=width, height=height, output_type="pil", **args)
    else:
        width, height = size_for(float(ratio))
        result = t2v(width=width, height=height, output_type="pil", **args)
    clip = result.frames[0]
    video = tempfile.NamedTemporaryFile(suffix=".mp4", delete=False).name
    last = tempfile.NamedTemporaryFile(suffix=".png", delete=False).name
    export_to_video(clip, video, fps=FPS)
    clip[-1].save(last)
    return video, last, seed


def stitch(files):
    """Join finished parts into one MP4 (CPU only, costs no GPU quota)."""
    listing = tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False)
    listing.write("".join(f"file '{f}'\n" for f in files))
    listing.close()
    out = tempfile.NamedTemporaryFile(suffix=".mp4", delete=False).name
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-f", "concat", "-safe", "0",
                    "-i", listing.name, "-c", "copy", out], check=True)
    return out


with gr.Blocks(title="Kizzy Video") as demo:
    image = gr.Image(type="filepath", label="Reference picture (optional)")
    prompt = gr.Textbox(label="Prompt")
    negative = gr.Textbox(label="Negative prompt")
    ratio = gr.Number(value=1.0, label="Width / height (used without a picture)")
    seconds = gr.Slider(1, 5, value=5, step=0.5, label="Seconds")
    steps = gr.Slider(10, 50, value=30, step=1, label="Steps")
    seed = gr.Number(value=-1, precision=0, label="Seed (-1 = random)")
    video = gr.Video(label="Clip")
    last = gr.Image(type="filepath", label="Last frame")
    used = gr.Number(label="Seed used", precision=0)
    gr.Button("Generate").click(generate, [image, prompt, negative, ratio, seconds, steps, seed],
                                [video, last, used], api_name="generate")
    parts = gr.File(file_count="multiple", type="filepath", label="Parts")
    joined = gr.Video(label="Joined")
    gr.Button("Stitch").click(stitch, parts, joined, api_name="stitch")

demo.queue().launch()
