#!/usr/bin/env python3
"""
KIZZY voice service — multi-engine TTS (Kokoro default, VibeVoice-Realtime optional).
Binds 127.0.0.1:8096. No cloud. Female voices prioritized.

  GET  /health
  GET  /voices
  GET  /studio
  POST /studio        {baseVoice, blendVoice, blendRatio, mastering, speed, engine}
  POST /tts           {text, voice?, blend?, ratio?, mastering?, speed?, engine?} -> audio/wav
  POST /say           {text} -> plays through the default sink (server-side)
"""
import io
import json
import os
import struct
import sys
import time
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, "pylibs"))
sys.path.insert(0, os.path.join(ROOT, "tools", "VibeVoice"))

MODEL = os.path.join(ROOT, "voices", "kokoro-v1.0.onnx")
VOICES = os.path.join(ROOT, "voices", "voices-v1.0.bin")
QWEN3_BASE = os.path.join(ROOT, "voice-3", "Qwen3-TTS-12Hz-1.7B-Base-Q4_K_M.gguf")
QWEN3_CUSTOM = os.path.join(ROOT, "voice-3", "Qwen3-TTS-12Hz-1.7B-Base-Q4_K_M.gguf")
QWEN3_SPEAKER = os.path.join(ROOT, "data", "qwen3-speaker.wav")
STUDIO_FILE = os.path.join(ROOT, "data", "voice-studio.json")
VIBEVOICE_MODEL = os.path.join(ROOT, "models", "vibevoice-realtime-0.5b")
PORT = int(os.environ.get("KIZZY_VOICE_PORT", "8096"))

STUDIO = {
    "baseVoice": "af_heart",
    "blendVoice": "af_bella",
    "blendRatio": 0.35,
    "mastering": "max_realism",
    "speed": 1.0,
    "engine": "kokoro",  # kokoro | vibevoice
}

_kokoro = None
_last_tts_at = time.time()
IDLE_UNLOAD_SEC = int(os.environ.get("KIZZY_VOICE_IDLE_UNLOAD", "120"))  # release 2.3GB after 2 min idle


def maybe_unload():
    """Free the 2.3GB Kokoro model after idle so only Qwen stays resident locally."""
    global _kokoro
    if _kokoro is not None and (time.time() - _last_tts_at) > IDLE_UNLOAD_SEC:
        _kokoro = None
        try:
            import gc
            gc.collect()
        except Exception:
            pass
        print("[voice] Kokoro unloaded (idle)", flush=True)
_engine_error = None
_vibevoice = None
_vibevoice_error = None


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


def vibevoice_ready():
    return os.path.isdir(VIBEVOICE_MODEL) and os.path.exists(os.path.join(VIBEVOICE_MODEL, "model.safetensors"))


def vibevoice():
    global _vibevoice, _vibevoice_error
    if _vibevoice is not None:
        return _vibevoice
    try:
        import torch
        from vibevoice.modular.modeling_vibevoice_streaming_inference import VibeVoiceStreamingForConditionalGenerationInference
        from vibevoice.processor.vibevoice_streaming_processor import VibeVoiceStreamingProcessor
        device = "cuda" if torch.cuda.is_available() else "cpu"
        dtype = torch.float16 if device == "cuda" else torch.float32
        processor = VibeVoiceStreamingProcessor.from_pretrained(VIBEVOICE_MODEL)
        model = VibeVoiceStreamingForConditionalGenerationInference.from_pretrained(
            VIBEVOICE_MODEL, torch_dtype=dtype, device_map=device if device == "cuda" else None,
        )
        if device == "cpu":
            model = model.to(device)
        model.eval()
        _vibevoice = (processor, model, device)
        _vibevoice_error = None
        return _vibevoice
    except Exception as e:  # noqa: BLE001
        _vibevoice_error = str(e)
        raise


