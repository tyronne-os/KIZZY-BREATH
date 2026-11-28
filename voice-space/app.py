"""Live two-way voice: mic -> Silero VAD -> Whisper -> chat model -> Chatterbox (cloned voice).

One caller at a time. Nothing is stored on the Space: memory, history and voice samples arrive per call.
"""
import asyncio
import base64
import hashlib
import io
import json
import os
import re
import subprocess
import tempfile
import threading
import time
import wave
from collections import deque

import httpx
import numpy as np
from fastapi import FastAPI, WebSocket, WebSocketDisconnect

app = FastAPI()
OLLAMA = "http://127.0.0.1:11434"
# Our own GPU server names a bigger model that can see; the hosted Space keeps the small one.
BASE_MODEL = os.environ.get("KIZZY_MODEL_PULL", "richardyoung/phi-4-mini-instruct-heretic:Q4_K_M")
MODELFILE = os.environ.get("KIZZY_MODELFILE", "Modelfile")
SR = 16000
STATE = {"ready": False, "stage": "starting", "error": None}
GPU = threading.Lock()
MODELS = {}


def load():
    try:
        subprocess.Popen(["ollama", "serve"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        from huggingface_hub import snapshot_download
        STATE["stage"] = "loading transcription"
        from faster_whisper import WhisperModel
        MODELS["stt"] = WhisperModel(snapshot_download("mobiuslabsgmbh/faster-whisper-large-v3-turbo", token=False),
                                     device="cuda", compute_type="int8_float16")
        STATE["stage"] = "loading voice"
        from chatterbox.tts_turbo import ChatterboxTurboTTS
        MODELS["tts"] = ChatterboxTurboTTS.from_local(snapshot_download("ResembleAI/chatterbox-turbo", token=False, allow_patterns=["*.safetensors", "*.json", "*.txt", "*.pt", "*.model", "*.yaml"]), "cuda")
        STATE["stage"] = "loading chat model"
        for _ in range(60):
            try:
                httpx.get(f"{OLLAMA}/api/tags", timeout=2).raise_for_status()
                break
            except Exception:
                time.sleep(1)
        STATE["stage"] = "downloading chat model"
        for command in (["ollama", "pull", BASE_MODEL], ["ollama", "create", "kizzy", "-f", MODELFILE]):
            subprocess.run(command, check=True, capture_output=True, timeout=1800)
        httpx.post(f"{OLLAMA}/api/generate", json={"model": "kizzy", "prompt": "hi", "stream": False,
                   "options": {"num_predict": 1}}, timeout=600).raise_for_status()
        loaded = httpx.get(f"{OLLAMA}/api/ps", timeout=10).json().get("models", [])
        STATE["llm_on_gpu_percent"] = round(100 * loaded[0].get("size_vram", 0) / loaded[0]["size"]) if loaded else None
        STATE.update(ready=True, stage="ready")
    except Exception as e:  # reported on /health
        STATE.update(error=f"{type(e).__name__}: {e}", stage="failed")


threading.Thread(target=load, daemon=True).start()


@app.get("/")
@app.get("/health")
def health():
    return STATE


def clean(text):
    """Only what should be spoken. Chatterbox sound tags such as [laugh] are kept."""
    text = re.sub(r"\*[^*]*\*|\([^)]*\)", " ", text)
    text = re.sub(r"\[(?!(?:laugh|chuckle|sigh|gasp|cough|groan|sniff|shush|clear throat)\])[^\]]*\]", " ", text)
    return re.sub(r"\s+", " ", re.sub(r"[#_`>|\"]", "", text)).strip()


def next_clause(buf, first):
    """Split off a speakable piece: a sentence, or an early comma so she starts sooner."""
    m = re.search(r"[.!?…]+[\"')\]]*\s", buf)
    if not m:
        m = re.search(r"[,;:]\s", buf[18 if first else 90:])
        if m:
            end = (18 if first else 90) + m.end()
            return buf[:end], buf[end:]
        return None, buf
    return buf[:m.end()], buf[m.end():]


def transcribe(audio):
    with GPU:
        segments, _ = MODELS["stt"].transcribe(audio, language="en", beam_size=1, condition_on_previous_text=False)
        return " ".join(s.text.strip() for s in segments if s.no_speech_prob < 0.6).strip()


def set_voice(ref_bytes):
    with tempfile.NamedTemporaryFile(suffix=".wav") as f:
        f.write(ref_bytes)
        f.flush()
        with GPU:
            MODELS["tts"].prepare_conditionals(f.name)


def speak(text, temperature):
    with GPU:
        wav = MODELS["tts"].generate(text, temperature=temperature)
    pcm = (np.clip(wav.squeeze().cpu().numpy(), -1, 1) * 32767).astype(np.int16)
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(MODELS["tts"].sr)
        w.writeframes(pcm.tobytes())
    return out.getvalue(), len(pcm) / MODELS["tts"].sr


class Call:
    def __init__(self, ws):
        self.ws = ws
        self.send_lock = asyncio.Lock()
        self.history = []
        self.system = ""
        self.temperature = 0.8
        self.reply = None
        self.sent = []          # (text, seconds) of the reply being played
        self.play_start = None

    async def send(self, obj, audio=None):
        async with self.send_lock:
            await self.ws.send_text(json.dumps(obj))
            if audio is not None:
                await self.ws.send_bytes(audio)

    def playing(self):
        busy = self.reply is not None and not self.reply.done()
        left = self.play_start is not None and time.time() < self.play_start + sum(s for _, s in self.sent)
        return busy or left

    def remember_spoken(self):
        """Keep only what had actually started playing."""
        if self.play_start is None:
            self.sent = []
            return
        elapsed, heard, at = time.time() - self.play_start, [], 0.0
        for text, seconds in self.sent:
            if at <= elapsed:
                heard.append(text)
            at += seconds
        if heard:
            self.history.append({"role": "assistant", "content": " ".join(heard)})
        self.sent, self.play_start = [], None

    async def interrupt(self):
        if not self.playing():
            return
        if self.reply:
            self.reply.cancel()
        self.remember_spoken()
        await self.send({"type": "interrupt"})

    async def respond(self, user_text, images=None):
        loop = asyncio.get_running_loop()
        for turn in self.history:
            turn.pop("images", None)  # only the newest message carries pictures
        self.history.append({"role": "user", "content": user_text, **({"images": images} if images else {})})
        started = time.time()
        buf, first = "", True

        async def say(piece):
            nonlocal first
            text = clean(piece)
            if not re.search(r"[A-Za-z0-9\]]", text):
                return
            audio, seconds = await loop.run_in_executor(None, speak, text, self.temperature)
            if self.play_start is None:
                self.play_start = time.time()
            self.sent.append((text, seconds))
            await self.send({"type": "audio", "text": text, "first_after": round(time.time() - started, 2) if first else None}, audio)
            first = False

        body = {"model": "kizzy", "stream": True, "keep_alive": -1,
                "messages": [{"role": "system", "content": self.system}, *self.history[-16:]],
                "options": {"num_predict": 120, "temperature": 0.7}}
        try:
            async with httpx.AsyncClient(timeout=120) as client:
                async with client.stream("POST", f"{OLLAMA}/api/chat", json=body) as r:
                    r.raise_for_status()
                    async for line in r.aiter_lines():
                        if not line:
                            continue
                        buf += json.loads(line).get("message", {}).get("content", "")
                        piece, buf = next_clause(buf, first)
                        if piece:
                            await say(piece)
            if buf.strip():
                await say(buf)
            await self.send({"type": "turn_end", "text": " ".join(t for t, _ in self.sent)})
            left = (self.play_start or time.time()) + sum(s for _, s in self.sent) - time.time()
            await asyncio.sleep(max(0, left))
            self.remember_spoken()
        except asyncio.CancelledError:
            raise
        except Exception as e:
            await self.send({"type": "error", "message": f"{type(e).__name__}: {e}"})


@app.websocket("/live")
async def live(ws: WebSocket):
    await ws.accept()
    if not STATE["ready"]:
        await ws.send_text(json.dumps({"type": "error", "message": f"GPU is {STATE['stage']}"}))
        await ws.close()
        return
    import torch
    from silero_vad import VADIterator, load_silero_vad
    vad = VADIterator(load_silero_vad(), threshold=0.5, sampling_rate=SR, min_silence_duration_ms=650, speech_pad_ms=120)
    call = Call(ws)
    pre, speech, pending, talking = deque(maxlen=12), [], np.zeros(0, np.float32), False
    heard_at = time.time()
    loop = asyncio.get_running_loop()
    typing = False  # a typed conversation sends no audio, so it may be quiet much longer
    try:
        while True:
            msg = await asyncio.wait_for(ws.receive(), timeout=1500 if typing else 30)
            if msg["type"] == "websocket.disconnect":
                break
            if msg.get("text"):
                data = json.loads(msg["text"])
                if data.get("type") == "text":
                    words = str(data.get("text", ""))[:4000].strip()
                    images = [str(x) for x in (data.get("images") or [])[:2]]
                    if words or images:
                        typing, heard_at = True, time.time()
                        await call.interrupt()
                        call.reply = asyncio.create_task(call.respond(words or "Look at this.", images or None))
                    continue
                if data.get("type") == "start":
                    typing = bool(data.get("typing"))
                    call.system = data.get("system", "")
                    call.history = data.get("history", [])[-16:]
                    call.temperature = float(data.get("temperature", 0.8))
                    if data.get("ref"):
                        await loop.run_in_executor(None, set_voice, base64.b64decode(data["ref"]))
                    # Read the long memory once now, so the first spoken turn is not the one that waits.
                    async with httpx.AsyncClient(timeout=180) as client:
                        await client.post(f"{OLLAMA}/api/chat", json={"model": "kizzy", "stream": False, "keep_alive": -1,
                                          "messages": [{"role": "system", "content": call.system}, *call.history],
                                          "options": {"num_predict": 1}})
                    heard_at = time.time()
                    await call.send({"type": "ready"})
                continue
            if not msg.get("bytes"):
                continue
            pending = np.concatenate([pending, np.frombuffer(msg["bytes"], np.int16).astype(np.float32) / 32768])
            while len(pending) >= 512:
                window, pending = pending[:512], pending[512:]
                event = vad(torch.from_numpy(window.copy()))
                if talking:
                    speech.append(window)
                else:
                    pre.append(window)
                if event and "start" in event:
                    talking, speech = True, list(pre)
                    heard_at = time.time()
                    await call.interrupt()
                    await call.send({"type": "listening"})
                elif talking and (event and "end" in event or len(speech) > 900):
                    talking = False
                    audio = np.concatenate(speech)
                    if len(audio) < SR * 0.35:
                        continue
                    text = await loop.run_in_executor(None, transcribe, audio)
                    if text:
                        await call.send({"type": "user", "text": text})
                        call.reply = asyncio.create_task(call.respond(text))
            if not typing and time.time() - heard_at > 240 and not call.playing():
                await call.send({"type": "error", "message": "Call ended after 4 quiet minutes."})
                break
    except (WebSocketDisconnect, asyncio.TimeoutError):
        pass
    finally:
        if call.reply:
            call.reply.cancel()
        try:
            await ws.close()
        except Exception:
            pass
