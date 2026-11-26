# Kizzy Live: real-time, two-way voice

Written 2026-11-26. Latency and cost figures marked "estimate" have not been measured.

## What the right-hand panel does today

| Piece | State in the code |
|---|---|
| WebSocket `/api/voice/stream` | Works as a pipe |
| Speaking sentence by sentence | Built (server) |
| Interrupting her | Half built: stops playback, only loudness detection |
| Hearing you | **Not working.** The server discards the microphone audio. The browser creates a speech recognizer after you pause but never starts it |
| Conversation history | **Missing.** Only your last line is sent |
| Neocortex and skills | **Not applied** the way the text chat applies them |
| Where it sends your words | **Cloud providers are tried before the local model** |

So the screens and half the plumbing exist. No new GUI is needed.

## What to change in the Grok plan

| Grok's plan | Problem | Use instead |
|---|---|---|
| Separate Python script with its own mic loop | Bypasses your GUI | Browser mic to your existing WebSocket |
| Record until silence, then transcribe | Slow, cuts you off mid-thought | Silero VAD plus a turn-detection model (Pipecat Smart Turn) |
| Wait for the whole reply, then speak | Long dead air | Speak each clause as the model writes it |
| No interruption | Not like Grok voice | Cancel the model and the voice the moment you speak |
| Kokoro call left as a placeholder | It never talks | The Kokoro service already running here |
| Train five Kokoro fine-tunes | Kokoro's maintainer has said no training code was released (may be dated) | Named voice blends, then a community tuner |
| Whisper large-v3 plus a large LLM on a laptop | Will not run on this HP | Run on a GPU; use large-v3-turbo |

## Target design

```
Browser mic (AudioWorklet, 16 kHz, echo cancellation)
   |  WebSocket, 20-40 ms frames
Local Kizzy server  -- keeps Neocortex, skills, history on your machine
   |  secured WebSocket
GPU box:  Silero VAD -> Smart Turn -> faster-whisper large-v3-turbo
          -> LLM (Ollama, streaming) -> clause splitter -> Kokoro
   |  audio chunks back, each tagged with a turn number
Browser playback
```

Rules that make it feel live:

1. **Turn numbers.** Each reply carries one. Interrupting raises it, and late audio from the old turn is dropped.
2. **Real cancel.** Abort the model request and the voice queue, not just the speaker.
3. **Honest history.** After an interruption, keep only the words she actually said aloud.
4. **First clause early.** Start speaking at the first comma or about 8 words.
5. **Stable memory prefix.** Neocortex goes first and unchanged, so the model reuses it between turns.
6. **Spoken text only.** Strip markdown and stage directions before the voice reads it.
7. **Local by default.** No silent fallback to cloud chat providers.

Latency target to first sound (estimate): turn end 0.3 s, transcription 0.2 s, first clause 0.3 s, voice 0.2 s: about 1 second.

## Hardware

**This HP:** not real time. Phi-4 mini was measured here at about 3 tokens per second.

**Rented NVIDIA, 24 GB** is enough for transcription, a small-to-mid LLM and Kokoro together (estimate).
Hugging Face private Space prices, from their docs:

| GPU | VRAM | Per hour | 4 hours a day for 21 days |
|---|---|---|---|
| L4 | 24 GB | $0.80 | about $67 |
| A10G small | 24 GB | $1.00 | about $84 |
| L40S | 48 GB | $1.80 | about $151 |

- Set a sleep time so you are not billed overnight.
- ZeroGPU (your video setup) hands out short bursts and does not suit a live call.
- Check the host's content terms against your use before paying. Hugging Face's content policy does not address lawful adult content either way. RunPod's terms list pornography as unauthorized.

**Your own GPU in three weeks:** confirm it is an NVIDIA (CUDA) card. The same server then moves over unchanged.

## Voice roster

| Preset | Starting point to try | Speed |
|---|---|---|
| ceo | af_kore blended with af_sarah | 1.00 |
| soft | af_heart blended with af_nicole | 0.92 |
| teasing | af_bella blended with af_sky | 1.05 |
| bedroom | af_nicole | 0.88 |

These pairings are untested suggestions. Tune them by ear in Voice suite.
For a voice of your own, the community `kokoro-inno-clone-tuner` makes a voice pack from a 3-30 second clean English clip. Its author says it is not a strong identity cloner. Use only your own voice or one you have permission for.

## Build order

| Phase | Where | Done when |
|---|---|---|
| 0. Make it hear and answer | This HP, free | You speak, she answers aloud with memory and history, nothing leaves the machine. Slow |
| 1. Real time | Rented GPU | About 1 s to first sound; you can talk over her |
| 2. Own hardware | Your new GPU | Same, with no hourly bill |
| 3. Experiment | GPU | Try a true full-duplex model (NVIDIA PersonaPlex, gated). It would not use your Kokoro voices |

Phase 0 needs a local speech-to-text download (faster-whisper small, a few hundred MB).
