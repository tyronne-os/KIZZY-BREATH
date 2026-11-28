"""HOLLA's voice server: Qwen3-TTS on our own GPU (Apache 2.0 models), reached only through the SSH tunnel.
Three ways to make speech: design a voice from a description, copy a voice from a sample, or a ready-made speaker.
One model is held in memory at a time; changing way takes a moment. Nothing is stored here."""
import base64
import gc
import io
import tempfile
import threading

import soundfile as sf
import torch
from fastapi import FastAPI, HTTPException, Response
from pydantic import BaseModel
from huggingface_hub import snapshot_download
from qwen_tts import Qwen3TTSModel

MODELS = {
    "design": "Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign",
    "clone": "Qwen/Qwen3-TTS-12Hz-1.7B-Base",
    "ready": "Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice",
}
for repo in MODELS.values():  # fetched once at start, so choosing a way never waits on a download
    snapshot_download(repo, token=False)

app = FastAPI()
LOCK = threading.Lock()
HELD = {"kind": None, "model": None}


def model(kind):
    if HELD["kind"] != kind:
        HELD.update(kind=None, model=None)
        gc.collect()
        torch.cuda.empty_cache()
        HELD["model"] = Qwen3TTSModel.from_pretrained(MODELS[kind], device_map="cuda:0", dtype=torch.bfloat16, attn_implementation="sdpa")
        HELD["kind"] = kind
    return HELD["model"]


class Say(BaseModel):
    kind: str
    text: str
    language: str = "English"
    instruct: str = ""
    speaker: str = "Ryan"
    ref: str = ""
    ref_text: str = ""


@app.get("/health")
def health():
    return {"ready": True, "holding": HELD["kind"]}


@app.post("/say")
def say(q: Say):
    if q.kind not in MODELS or not q.text.strip():
        raise HTTPException(400, "say what, and which way?")
    with LOCK:
        m = model(q.kind)
        if q.kind == "design":
            wavs, rate = m.generate_voice_design(text=q.text[:3000], language=q.language, instruct=q.instruct[:600] or "A warm, natural adult voice.")
        elif q.kind == "ready":
            wavs, rate = m.generate_custom_voice(text=q.text[:3000], language=q.language, speaker=q.speaker, instruct=q.instruct[:600])
        else:
            if not q.ref:
                raise HTTPException(400, "a voice sample is needed to copy a voice")
            with tempfile.NamedTemporaryFile(suffix=".wav") as f:
                f.write(base64.b64decode(q.ref))
                f.flush()
                wavs, rate = m.generate_voice_clone(text=q.text[:3000], language=q.language, ref_audio=f.name,
                                                    ref_text=q.ref_text or None, x_vector_only_mode=not q.ref_text)
    out = io.BytesIO()
    sf.write(out, wavs[0], rate, format="WAV", subtype="PCM_16")
    return Response(out.getvalue(), media_type="audio/wav")