def female_voices():
    try:
        ids = kokoro().get_voices()
    except Exception:
        ids = []
    out = []
    for v in ids:
        if len(v) > 2 and v[1] == "f":
            out.append({"id": v, "label": label_for(v), "engine": "kokoro"})
    # Premium/experimental voices
    if vibevoice_ready():
        out.insert(0, {"id": "vibevoice-realtime", "label": "VibeVoice Realtime · HF (premium streaming)", "engine": "vibevoice"})
    return out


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
    # Female voices only, whatever was requested or saved.
    female = {v for v in k.get_voices() if len(v) > 2 and v[1] == "f"}
    if base not in female:
        base = "af_heart"
    if blend_v not in female:
        blend_v = None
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


def synth_kokoro(text, voice=None, blend=None, ratio=None, speed=None, mastering=None):
    global _last_tts_at
    _last_tts_at = time.time()  # reset idle timer on real TTS use
    import numpy as np
    k = kokoro()
    vec = voice_vector(voice, blend, ratio)
    sp = float(speed if speed is not None else STUDIO.get("speed", 1.0))
    md = mastering or STUDIO.get("mastering", "max_realism")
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


def synth_vibevoice(text, speed=None, mastering=None):
    import numpy as np
    processor, model, device = vibevoice()
    md = mastering or STUDIO.get("mastering", "max_realism")
    inputs = processor(text=[text], return_tensors="pt", padding=True)
    inputs = {k: v.to(device) if hasattr(v, "to") else v for k, v in inputs.items()}
    with __import__("torch").no_grad():
        output = model.generate(**inputs, max_new_tokens=None)
    # VibeVoice streaming model output shape may vary; handle common cases.
    audio = None
    sr = 24000
    if hasattr(output, "speech_outputs") and output.speech_outputs:
        audio = output.speech_outputs[0]
    elif isinstance(output, dict) and "speech" in output:
        audio = output["speech"]
    elif hasattr(output, "cpu"):
        audio = output
    if audio is None:
        raise RuntimeError("vibevoice returned no audio")
    if hasattr(audio, "detach"):
        audio = audio.detach().cpu().float().numpy().squeeze()
    else:
        audio = np.asarray(audio, dtype=np.float32).squeeze()
    audio = np.clip(audio, -1.0, 1.0)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, s)) * 32767)) for s in audio))
    return master(buf.getvalue(), sr, md)


_qwen3 = None
_qwen3_error = None

QWEN3_MMPROJ = os.path.join(ROOT, "voice-3", "mmproj-Qwen3-TTS-12Hz-1.7B-Base-Q8_0.gguf")
QWEN3_CLI = os.environ.get("KIZZY_QWEN3_CLI", os.path.join(ROOT, "llama-tts"))


QWEN3_REMOTE_HOST = os.environ.get("KIZZY_QWEN3_HOST", "root@64.177.40.74")
QWEN3_SSH_KEY = os.environ.get("KIZZY_QWEN3_KEY", os.path.expanduser("~/.ssh/kizzy_vultr_ed25519"))
QWEN3_REMOTE_CLI = "/root/llama.cpp/build/bin/llama-tts"
QWEN3_REMOTE_MODEL = "/root/voice-3/Qwen3-TTS-12Hz-1.7B-Base-Q4_K_M.gguf"
QWEN3_REMOTE_MMPROJ = "/root/voice-3/mmproj-Qwen3-TTS-12Hz-1.7B-Base-Q8_0.gguf"
QWEN3_LANGS = {"en", "zh", "de", "it", "pt", "es", "ja", "ko", "fr", "ru"}


