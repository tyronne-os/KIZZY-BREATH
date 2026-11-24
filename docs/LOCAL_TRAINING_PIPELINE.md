# Kizzy · Local Training Pipeline for Lulu White Project

**Goal**: Build your own Grok-tier uncensored model locally, zero API subscriptions by 2027.

---

## Hardware Reality Check

| Spec | Your Machine | Grok-tier Needs | 3B Local Fits |
|---|---|---|---|
| GPU | AMD iGPU (Mendocino) | 2× A100 80GB / H100 | ❌ No GPU |
| RAM | 7 GB total, 1.4 GB free | 30+ GB VRAM | ✅ 3B = ~2 GB |
| Storage | NVMe | NVMe RAID | ✅ |

**Verdict**: You **cannot** train or run Grok-tier (50B+) locally today. You **can** train 3B models.

---

## Today: Grok-tier via Your NVIDIA Keys (Zero Cost)

| Model | Params | Access | Quality | Cost |
|---|---|---|---|---|
| **Nemotron 3 Ultra 550B** | 550B | Your NVIDIA Enterprise/NIM keys | Grok-tier | Free tier |
| Dolphin 3B (local) | 3B | After training | Decent | Free |

**TJ Mode is now wired to Nemotron 3 Ultra 550B via NVIDIA Enterprise** — this is your Grok-tier today.

---

## Phase 1: 3B Local Model (This Week)

### Target Models (4-bit quantized, ~2 GB RAM)

| Base Model | License | Uncensored Variant | Notes |
|---|---|---|---|
| Qwen2.5-3B | Apache 2.0 | `qwen2.5-3b-abliterated` | Best reasoning at 3B |
| SmolLM2-3B | Apache 2.0 | Community abliterations | Fast, small |
| Phi-3.5-mini | MIT | `phi-3.5-mini-abliterated` | Microsoft, strong |
| Gemma-2-2B | Gemma | `gemma-2-2b-abliterated` | Google, censored base |

**Recommended**: `qwen2.5-3b-abliterated` — Apache 2.0, best reasoning, community abliterations exist.

### Training Stack (All Local, Zero Cloud)

```bash
# 1. Install Unsloth (fast LoRA training)
pip install unsloth[colab]  # or unsloth for local

# 2. Prepare Lulu White training data
#    - Chat logs (anonymized, premium only)
#    - Voice transcripts (with consent)
#    - Character cards / persona definitions
#    - Erotic roleplay examples (curated, legal adults only)
#    Format: JSONL with {"messages": [{"role":"user","content":"..."},{"role":"assistant","content":"..."}]}

# 3. Train LoRA (4-bit QLoRA, ~30 min on your CPU, faster with GPU)
python train_lora.py \
  --model unsloth/qwen2.5-3b \
  --data lulu_white_train.jsonl \
  --output ./models/lulu-white-3b-lora \
  --epochs 3 \
  --lora-rank 32 \
  --lora-alpha 64

# 4. Merge and quantize to GGUF (llama.cpp)
llama-export --model ./models/lulu-white-3b-lora --output ./models/lulu-white-3b-q4.gguf --quantize q4_k_m

# 5. Add to LocalAI
#    Copy to LocalAI models/ directory, pin in LocalAI config
```

### Data Curation for Lulu White

```
lulu_white_train.jsonl
├── persona_definition.jsonl      # Kizzy TJ Mode persona (10-20 examples)
├── erotic_roleplay_curated.jsonl # Legal adult content, diverse scenarios (500-2000)
├── voice_chat_transcripts.jsonl  # Anonymized voice sessions (with consent)
├── computer_use_demos.jsonl      # "Build X" → tool calls → result (100+)
├── subscriber_memory.jsonl       # Long-term memory patterns (50+)
└── safety_boundaries.jsonl       # Explicit 18+, consent, legal only (20+)
```

**Critical**: Every example must be legal adults (18+), consensual, premium-subscriber context. No minors, no non-consensual, no illegal content.

---

## Phase 2: Scale to 7B (When You Get GPU)

| GPU | 7B QLoRA Time | 7B Full Fine-tune |
|---|---|---|
| RTX 3090/4090 (24GB) | ~2 hours | ~8 hours |
| A100 40GB | ~45 min | ~3 hours |
| H100 80GB | ~20 min | ~1.5 hours |

Target: `dolphin-2.9-qwen2-7b` or `cydonia-7b` base → LoRA with Lulu White data.

---

## Phase 3: Your Own Grok-tier (2027 Target)

| Step | Requirement | Timeline |
|---|---|---|
| 7B local model stable | GPU access | Q1 2027 |
| 13B/32B MoE or dense | 2× GPU or 48GB+ | Q2 2027 |
| 70B+ (Grok-tier) | Cluster or H100×8 | Q3-Q4 2027 |
| Distill to 3B/7B for edge | Your hardware | Ongoing |

**Strategy**: Train large → distill small → deploy on your laptop. This is how you get Grok-tier locally without Grok-tier hardware.

---

## Integration with Kizzy (Already Done)

1. **LocalAI** serves your GGUF models at `http://127.0.0.1:8080/v1`
2. **Settings → Provider → LocalAI** → select your model
3. **Expert → TJ Mode** → auto-switches to your local model when selected
4. **Voice Chat Panel** → uses same model for STT/LLM/TTS pipeline
5. **Computer Use** → your model calls `computer.*` tools via WebSocket

---

## Immediate Next Steps

1. **Download base model**: `unsloth/qwen2.5-3b` or find `qwen2.5-3b-abliterated` on HF
2. **Curate 500+ training examples** from Lulu White chat logs (anonymized)
3. **Run LoRA training** (CPU ok, ~2-4 hours)
4. **Quantize to GGUF** and drop in LocalAI `models/`
5. **Select in Kizzy UI** → TJ Mode now runs your custom model

---

## Zero-Subscription Guarantee

| Component | Cost |
|---|---|
| Nemotron 3 Ultra (NVIDIA API) | Free with your keys |
| LocalAI + Kokoro TTS | Free, local |
| Unsloth + llama.cpp | Free, local |
| Training data | Your logs (owned) |
| Future GPU | One-time hardware buy |

**No recurring API fees. Ever.**