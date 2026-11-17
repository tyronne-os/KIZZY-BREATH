#!/usr/bin/env python3
"""
KIZZY voice service — Kokoro-82M local TTS + voice studio.
Binds 127.0.0.1:8096. No cloud. Female voices only.

  GET  /health
  GET  /voices
  GET  /studio
  POST /studio        {baseVoice, blendVoice, blendRatio, mastering, speed}
  POST /tts           {text, voice?, blend?, ratio?, mastering?, speed?} -> audio/wav
  POST /say           {text} -> plays through the default sink (server-side)
"""
import io
import json
import os
import struct
import sys
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, "pylibs"))

MODEL = os.path.join(ROOT, "voices", "kokoro-v1.0.onnx")
VOICES = os.path.join(ROOT, "voices", "voices-v1.0.bin")
STUDIO_FILE = os.path.join(ROOT, "data", "voice-studio.json")
PORT = int(os.environ.get("KIZZY_VOICE_PORT", "8096"))

STUDIO = {
    "baseVoice": "af_heart",
    "blendVoice": "af_bella",
    "blendRatio": 0.35,
    "mastering": "max_realism",
    "speed": 1.0,
}

_kokoro = None
_engine_error = None


def load_studio():
    try:
        with open(STUDIO_FILE) as f:
            STUDIO.update(json.load(f))
    except Exception:
        pass


def save_studio():
    os.makedirs(os.path.dirname(STUDIO_FILE), exist_ok=True)
    with open(STUDIO_FILE, "w") as f:
        json.dump(STUDIO, f, indent=2)


def kokoro():
    global _kokoro, _engine_error
    if _kokoro is None:
        try:
            from kokoro_onnx import Kokoro

            _kokoro = Kokoro(MODEL, VOICES)
            _engine_error = None
        except Exception as e:  # noqa: BLE001
            _engine_error = str(e)
            raise
    return _kokoro


def female_voices():
    """Kokoro voice ids encode language + gender: <lang><f|m>_<name>."""
    try:
        ids = kokoro().get_voices()
    except Exception:
        return []
    out = []
    for v in ids:
        if len(v) > 2 and v[1] == "f":
            out.append({"id": v, "label": label_for(v)})
    return sorted(out, key=lambda x: x["id"])


LANG = {"a": "US", "b": "UK", "f": "FR", "h": "IN", "j": "JP", "z": "CN", "e": "ES", "p": "PT", "i": "IT"}


def label_for(v):
    lang = LANG.get(v[0], v[0].upper())
    name = v.split("_", 1)[1] if "_" in v else v
    return f"{name.title()} · {lang}"


def voice_vector(voice=None, blend=None, ratio=None):
    import numpy as np

    k = kokoro()
    base = voice or STUDIO["baseVoice"]
    blend_v = blend if blend is not None else STUDIO.get("blendVoice")
    r = float(ratio if ratio is not None else STUDIO.get("blendRatio", 0.0))
    vec = k.get_voice_style(base)
    if blend_v and r > 0:
        try:
            vec = (vec * (1 - r) + k.get_voice_style(blend_v) * r).astype(np.float32)
        except Exception:
            pass
    return vec


def master(pcm: bytes, sr: int, mode: str) -> bytes:
    import numpy as np

    w = wave.open(io.BytesIO(pcm), "r")
    raw = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
    ch = w.getnchannels()
    w.close()
    if mode in ("warmth", "natural", "max_realism"):
        k = {"warmth": 3, "natural": 2, "max_realism": 2}.get(mode, 0)
        if k > 1:
            raw = np.convolve(raw, np.ones(k) / k, mode="same")
    if mode in ("clarity", "max_realism"):
        raw = raw + (raw - np.roll(raw, 1)) * 0.15
    raw = np.clip(raw, -1.0, 1.0)
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(ch)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(b"".join(struct.pack("<h", int(v * 32767)) for v in raw))
    return out.getvalue()


def synth(text, voice=None, blend=None, ratio=None, speed=None, mastering=None):
    import numpy as np

    k = kokoro()
    vec = voice_vector(voice, blend, ratio)
    sp = float(speed if speed is not None else STUDIO.get("speed", 1.0))
    md = mastering or STUDIO.get("mastering", "max_realism")
    # engine-level fallback: retry with a safe line, then with the default voice
    attempts = [(text, vec), ("Hmm, let me say that again.", vec), ("Hey there.", None)]
    samples, sr = None, 24000
    last = None
    for phrase, v in attempts:
        try:
            s, r = k.create(phrase, voice=v if v is not None else k.get_voice_style("af_heart"), speed=sp)
            if s is not None and len(s) > 0:
                samples, sr = s, r
                break
        except Exception as e:  # noqa: BLE001
            last = e
            continue
    if samples is None:
        raise RuntimeError(f"kokoro failed: {last}")
    arr = np.asarray(samples, dtype=np.float32)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, s)) * 32767)) for s in arr))
    return master(buf.getvalue(), sr, md)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        pass

    def _json(self, code, obj):
        b = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(b)))
        self.send_header("cache-control", "no-store")
        self.end_headers()
        self.wfile.write(b)

    def _body(self):
        n = int(self.headers.get("content-length") or 0)
        return json.loads(self.rfile.read(n) or b"{}")

    def do_GET(self):
        try:
            if self.path == "/health":
                ok = False
                err = _engine_error
                try:
                    kokoro()
                    ok = True
                except Exception as e:  # noqa: BLE001
                    err = str(e)
                return self._json(200, {
                    "ok": ok, "engine": "kokoro-82m", "model": os.path.basename(MODEL),
                    "model_present": os.path.exists(MODEL), "error": err,
                    "voices": len(female_voices()) if ok else 0,
                })
            if self.path == "/voices":
                return self._json(200, {"voices": female_voices(), "studio": STUDIO})
            if self.path == "/studio":
                return self._json(200, STUDIO)
            return self._json(404, {"error": "not found"})
        except Exception as e:  # noqa: BLE001
            return self._json(500, {"error": str(e)})

    def do_POST(self):
        try:
            if self.path == "/studio":
                body = self._body()
                for k in ("baseVoice", "blendVoice", "blendRatio", "mastering", "speed"):
                    if k in body:
                        STUDIO[k] = body[k]
                save_studio()
                return self._json(200, STUDIO)
            if self.path == "/tts":
                body = self._body()
                text = (body.get("text") or "").strip()[:2000]
                if not text:
                    return self._json(400, {"error": "text required"})
                wav = synth(text, body.get("voice"), body.get("blend"),
                            body.get("ratio"), body.get("speed"), body.get("mastering"))
                self.send_response(200)
                self.send_header("content-type", "audio/wav")
                self.send_header("content-length", str(len(wav)))
                self.send_header("cache-control", "no-store")
                self.end_headers()
                return self.wfile.write(wav)
            if self.path == "/say":
                body = self._body()
                text = (body.get("text") or "").strip()[:2000]
                wav = synth(text)
                path = "/tmp/kizzy-say.wav"
                with open(path, "wb") as f:
                    f.write(wav)
                import subprocess
                subprocess.Popen(["aplay", "-q", path])
                return self._json(200, {"ok": True})
            return self._json(404, {"error": "not found"})
        except Exception as e:  # noqa: BLE001
            return self._json(500, {"error": str(e)})


if __name__ == "__main__":
    load_studio()
    print(f"KIZZY voice  http://127.0.0.1:{PORT}  ·  kokoro-82m  ·  {len(female_voices())} female voices", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