def synth_qwen3_remote(text, ref, speaker_text, lang, md):
    """Run Qwen3-TTS on the Vultr A16 GPU over SSH (key auth). Raises on any failure
    so the caller can fall back to the local CPU binary."""
    import shutil
    import subprocess
    import tempfile
    host, key = QWEN3_REMOTE_HOST, QWEN3_SSH_KEY
    lang_safe = lang if lang in QWEN3_LANGS else "en"
    ssh = ["ssh", "-i", key, "-o", "BatchMode=yes", "-o", "ConnectTimeout=10", host]
    scp = ["scp", "-q", "-i", key, "-o", "BatchMode=yes", "-o", "ConnectTimeout=10"]
    work = f"/root/voice-3/work-{int(time.time() * 1000) % 100000000}"
    script = (
        "#!/usr/bin/env bash\nset -e\nW=$1\nTEXT=$(cat \"$W/text.txt\")\n"
        f'ARGS=({QWEN3_REMOTE_CLI} -m {QWEN3_REMOTE_MODEL} --mmproj {QWEN3_REMOTE_MMPROJ} -p "$TEXT" --tts-lang {lang_safe} -o "$W/out.wav")\n'
        'if [ -f "$W/speaker.wav" ]; then ARGS+=(--tts-speaker-file "$W/speaker.wav"); fi\n'
        'if [ -s "$W/speaker_text.txt" ]; then ARGS+=(--tts-speaker-text "$(cat "$W/speaker_text.txt")"); fi\n'
        'CUDA_VISIBLE_DEVICES=0 "${ARGS[@]}"\n'
    )
    td = tempfile.mkdtemp(prefix="kizzy-qwen3-")
    try:
        def stage(name, content):
            p = os.path.join(td, name)
            with open(p, "w", encoding="utf-8") as f:
                f.write(content)
            return p
        files = [stage("text.txt", text), stage("run.sh", script)]
        if speaker_text:
            files.append(stage("speaker_text.txt", speaker_text))
        if ref:
            sp = os.path.join(td, "speaker.wav")
            shutil.copyfile(ref, sp)
            files.append(sp)
        subprocess.run(ssh + [f"mkdir -p {work}"], check=True, capture_output=True, text=True, timeout=30)
        subprocess.run(scp + files + [f"{host}:{work}/"], check=True, capture_output=True, text=True, timeout=180)
        r = subprocess.run(ssh + [f"chmod +x {work}/run.sh && timeout 240 bash {work}/run.sh {work}"],
                           capture_output=True, text=True, timeout=300)
        if r.returncode != 0:
            raise RuntimeError((r.stderr or r.stdout or "remote qwen3 failed").strip()[-300:])
        local_out = os.path.join(td, "out.wav")
        subprocess.run(scp + [f"{host}:{work}/out.wav", local_out], check=True, capture_output=True, text=True, timeout=180)
        with open(local_out, "rb") as f:
            wav = f.read()
        if len(wav) < 1000:
            raise RuntimeError("remote qwen3 returned tiny audio")
        return master(wav, 24000, md)
    finally:
        try:
            subprocess.run(ssh + [f"rm -rf {work}"], capture_output=True, timeout=30)
        except Exception:
            pass
        shutil.rmtree(td, ignore_errors=True)


def synth_qwen3(text, voice=None, speaker_file=None, speaker_text=None, lang=None, speed=None, mastering=None):
    """Qwen3-TTS (Voice 3): emotional, expressive, grown-woman voice via llama-tts.
    Prefers the Vultr A16 GPU over SSH (~2x real-time); falls back to the local CPU
    llama-tts binary. Voice 3 lives on the USB vault (/media/.../voice-3/).
    Voice cloning: pass a speaker reference (wav/mp3) + optional transcript."""
    global _qwen3_error
    import subprocess
    import tempfile
    md = mastering or STUDIO.get("mastering", "natural")
    ref = speaker_file or (QWEN3_SPEAKER if os.path.exists(QWEN3_SPEAKER) else None)
    if os.environ.get("KIZZY_QWEN3_REMOTE", "on") != "off":
        try:
            wav = synth_qwen3_remote(text, ref, speaker_text, lang, md)
            _qwen3_error = None
            print("[voice] qwen3 via Vultr GPU", flush=True)
            return wav
        except Exception as e:
            _qwen3_error = str(e)
            print(f"[voice] qwen3 remote failed ({e}); falling back to local CPU", flush=True)
    out = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
    out.close()
    cmd = [QWEN3_CLI, "-m", QWEN3_BASE, "--mmproj", QWEN3_MMPROJ, "-p", text, "-o", out.name]
    if ref:
        cmd += ["--tts-speaker-file", ref]
    if speaker_text:
        cmd += ["--tts-speaker-text", speaker_text]
    if lang:
        cmd += ["--tts-lang", lang]
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=240)
        if r.returncode != 0 or not os.path.exists(out.name) or os.path.getsize(out.name) < 100:
            raise RuntimeError((r.stderr or r.stdout or "llama-tts failed").strip()[-300:])
        with open(out.name, "rb") as f:
            wav = f.read()
        sr = 24000
        return master(wav, sr, md)
    finally:
        try:
            os.unlink(out.name)
        except Exception:
            pass


