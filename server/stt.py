"""Kizzy ears: local speech to text on 127.0.0.1:8097. Audio never leaves this machine.

POST /stt   body: 16-bit mono WAV   ->  {"text": "...", "ms": 412}
GET  /health
Model: faster-whisper (CTranslate2, int8 on CPU). KIZZY_STT_MODEL picks the size (default base.en).
"""
import io
import json
import wave
import os
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "pylibs-stt"))
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")

PORT = int(os.environ.get("KIZZY_STT_PORT", "8097"))
SIZE = os.environ.get("KIZZY_STT_MODEL", "base.en")
MAX_BODY = 8 * 1024 * 1024
# Words that steer whisper toward names it would otherwise mishear.
HINT = "Kizzy, TJ, Task Mode, TJ Mode, Lulu White, Storyville, Beryl, Wan, Kaggle."

model = None
error = None
lock = threading.Lock()


def load():
    global model, error
    try:
        from faster_whisper import WhisperModel
        model = WhisperModel(SIZE, device="cpu", compute_type="int8", cpu_threads=max(2, (os.cpu_count() or 4) - 2))
    except Exception as e:  # reported by /health
        error = str(e)


def pcm(audio):
    """16-bit mono WAV -> float32 at 16 kHz, without ffmpeg or PyAV."""
    import numpy as np
    with wave.open(io.BytesIO(audio)) as w:
        if w.getsampwidth() != 2:
            raise ValueError("send 16-bit WAV")
        rate, ch = w.getframerate(), w.getnchannels()
        x = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype("float32") / 32768.0
    if ch > 1:
        x = x.reshape(-1, ch).mean(axis=1)
    if rate != 16000:
        n = int(len(x) * 16000 / rate)
        x = np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x).astype("float32")
    return x


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):  # never log what was said
        pass

    def reply(self, code, body):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/health":
            return self.reply(200, {"ok": model is not None, "model": SIZE, "loading": model is None and error is None, "error": error})
        self.reply(404, {"error": "not found"})

    def do_POST(self):
        if self.path != "/stt":
            return self.reply(404, {"error": "not found"})
        n = int(self.headers.get("Content-Length") or 0)
        if not n or n > MAX_BODY:
            return self.reply(400, {"error": "send 1 byte to 8 MB of WAV"})
        audio = self.rfile.read(n)
        if model is None:
            return self.reply(503, {"error": error or "the speech model is still loading"})
        t = time.time()
        try:
            with lock:
                segs, _ = model.transcribe(pcm(audio), language="en", beam_size=1, vad_filter=False,
                                           condition_on_previous_text=False, initial_prompt=HINT)
                text = " ".join(s.text.strip() for s in segs if s.no_speech_prob < 0.6).strip()
        except Exception as e:
            return self.reply(500, {"error": str(e)})
        self.reply(200, {"text": text, "ms": int((time.time() - t) * 1000)})


if __name__ == "__main__":
    threading.Thread(target=load, daemon=True).start()
    print(f"KIZZY ears  http://127.0.0.1:{PORT}  ·  faster-whisper {SIZE}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
