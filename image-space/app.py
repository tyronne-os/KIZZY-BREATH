import random
import tempfile
import time

import gradio as gr
import spaces
import torch
from diffusers import FluxPipeline

MODEL = "black-forest-labs/FLUX.1-schnell"

pipe = FluxPipeline.from_pretrained(MODEL, torch_dtype=torch.bfloat16)
pipe.to("cuda")


def side(value):
    """Keep each side in range and a multiple of 16."""
    return min(max(int(value), 256), 1344) // 16 * 16


@spaces.GPU(duration=40)
def generate(prompt, width, height, steps, seed):
    seed = int(seed) if int(seed) >= 0 else random.randrange(2**31)
    start = time.time()
    picture = pipe(prompt=prompt, width=side(width), height=side(height),
                   num_inference_steps=min(max(int(steps), 1), 8), guidance_scale=0.0,
                   max_sequence_length=256,
                   generator=torch.Generator("cpu").manual_seed(seed)).images[0]
    took = round(time.time() - start, 1)
    out = tempfile.NamedTemporaryFile(suffix=".png", delete=False).name
    picture.save(out)
    return out, seed, took


with gr.Blocks(title="Storyville Images") as demo:
    prompt = gr.Textbox(label="Prompt")
    width = gr.Number(value=1024, precision=0, label="Width")
    height = gr.Number(value=1024, precision=0, label="Height")
    steps = gr.Slider(1, 8, value=4, step=1, label="Steps")
    seed = gr.Number(value=-1, precision=0, label="Seed (-1 = random)")
    picture = gr.Image(type="filepath", label="Picture")
    used = gr.Number(label="Seed used", precision=0)
    took = gr.Number(label="GPU seconds")
    gr.Button("Generate").click(generate, [prompt, width, height, steps, seed],
                                [picture, used, took], api_name="generate")

demo.queue().launch()
