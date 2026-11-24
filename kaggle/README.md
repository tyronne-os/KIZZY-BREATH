# Lulu Studio — Kaggle Backend for Kizzy

## 🎯 What This Does

| Your Hardware | Kaggle Backend | Result |
|---|---|---|
| 7GB RAM, AMD iGPU | 2× T4 (32GB VRAM) | **Grok-tier LLM + Video Gen, zero local load** |
| No API keys needed | Free 30h/week GPU | **Uncensored 3B/7B + MiniMax H3 video** |
| Private, local-first | Tunnel = HTTPS URL | **OpenAI-compatible API for Kizzy** |

## 🚀 Quick Start

### 1. Prerequisites
- **Kaggle account** (phone-verified for GPU)
- **ngrok account** (free) → get auth token from dashboard
- **Hugging Face Pro** (for gated models) → get token

### 2. Upload Notebook to Kaggle
1. Go to kaggle.com → **New Notebook**
2. **Settings** → **Accelerator** → **GPU T4 ×2**
3. **Settings** → **Secrets** → Add:
   - `NGROK_AUTH_TOKEN` = your ngrok token
   - `HF_TOKEN` = your Hugging Face token
4. **Settings** → **Internet** → **On**
5. Upload `lulu-kaggle-backend.ipynb` → **Run All**

### 3. Get Tunnel URL
After ~3-5 minutes, the last cell prints:
```
📋 KIZZY PROVIDER CONFIG
Provider: custom
Base URL: https://xxx.trycloudflare.com/v1
Model: huihui_ai/qwen2.5-abliterate:3b
API Key: ollama
```

### 4. Add to Kizzy
1. Open Kizzy → **Settings** → **Brain**
2. Provider: **Custom OpenAI-compatible endpoint**
3. Paste Base URL, Model, API Key
4. **Save** → **Health check** → TJ Mode now uses Kaggle backend

## 🎬 Video Generation (ComfyUI)
The notebook also starts ComfyUI with video models:
- **MiniMax H3** (T2V/I2V) — weights auto-download to `/kaggle/temp`
- **ComfyUI Manager** — install nodes via UI
- Tunnel URL printed for direct browser access

## 🔧 Model Options (Change in Config Cell)

| Model | Size | License | Best For |
|---|---|---|---|
| `huihui_ai/qwen2.5-abliterate:3b` | 3B | Apache 2.0 | **Fast chat/voice, uncensored** |
| `phi4-mini-heretic` | 3.8B | MIT | **Lowest refusals (5/100), 128K ctx** |
| `dolphin3:3b` | 3B | Apache 2.0 | **Conversational, roleplay** |
| `qwen2.5-coder:3b` | 3B | Apache 2.0 | **Coding + chat** |

## 💡 Pro Tips

### Static URL (Recommended)
1. ngrok Dashboard → **Static Domains** → Create free domain (e.g., `lulu-kizzy.ngrok-free.app`)
2. Set `STATIC_DOMAIN = "lulu-kizzy.ngrok-free.app"` in notebook
3. URL never changes → Kizzy config persists

### Auto-Start on Kaggle
- Notebook stops after 20 min idle or 11.5h session
- Re-run **Run All** to restart (takes ~2 min if cached)
- For persistent: use `kaggle-llm` Python package from local

### Local Fallback
When Kaggle quota exhausted, Kizzy falls back to:
- Local 1.7B (always works)
- NVIDIA Nemotron (your keys, free tier)

## 🔗 Kizzy Integration Points

| Kizzy Feature | Kaggle Backend |
|---|---|
| **TJ Mode chat** | Ollama via `/v1/chat/completions` |
| **Voice chat** | Same endpoint, streaming |
| **Video gen** | ComfyUI API at tunnel URL |
| **Computer use** | Local (your laptop) |
| **File ops** | Local (your laptop) |

## 📁 Files
- `lulu-kaggle-backend.ipynb` — Main Kaggle notebook
- `kizzy-kaggle-provider.js` — Kizzy provider integration (next step)

## ⚠️ Limits
- **30 GPU hours/week** on Kaggle free tier
- **~12 hour max session**
- **ngrok free tier**: 2-hour tunnels (use static domain or cloudflared)
- **No persistent storage** between sessions (weights re-download ~2 min)

## 🛠️ Next Steps
1. Run notebook on Kaggle
2. Add provider to Kizzy
3. Test TJ Mode → should be fast, uncensored, no repeating
4. Open ComfyUI tunnel for video generation
5. Build Lulu Studio frontend in Kizzy's Preview pane