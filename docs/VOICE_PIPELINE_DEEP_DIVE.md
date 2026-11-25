# Kizzy Voice Pipeline Deep Dive (Nov 2026)

## Goal
Build an advanced, low-latency, uncensored-feeling live voice agent pipeline with better female voices and higher perceived "human consciousness" than a basic TTS bot. Target: Grok-live quality bar, but with local-first control and Kaggle GPU burst power.

## Hardware Reality (this machine)
- Zorin OS 18.1, GNOME 46 Wayland, AMD iGPU, **7GB RAM, ~1.4GB free**.
- No local CUDA. Local real-time inference must be CPU/lightweight.
- Kaggle Dual T4 (32GB GPU VRAM total, ~13GB system RAM) is the burst path; kernel currently may be stopped/error and has quota/idle/policy limits.

**Implication:** "Best HF model" and "runs all-local on this laptop" are often conflicting. The pipeline must be tiered: fast local fallback + Kaggle GPU premium.

## Model Landscape (researched)

| Model | What it is | Strengths | Limits for us | Fit |
|---|---|---|---:|---|
| **Sesame CSM-1B** (`sesame/csm-1b`, Apache 2.0, gated) | Conversational speech model (Llama backbone + Mimi RVQ audio decoder), ~2B params | Context-aware conversational generation; can condition on audio/text; open weights | Base model - **no preset "Maya" voice**. Needs CUDA for good latency; CPU/low-RAM local is poor. Not a drop-in realtime TTS; needs serving work | **Kaggle GPU / future** |
| **Microsoft VibeVoice-Realtime-0.5B** (`microsoft/VibeVoice-Realtime-0.5B`, MIT) | Streaming realtime TTS, 0.5B, ~300ms first-audio latency reported | True streaming text input, low-latency, long-form robust, small deployment footprint (~2.8GB FP16) | Single speaker; English primary; research-use caution; quality depends on voice preset | **Best near-term premium streaming** |
| **VibeVoice-1.5B** | Long-form multi-speaker TTS | Multi-speaker, expressive | TTS code removed from repo; heavier; less practical | Not primary |
| **Kokoro-82M** (already installed) | Lightweight local TTS | Very fast on CPU, already wired in Kizzy, female voices | Less "conscious"/conversational than bigger models | **Local default/fallback** |
| **Chatterbox / XTTS-v2 / F5-TTS** | Expressive/open TTS options | Voice cloning/expressiveness | Install/runtime size varies; local 7GB RAM tight; licensing/quality tradeoffs | Optional Kaggle/local experiments |
| **Full-duplex E2E (NemotronLabs VoiceChat 11B, Sophon, etc.)** | Listen+speak simultaneously | True full-duplex | Very heavy GPU requirements; not local-laptop friendly | Research/Kaggle only |

## "Grok live stream quality" - what actually matters
Grok feels real because of **system behavior**, not just TTS:
1. **Low time-to-first-audio** - start speaking before full response is ready.
2. **Streaming everywhere** - LLM token stream -> sentence/chunker -> TTS stream -> audio playback.
3. **Barge-in** - user speech interrupts TTS immediately.
4. **Turn-taking** - VAD/end-of-turn detection, backchannels, short acknowledgements.
5. **Prosody/persona** - LLM prompt + voice style + pacing + emotion cues.
6. **State/memory** - remembers context, mood, user preferences.
7. **Uncensored persona control** - LLM policy/persona layer, not TTS censorship.

## Recommended Architecture

```text
Mic/Browser STT
   │  (WebRTC/MediaRecorder + VAD; browser SpeechRecognition fallback)
   ▼
Turn Manager (barge-in, VAD, silence timeout, interrupt)
   │
   ▼
Uncensored LLM (local 3B or Kaggle/NVIDIA provider by mode)
   │  streaming tokens
   ▼
Sentence/Prosody Chunker (<= ~120 chars, punctuation-aware, emotion tags)
   │
   ▼
Streaming TTS Router
   ├─ Local fast: Kokoro-82M (CPU, always available)
   ├─ Premium GPU: VibeVoice-Realtime-0.5B (Kaggle)
   └─ Experimental: CSM-1B conversational context (Kaggle, CUDA)
   │
   ▼
Audio stream over WS -> WebAudio queue -> speaker
   ▲
   └─ barge-in interrupt stops queue + cancels server generation
```

## What I implemented now
- **Fixed** `/api/voice/stream` WS upgrade bug (connections now reach handler).
- **Added** sentence-chunked streaming TTS over WS (`audio_start` + binary WAV chunks).
- **Added** barge-in/interrupt (`interrupt` message, server `interrupted` flag, client queue clear + source.stop()).
- **Added** client audio queue for sequential chunk playback.

## Gaps / next build steps
1. **Real STT over WS** - stream PCM to server and run faster-whisper/whisper.cpp/VAD; browser STT is fallback only.
2. **True low-latency TTS engine** - integrate VibeVoice-Realtime-0.5B websocket/streaming server; keep Kokoro as fallback.
3. **Voice cloning/persona** - controlled female voice presets; CSM-1B context conditioning experiments on Kaggle.
4. **Turn-taking model** - semantic VAD/end-of-turn, backchannels ("mm-hmm"), interruption confidence.
5. **Emotion/prosody control** - LLM emits prosody hints; TTS maps to speed/pitch/pauses/voice style.
6. **Kaggle auto-power policy** - start only for selected heavy voice models; idle stop warning; no false uptime promises.

## Model Pull Plan
- **VibeVoice-Realtime-0.5B**: `huggingface-cli download microsoft/VibeVoice-Realtime-0.5B --local-dir models/vibevoice-realtime-0.5b`
- **CSM-1B**: gated; requires HF token and license acceptance; best on Kaggle GPU, not local CPU.
- **Kokoro**: already present.

## Honest claim
This can be made *very good* and *much more human-feeling* with streaming + barge-in + strong persona + premium GPU voice. It cannot honestly be "better than Grok" in every dimension on this 7GB RAM AMD iGPU alone; the winning design is **local-fast + Kaggle-premium burst**.