def synth(text, voice=None, blend=None, ratio=None, speed=None, mastering=None, engine=None, speaker_file=None, speaker_text=None, lang=None):
    eng = engine or STUDIO.get("engine", "kokoro")
    if eng == "qwen3" or (voice and str(voice).startswith("qwen3")):
        try:
            return synth_qwen3(text, voice=voice, speaker_file=speaker_file, speaker_text=speaker_text, lang=lang, speed=speed, mastering=mastering)
        except Exception as e:
            global _qwen3_error
            _qwen3_error = str(e)
            print(f"[voice] qwen3 failed ({e}); falling back to kokoro", flush=True)
            return synth_kokoro(text, voice=STUDIO.get("baseVoice"), blend=blend, ratio=ratio, speed=speed, mastering=mastering)
    if eng == "vibevoice" or voice == "vibevoice-realtime":
        try:
            return synth_vibevoice(text, speed=speed, mastering=mastering)
        except Exception as e:
            # fallback to kokoro
            global _vibevoice_error
            _vibevoice_error = str(e)
            return synth_kokoro(text, voice=STUDIO.get("baseVoice"), blend=blend, ratio=ratio, speed=speed, mastering=mastering)
    return synth_kokoro(text, voice=voice, blend=blend, ratio=ratio, speed=speed, mastering=mastering)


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
            maybe_unload()
            if self.path == "/health":
                # Do NOT load Kokoro here. Health is a liveness check only;
                # loading the 2.3GB model on every boot poll wastes RAM.
                # Model presence on disk is enough to report engine readiness.
                ok = os.path.exists(MODEL) and os.path.exists(VOICES)
                err = _engine_error
                vv_ready = vibevoice_ready()
                return self._json(200, {
                    "ok": ok, "engine": STUDIO.get("engine", "kokoro"), "model": os.path.basename(MODEL),
                    "model_present": os.path.exists(MODEL), "error": err,
                    "voices": len(female_voices()) if ok else 0,
                    "vibevoice": {"ready": vv_ready, "downloaded": os.path.exists(os.path.join(VIBEVOICE_MODEL, "model.safetensors")), "error": _vibevoice_error},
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
            maybe_unload()
            if self.path == "/studio":
                body = self._body()
                for k in ("baseVoice", "blendVoice", "blendRatio", "mastering", "speed", "engine"):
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
                            body.get("ratio"), body.get("speed"), body.get("mastering"), body.get("engine"),
                            body.get("speakerFile"), body.get("speakerText"), body.get("lang"))
                self.send_response(200)
                self.send_header("content-type", "audio/wav")
                self.send_header("content-length", str(len(wav)))
                self.send_header("cache-control", "no-store")
                self.end_headers()
                return self.wfile.write(wav)
            if self.path == "/speaker":
                # Save a voice-cloning reference (base64 wav/mp3) for Qwen3-TTS (Voice 3).
                body = self._body()
                data = body.get("data") or body.get("audio") or ""
                name = (body.get("name") or "reference").lower()
                if not data:
                    return self._json(400, {"error": "audio required"})
                import base64
                raw = base64.b64decode(str(data).split(",", 1)[-1])
                if len(raw) < 1000 or len(raw) > 40 * 1024 * 1024:
                    return self._json(400, {"error": "audio must be between 1 KB and 40 MB"})
                os.makedirs(os.path.dirname(QWEN3_SPEAKER), exist_ok=True)
                with open(QWEN3_SPEAKER, "wb") as f:
                    f.write(raw)
                return self._json(200, {"ok": True, "speaker": QWEN3_SPEAKER, "bytes": len(raw), "name": name})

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
    vv = " + VibeVoice" if vibevoice_ready() else ""
    print(f"KIZZY voice  http://127.0.0.1:{PORT}  ·  kokoro-82m{vv}  ·  {len(female_voices())} female voices", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
