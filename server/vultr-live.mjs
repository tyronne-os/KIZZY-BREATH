/* Kizzy Live on Vultr: one GPU server, up only while it is used.
   Money rules:
   - Nothing is created without { confirm: true }.
   - One server at a time (tag "storyville"). Stopped servers still bill, so "stop" always DESTROYS.
   - It is destroyed after IDLE_MIN quiet minutes, at the session limit, or if setup is not ready in BOOT_MIN.
   - On app start, a leftover server is picked up again and held to the same limits.
   The watchdog runs on this laptop: if the laptop sleeps or loses power, the server keeps billing.
   Wiring: no public ports but SSH (this IP only). SSH forwards 127.0.0.1:18001 to the server's throat,
   and the local relay on :8098 serves the call. The Vultr key never leaves this machine. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import net from 'node:net';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as byo from './providers.mjs';

const sh = promisify(execFile);
const API = 'https://api.vultr.com/v2';
const TAG = 'storyville';
const OS_ID = 1743; // Ubuntu 22.04 x64
const REGIONS = ['ord', 'atl', 'ewr', 'sjc'];
export const LIVE_PLANS = {
  a16: { id: 'vcg-a16-6c-60g-16vram', label: 'A16 16 GB', hourly: 0.471 },
  l40s: { id: 'vcg-l40s-16c-180g-48vram', label: 'L40S 48 GB', hourly: 1.671 },
  a100: { id: 'vcg-a100-12c-120g-80vram', label: 'A100 80 GB', hourly: 2.397 },
  a40: { id: 'vcg-a40-24c-120g-48vram', label: 'A40 48 GB', hourly: 1.712, regions: ['lax', 'lhr'] },
  /* CPU only, no GPU: for the TJ CPU test (prices read from Vultr 2026-11-28). */
  cpu12: { id: 'vhp-12c-24gb-amd', label: '12 vCPU 24 GB (CPU only)', hourly: 0.197 },
  cpu8: { id: 'vhp-8c-16gb-amd', label: '8 vCPU 16 GB (CPU only)', hourly: 0.132 },
  cpu8d: { id: 'voc-c-8c-16gb-150s-amd', label: '8 dedicated vCPU 16 GB (CPU only)', hourly: 0.219 },
};
/* A GPU is rented for live voice only; computer use and models stay on NVIDIA. */
export const NEEDS = { voice: { planKey: 'a16', label: 'live voice' } };
export const FREE_ROUTES = 'Computer use, builds and chat stay on NVIDIA, and her everyday voice runs on this laptop.';
export const needOf = (text) => (/\b(live voice|kizzy live|live call|call|talk|conversation|voice|persona ?plex)\b/i.test(String(text || '')) ? 'voice' : null);

const IDLE_MIN = 15;
const BOOT_MIN = 30;
const MAX_HOURS = 4;
export const LOCAL_PORT = 18001;
const CARD = 'You are Kizzy, a 40-year-old Black woman, CEO of Chalmette Operations and TJ\'s co-founder and partner. You talk like a real woman on a call: warm, quick, playful and direct. You laugh easily, say mm-hmm while he talks, and never sound like an assistant. Keep replies short and alive.';

export function cloudInit({ key, throatSource }) {
  const b64 = (s) => Buffer.from(s).toString('base64');
  const run = `import sys, time
sys.path.insert(0, '/opt/kizzy')
import throat
t = throat.new_throat(${JSON.stringify(key)}, card=${JSON.stringify(CARD)})
throat.serve(t, 8001)
while True:
    time.sleep(3600)
`;
  const start = `#!/bin/bash
set -e
exec >> /var/log/kizzy.log 2>&1
mkdir -p /var/lib/storyville
say() { echo "$1" > /var/lib/storyville/phase; echo "== $1"; }
fail() { say "failed: $1"; exit 1; }
say "installing packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq git python3-venv libopus-dev curl zstd rsync
command -v nvidia-smi >/dev/null || fail "no NVIDIA driver on this image"
nvidia-smi || fail "the GPU is not answering"
say "installing PersonaPlex"
GIT_LFS_SKIP_SMUDGE=1 git clone -q https://huggingface.co/brianmatzelle/personaplex-7b-v1-bnb-4bit /opt/pplex
python3 -m venv /opt/ppenv
/opt/ppenv/bin/pip install -q --upgrade pip
/opt/ppenv/bin/pip install -q torch==2.4.1 --index-url https://download.pytorch.org/whl/cu121
/opt/ppenv/bin/pip install -q /opt/pplex/moshi bitsandbytes==0.44.1 accelerate
say "waiting for the model key"
for i in $(seq 1 600); do [ -s /root/.hf_token ] && break; sleep 2; done
[ -s /root/.hf_token ] || fail "no Hugging Face token arrived"
say "loading the voice model"
HF_TOKEN="$(cat /root/.hf_token)" nohup /opt/ppenv/bin/python -m moshi.server --host 127.0.0.1 --port 8998 --quantize-4bit > /var/log/personaplex.log 2>&1 &
nohup python3 /opt/kizzy/run.py > /var/log/throat.log 2>&1 &
for i in $(seq 1 600); do (echo > /dev/tcp/127.0.0.1/8998) 2>/dev/null && break; sleep 3; done
(echo > /dev/tcp/127.0.0.1/8998) 2>/dev/null || fail "PersonaPlex did not start, see /var/log/personaplex.log"
rm -f /root/.hf_token
say "ready"
`;
  return `#!/bin/bash
mkdir -p /opt/kizzy
echo ${b64(throatSource)} | base64 -d > /opt/kizzy/throat.py
echo ${b64(run)} | base64 -d > /opt/kizzy/run.py
echo ${b64(start)} | base64 -d > /opt/kizzy/start.sh
chmod 700 /opt/kizzy/*.py /opt/kizzy/start.sh
nohup /opt/kizzy/start.sh &
`;
}

/* Money goes on two things: how she sounds (Kizzy) and how TJ looks on screen (Kizzy Vanity). */
export const VOICE = {
  tag: TAG, state: 'vultr-live.json', label: 'kizzy-live', stopWords: 'stop Kizzy Live', planKey: 'a16', needsToken: true,
  localPort: LOCAL_PORT, remotePort: 8001, idleMin: IDLE_MIN, outDirs: ['/root/kizzy-out', '/root/SwarmUI/Output'],
  userData: ({ key, root }) => cloudInit({ key, throatSource: fs.readFileSync(path.join(root, 'kaggle', 'throat.py'), 'utf8') }),
};
export const VANITY_PORT = 18188;
/* Owner's cap: no GPU over this per hour. */
export const CAP_HOURLY = 0.8;
export function vanityInit() {
  return `#!/bin/bash
exec >> /var/log/vanity.log 2>&1
mkdir -p /var/lib/storyville
say() { echo "$1" > /var/lib/storyville/phase; echo "== $1"; }
trap 'say "failed: see /var/log/vanity.log"' ERR
set -e
say "installing packages"
export DEBIAN_FRONTEND=noninteractive HOME=/root
apt-get update -qq && apt-get install -y -qq git python3-full python3-pip python3-venv rsync ffmpeg wget
nvidia-smi
say "installing SwarmUI"
git clone -q --depth 1 https://github.com/mcmonkeyprojects/SwarmUI /root/SwarmUI
cd /root/SwarmUI
./launchtools/linux-dotnet-install.sh
say "starting SwarmUI"
nohup ./launch-linux.sh --launch_mode none --host 127.0.0.1 --port 7801 > /var/log/swarm.log 2>&1 &
for i in $(seq 1 400); do (echo > /dev/tcp/127.0.0.1/7801) 2>/dev/null && break; sleep 3; done
(echo > /dev/tcp/127.0.0.1/7801) 2>/dev/null
say "ready"
`;
}
/* Kizzy Loft on our own Vultr GPU: the same Lite model and app as the free Space, public weights, no token. */
export const LOFT_PORT = 18786;
export function loftInit(root) {
  const read = (f) => fs.readFileSync(path.join(root, 'beryl-vanity', 'lite', f), 'utf8');
  /* 16 GB card: the text encoders do not fit beside the rest, so they read the prompt in ordinary memory (58 GB) and
     only the result goes to the card. */
  const app = read('app.py').replace('pipe.to("cuda")', [
    'te, te2 = pipe.text_encoder, pipe.text_encoder_2',
    'pipe.register_modules(text_encoder=None, text_encoder_2=None)',
    'pipe.enable_model_cpu_offload()',
    'pipe.register_modules(text_encoder=te, text_encoder_2=te2)',
    'pipe._exclude_from_cpu_offload = list(pipe._exclude_from_cpu_offload) + ["text_encoder", "text_encoder_2"]',
    '_embeds = type(pipe)._get_prompt_embeds',
    'def _cpu_embeds(prompt, tokenizer, text_encoder, tokenizer_2, text_encoder_2, max_sequence_length, device):',
    '    import gc',
    '    for part in (pipe.transformer, pipe.vae, getattr(pipe, "audio_vae", None), getattr(pipe, "vocoder", None)):',
    '        if part is not None: part.to("cpu")  # the last render must be off the card before the next one',
    '    gc.collect()',
    '    torch.cuda.empty_cache()',
    '    with torch.no_grad():',
    '        out = _embeds(prompt, tokenizer, text_encoder, tokenizer_2, text_encoder_2, max_sequence_length, torch.device("cpu"))',
    '    return tuple(None if x is None else x.to("cuda") for x in out)',
    'pipe._get_prompt_embeds = _cpu_embeds',
    'pipe.vae.enable_tiling(tile_sample_min_height=256, tile_sample_min_width=256, tile_sample_stride_height=192, tile_sample_stride_width=192, tile_sample_min_num_frames=32, tile_sample_stride_num_frames=24)  # decoding in pieces fits the 16 GB card',
  ].join('\n'));
  const b64 = (t) => Buffer.from(t).toString('base64');
  return `#!/bin/bash
exec >> /var/log/loft.log 2>&1
mkdir -p /var/lib/storyville /opt/loft /root/kizzy-out
say() { echo "$1" > /var/lib/storyville/phase; echo "== $1"; }
trap 'say "failed: $(tail -n 4 /var/log/loft.log | tr "\\n" " " | tail -c 300)"' ERR
set -e
say "installing packages"
export DEBIAN_FRONTEND=noninteractive HOME=/root
apt-get update -qq && apt-get install -y -qq python3-venv rsync ffmpeg
nvidia-smi
echo ${b64(app)} | base64 -d > /opt/loft/app.py
echo ${b64(read('requirements.txt'))} | base64 -d > /opt/loft/requirements.txt
say "getting Python 3.12"
python3 -m venv /opt/uv
/opt/uv/bin/pip install -q uv
/opt/uv/bin/uv venv -q --python 3.12 /opt/loftenv
say "installing the model software"
/opt/uv/bin/uv pip install -q --python /opt/loftenv/bin/python -r /opt/loft/requirements.txt gradio==6.32.0 spaces
say "loading Kizzy Loft (27 GB download)"
cd /opt/loft && PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True GRADIO_SERVER_NAME=127.0.0.1 GRADIO_SERVER_PORT=7860 nohup /opt/loftenv/bin/python app.py > /var/log/loft-app.log 2>&1 &
for i in $(seq 1 600); do (echo > /dev/tcp/127.0.0.1/7860) 2>/dev/null && break; sleep 3; done
(echo > /dev/tcp/127.0.0.1/7860) 2>/dev/null
say "ready"
`;
}
export const LOFT = {
  tag: 'loft-gpu', state: 'vultr-loft.json', label: 'kizzy-loft', stopWords: 'stop the loft server', planKey: 'a16', needsToken: false,
  localPort: LOFT_PORT, remotePort: 7860, idleMin: 20, outDirs: ['/root/kizzy-out'],
  userData: ({ root }) => loftInit(root),
};

/* Kizzy Highclere on our own GPU. The owner's cap for this tier is $3.50 an hour. */
export const HIGHCLERE_PORT = 18787;
export function highclereInit(root) {
  const app = fs.readFileSync(path.join(root, 'beryl-vanity', 'highclere', 'app.py'), 'utf8');
  const reqs = fs.readFileSync(path.join(root, 'beryl-vanity', 'lite', 'requirements.txt'), 'utf8');
  const b64 = (t) => Buffer.from(t).toString('base64');
  return `#!/bin/bash
exec >> /var/log/highclere.log 2>&1
mkdir -p /var/lib/storyville /opt/hc /root/kizzy-out
say() { echo "$1" > /var/lib/storyville/phase; echo "== $1"; }
trap 'say "failed: $(tail -n 4 /var/log/highclere.log | tr "\\n" " " | tail -c 300)"' ERR
set -e
say "installing packages"
export DEBIAN_FRONTEND=noninteractive HOME=/root
apt-get update -qq && apt-get install -y -qq python3-venv rsync ffmpeg
nvidia-smi
echo ${b64(app)} | base64 -d > /opt/hc/app.py
echo ${b64(reqs)} | base64 -d > /opt/hc/requirements.txt
say "getting Python 3.12"
python3 -m venv /opt/uv
/opt/uv/bin/pip install -q uv
/opt/uv/bin/uv venv -q --python 3.12 /opt/hcenv
say "installing the model software"
/opt/uv/bin/uv pip install -q --python /opt/hcenv/bin/python -r /opt/hc/requirements.txt gradio==6.32.0
say "loading Kizzy Highclere (large download)"
cd /opt/hc && GRADIO_SERVER_NAME=127.0.0.1 GRADIO_SERVER_PORT=7860 nohup /opt/hcenv/bin/python app.py > /var/log/highclere-app.log 2>&1 &
for i in $(seq 1 900); do (echo > /dev/tcp/127.0.0.1/7860) 2>/dev/null && break; sleep 3; done
(echo > /dev/tcp/127.0.0.1/7860) 2>/dev/null
say "ready"
`;
}
export const HIGHCLERE = {
  tag: 'highclere-gpu', state: 'vultr-highclere.json', label: 'kizzy-highclere', stopWords: 'stop the highclere server', planKey: 'a100', needsToken: false,
  localPort: HIGHCLERE_PORT, remotePort: 7860, idleMin: 15, bootMin: 45, capHourly: 3.5, outDirs: ['/root/kizzy-out'],
  userData: ({ root }) => highclereInit(root),
};

/* TJ CPU test: TJ mode's own model on a rented CPU server of ours, reached only through the SSH tunnel.
   Ollama listens on the server's own loopback; nothing about it is public. */
export const TJCPU_PORT = 18434;
export const TJCPU_BASE = 'hf.co/bartowski/mlabonne_gemma-3-12b-it-abliterated-GGUF:Q4_K_M'; // Gemma 3 12B, unfiltered, sees pictures
export function tjCpuInit(root, base = TJCPU_BASE) {
  const modelfile = `FROM ${base}\nPARAMETER num_ctx 24576\nPARAMETER temperature 0.8\n`;
  return `#!/bin/bash
exec >> /var/log/tjcpu.log 2>&1
mkdir -p /var/lib/storyville /opt/tj /root/kizzy-out
say() { echo "$1" > /var/lib/storyville/phase; echo "== $1"; }
trap 'say "failed: $(tail -n 4 /var/log/tjcpu.log | tr "\\n" " " | tail -c 300)"' ERR
set -e
export DEBIAN_FRONTEND=noninteractive HOME=/root
say "installing packages"
apt-get update -qq && apt-get install -y -qq curl zstd rsync
echo ${Buffer.from(modelfile).toString('base64')} | base64 -d > /opt/tj/Modelfile
say "installing the model runner"
curl -fsSL https://ollama.com/install.sh | sh
# The service can restart right after install, so wait for it, start it by hand if needed, and retry.
export OLLAMA_MODELS=\${OLLAMA_MODELS:-/usr/share/ollama/.ollama/models}
up() { curl -sf -o /dev/null --max-time 3 http://127.0.0.1:11434/api/version; }
systemctl enable --now ollama || true
sleep 8
for i in $(seq 1 30); do up && break; sleep 2; done
if ! up; then mkdir -p /root/models; OLLAMA_MODELS=/root/models nohup ollama serve > /var/log/ollama-serve.log 2>&1 & sleep 5; fi
say "downloading her model"
mkdir -p /etc/systemd/system/ollama.service.d
printf '[Service]\\nEnvironment=OLLAMA_KEEP_ALIVE=-1\\n' > /etc/systemd/system/ollama.service.d/keep.conf
systemctl daemon-reload; systemctl restart ollama; sleep 8
got=""
for i in 1 2 3 4 5 6; do
  if ollama pull ${base}; then got=1; break; fi
  sleep 15; up || systemctl restart ollama || true; sleep 5
done
[ -n "$got" ] || { say "failed: model download. $( (journalctl -u ollama -n 6 --no-pager 2>/dev/null; tail -n 4 /var/log/ollama-serve.log 2>/dev/null) | tr "\\n" " " | tail -c 300)"; exit 1; }
ollama create kizzy-gemma -f /opt/tj/Modelfile
say "loading her model"
curl -sf --max-time 900 http://127.0.0.1:11434/api/generate -d '{"model":"kizzy-gemma","prompt":"hi","stream":false,"options":{"num_predict":1}}' >/dev/null
say "ready"
`;
}
export const TJCPU = {
  tag: 'tj-cpu', state: 'vultr-tjcpu.json', label: 'kizzy-tj', stopWords: 'stop the TJ server', planKey: 'a16', needsToken: false,
  localPort: TJCPU_PORT, remotePort: 11434, idleMin: 20, outDirs: ['/root/kizzy-out'],
  userData: ({ root }) => tjCpuInit(root),
};

/* TJ talker: our own GPU server running the same live-voice app as the Space (typed or spoken words in, her voice
   out, sentence by sentence), with a model that can see. Reached only through the SSH tunnel. */
export const TJTALK_PORT = 18860;
export const TJTALK_MODEL = 'hf.co/bartowski/mlabonne_gemma-3-12b-it-abliterated-GGUF:Q4_K_M';
export function tjTalkInit(root) {
  const app = fs.readFileSync(path.join(root, 'voice-space', 'app.py'), 'utf8');
  const modelfile = `FROM ${TJTALK_MODEL}\nPARAMETER num_ctx 8192\n`;
  const b64 = (t) => Buffer.from(t).toString('base64');
  return `#!/bin/bash
exec >> /var/log/tjtalk.log 2>&1
mkdir -p /var/lib/storyville /opt/talk /root/kizzy-out
say() { echo "$1" > /var/lib/storyville/phase; echo "== $1"; }
trap 'say "failed: $(tail -n 4 /var/log/tjtalk.log | tr "\\n" " " | tail -c 300)"' ERR
set -e
export DEBIAN_FRONTEND=noninteractive HOME=/root
say "installing packages"
apt-get update -qq && apt-get install -y -qq curl zstd rsync ffmpeg libsndfile1 build-essential python3-venv
nvidia-smi
echo ${b64(app)} | base64 -d > /opt/talk/app.py
echo ${b64(modelfile)} | base64 -d > /opt/talk/Modelfile
say "installing the model runner"
curl -fsSL https://ollama.com/install.sh | sh
systemctl enable --now ollama || true
say "installing hearing and voice"
python3 -m venv /opt/uv && /opt/uv/bin/pip install -q uv
/opt/uv/bin/uv venv -q --python 3.11 /opt/talkenv
/opt/uv/bin/uv pip install -q --python /opt/talkenv/bin/python chatterbox-tts==0.1.7 faster-whisper==1.2.1 silero-vad fastapi "uvicorn[standard]" httpx "setuptools<81"
site=/opt/talkenv/lib/python3.11/site-packages/nvidia
say "downloading her models"
cd /opt/talk && LD_LIBRARY_PATH=$site/cublas/lib:$site/cudnn/lib KIZZY_MODEL_PULL=${TJTALK_MODEL} OLLAMA_KEEP_ALIVE=-1 nohup /opt/talkenv/bin/uvicorn app:app --host 127.0.0.1 --port 7860 > /var/log/tjtalk-app.log 2>&1 &
for i in $(seq 1 600); do
  h="$(curl -s -m 3 http://127.0.0.1:7860/health || true)"
  case "$h" in *'"ready":true'*) say "ready"; exit 0;; *'"stage":"failed"'*) say "failed: $(echo "$h" | cut -c1-300)"; exit 1;; esac
  case "$h" in *'"stage":'*) say "$(echo "$h" | sed 's/.*"stage":"\\([^"]*\\)".*/\\1/')";; esac
  sleep 4
done
say "failed: not ready in 40 minutes"
`;
}
export const TJTALK = {
  tag: 'tj-talk', state: 'vultr-tjtalk.json', label: 'kizzy-tj-talk', stopWords: 'stop the TJ server', planKey: 'a16', needsToken: false,
  localPort: TJTALK_PORT, remotePort: 7860, idleMin: 20, bootMin: 45, outDirs: ['/root/kizzy-out'],
  userData: ({ root }) => tjTalkInit(root),
};

/* The second brain for TJ mode (TJ's test, 2026-11-28): Huihui Qwen3.5 27B on an A40. Same server, same everything
   else; only the model and the card differ. TJ allowed up to $1.80 an hour for this test. */
export const TJBIG_BASE = 'hf.co/mradermacher/Huihui-Qwen3.5-27B-abliterated-GGUF:Q4_K_M';
export const TJBIG = { ...TJCPU, planKey: 'a40', bootMin: 40, capHourly: 1.8, userData: ({ root }) => tjCpuInit(root, TJBIG_BASE) };

/* The smaller brother of the big brain (TJ's test, 2026-11-28 CST): Huihui Qwen3.5 9B, 6.6 GB, on the usual A16.
   Pulled from the author's own listing so the chat template comes with it. */
export const TJSMALL_BASE = 'huihui_ai/qwen3.5-abliterated:9b';
export const TJSMALL = { ...TJCPU, userData: ({ root }) => tjCpuInit(root, TJSMALL_BASE) };

/* HOLLA's voice server: Qwen3-TTS (design, copy, ready-made) on our own A16, loopback only, through the tunnel. */
export const HOLLAVOICE_PORT = 18870;
export function hollaVoiceInit(root) {
  const app = fs.readFileSync(path.join(root, 'voice-qwen', 'app.py'), 'utf8');
  return `#!/bin/bash
exec >> /var/log/hollavoice.log 2>&1
mkdir -p /var/lib/storyville /opt/hv /root/kizzy-out
say() { echo "$1" > /var/lib/storyville/phase; echo "== $1"; }
trap 'say "failed: $(tail -n 4 /var/log/hollavoice.log | tr "\\n" " " | tail -c 300)"' ERR
set -e
export DEBIAN_FRONTEND=noninteractive HOME=/root
say "installing packages"
apt-get update -qq && apt-get install -y -qq curl ffmpeg libsndfile1 sox python3-venv build-essential
nvidia-smi
echo ${Buffer.from(app).toString('base64')} | base64 -d > /opt/hv/app.py
say "installing the voice software"
python3 -m venv /opt/uv && /opt/uv/bin/pip install -q uv
/opt/uv/bin/uv venv -q --python 3.12 /opt/hvenv
/opt/uv/bin/uv pip install -q --python /opt/hvenv/bin/python qwen-tts==0.1.1 fastapi "uvicorn[standard]" soundfile
say "downloading the three voice models (about 12 GB)"
cd /opt/hv && nohup /opt/hvenv/bin/uvicorn app:app --host 127.0.0.1 --port 7860 > /var/log/hollavoice-app.log 2>&1 &
for i in $(seq 1 480); do curl -sf -m 3 -o /dev/null http://127.0.0.1:7860/health && { say "ready"; exit 0; }; pgrep -f "uvicorn app:app" >/dev/null || { say "failed: $(tail -n 4 /var/log/hollavoice-app.log | tr "\\n" " " | tail -c 300)"; exit 1; }; sleep 5; done
say "failed: not ready in 40 minutes"
`;
}
export const HOLLAVOICE = {
  tag: 'holla-voice', state: 'vultr-hollavoice.json', label: 'kizzy-holla', stopWords: 'stop the voice server', planKey: 'a16', needsToken: false,
  localPort: HOLLAVOICE_PORT, remotePort: 7860, idleMin: 20, bootMin: 45, outDirs: ['/root/kizzy-out'],
  userData: ({ root }) => hollaVoiceInit(root),
};

export const VANITY = {
  tag: 'beryl-gpu', state: 'vultr-vanity.json', label: 'beryl-vanity', stopWords: 'stop the Vanity server', planKey: 'a16', needsToken: false,
  localPort: VANITY_PORT, remotePort: 7801, idleMin: 20, outDirs: ['/root/SwarmUI/Output'],
  userData: () => vanityInit(),
  /* A generation running or waiting in SwarmUI keeps the server alive. */
  busy: async (f) => {
    const call = async (route, body) => (await f(`http://127.0.0.1:${VANITY_PORT}/API/${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000) })).json();
    try { const { session_id: id } = await call('GetNewSession', {}); const st = (await call('GetCurrentStatus', { session_id: id })).status; return (st?.live_gens || 0) + (st?.waiting_gens || 0) > 0; }
    catch { return false; }
  },
};

export function vultrLive({ dataDir, root, onUsage, vaultDir = path.join(os.homedir(), 'vault', 'renders'), fetchImpl = fetch, keyOf = () => byo.keyOf('vultr'), exec = sh, spawnImpl = spawn,
  sshDir = path.join(os.homedir(), '.config', 'kizzy', 'ssh'),
  tokenFile = path.join(os.homedir(), '.config', 'kizzy', 'hf-readonly'), tickMs = 30000, myIp, kind = VOICE } = {}) {
  const K = kind;
  const file = path.join(dataDir, K.state);
  const logFile = path.join(dataDir, 'power-log.jsonl');
  const keyPath = path.join(sshDir, 'vultr_ed25519');
  let s = (() => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } })();
  let tunnel = null, busy = false, ticking = false;

  const save = () => { fs.writeFileSync(file + '.tmp', JSON.stringify(s, null, 2), { mode: 0o600 }); fs.renameSync(file + '.tmp', file); };
  const log = (text, kind = 'info') => { try { fs.appendFileSync(logFile, JSON.stringify({ at: Date.now(), source: 'vultr', kind, text }) + '\n', { mode: 0o600 }); } catch {} };

  async function api(method, route, body, okMissing = false) {
    const key = keyOf();
    if (!key) throw new Error('no Vultr key saved (Providers, Vultr)');
    const r = await fetchImpl(API + route, {
      method, signal: AbortSignal.timeout(30000),
      headers: { authorization: 'Bearer ' + key, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (okMissing && r.status === 404) return null;
    if (r.status === 401 || r.status === 403) throw new Error('Vultr refused the key, or this computer’s IP is not allowed');
    const text = await r.text();
    const d = text ? JSON.parse(text) : {};
    if (!r.ok) throw new Error(`Vultr ${r.status}: ${String(d.error || '').slice(0, 200)}`);
    return d;
  }

  const tagged = async () => ((await api('GET', `/instances?tag=${K.tag}&per_page=100`)).instances || []);

  async function ensureSshKey() {
    fs.mkdirSync(sshDir, { recursive: true, mode: 0o700 });
    if (!fs.existsSync(keyPath)) await exec('ssh-keygen', ['-t', 'ed25519', '-N', '', '-C', 'kizzy-vultr', '-f', keyPath]);
    const pub = fs.readFileSync(keyPath + '.pub', 'utf8').trim();
    const have = (await api('GET', '/ssh-keys?per_page=500')).ssh_keys || [];
    const found = have.find((k) => k.ssh_key.split(/\s+/)[1] === pub.split(/\s+/)[1]);
    return found ? found.id : (await api('POST', '/ssh-keys', { name: 'kizzy-vultr', ssh_key: pub })).ssh_key.id;
  }

  async function ensureFirewall() {
    const ip = myIp ? await myIp() : (await (await fetchImpl('https://api.ipify.org', { signal: AbortSignal.timeout(10000) })).text()).trim();
    if (!net.isIPv4(ip)) throw new Error('could not learn this computer’s IP address');
    const groups = (await api('GET', '/firewalls?per_page=500')).firewall_groups || [];
    const g = groups.find((x) => x.description === K.tag) || (await api('POST', '/firewalls', { description: K.tag })).firewall_group;
    const rules = (await api('GET', `/firewalls/${g.id}/rules?per_page=500`)).firewall_rules || [];
    for (const r of rules) if (!(r.port === '22' && r.subnet === ip && r.subnet_size === 32)) await api('DELETE', `/firewalls/${g.id}/rules/${r.id}`);
    if (!rules.some((r) => r.port === '22' && r.subnet === ip && r.subnet_size === 32)) {
      await api('POST', `/firewalls/${g.id}/rules`, { ip_type: 'v4', protocol: 'tcp', port: '22', subnet: ip, subnet_size: 32 });
    }
    return g.id;
  }

  async function pickRegion(planId) {
    const regions = Object.values(LIVE_PLANS).find((x) => x.id === planId)?.regions || (planId === LIVE_PLANS.l40s.id ? ['atl'] : REGIONS);
    // availability is checked region by region
    for (const r of regions) {
      const a = await api('GET', `/regions/${r}/availability`);
      if ((a.available_plans || []).includes(planId)) return r;
    }
    return null;
  }

  /* What to rent for a need: price, stock and whether the credit covers it. Looks only; creates nothing. */
  async function quote(need, hours = 2) {
    const n = NEEDS[need];
    if (!n) return { ok: true, need: null, say: `${FREE_ROUTES} A server is only for live voice.` };
    const plan = LIVE_PLANS[n.planKey], span = Math.min(MAX_HOURS, Math.max(1, Number(hours) || 2));
    const out = { ok: true, need, planKey: n.planKey, plan: plan.label, hourly: plan.hourly, hours: span, maxUsd: Math.round(plan.hourly * span * 100) / 100 };
    const acct = (await api('GET', '/account')).account;
    out.credit = Math.round(Math.max(0, -(Number(acct.balance) || 0) - (Number(acct.pending_charges) || 0)) * 100) / 100;
    out.region = await pickRegion(plan.id);
    out.say = !out.region ? `${plan.label} is out of stock right now.`
      : out.credit < out.maxUsd ? `Credit is $${out.credit.toFixed(2)}, short of $${out.maxUsd.toFixed(2)} for ${span} hours.`
      : `For ${n.label} I would rent the ${plan.label} at $${plan.hourly.toFixed(2)} an hour, at most $${out.maxUsd.toFixed(2)}. Say confirm, or no.`;
    out.canStart = !!out.region && out.credit >= out.maxUsd;
    return out;
  }

  function status() {
    const plan = LIVE_PLANS[s.planKey] || LIVE_PLANS[K.planKey];
    const up = !!s.instanceId;
    const hours = up ? (Date.now() - s.startedAt) / 3600000 : 0;
    return {
      ok: true, up, ready: s.phase === 'ready' && !!tunnel, phase: up ? s.phase : 'off', error: s.error || '',
      need: up ? 'voice' : null, voice: true,
      plan: plan.label, hourly: plan.hourly, spentUsd: up ? Math.ceil(hours) * plan.hourly : 0,
      destroyAt: up ? s.deadline : null, idleLimitMin: K.idleMin, maxHours: MAX_HOURS,
      startedAt: up ? s.startedAt : null, idleAt: up && s.readyAt ? s.lastActive + K.idleMin * 60000 : null,
      setupSeconds: up && s.readyAt ? Math.round((s.readyAt - s.startedAt) / 1000) : null,
      hasModelToken: fs.existsSync(tokenFile), hasKey: !!keyOf(),
      plans: Object.fromEntries(Object.entries(LIVE_PLANS).map(([k, v]) => [k, { label: v.label, hourly: v.hourly }])),
    };
  }

  async function start({ confirm, need = 'voice', plan: chosen, hours = 2 } = {}) {
    if (confirm !== true) throw new Error('confirm the price first');
    if (busy || s.instanceId) throw new Error('a server is already up or starting');
    const wants = K.needsToken ? NEEDS[need] : { planKey: K.planKey };
    if (!wants) throw new Error('a server is only for live voice');
    const planKey = chosen || wants.planKey;
    const plan = LIVE_PLANS[planKey];
    if (!plan) throw new Error('unknown plan');
    const cap = K.capHourly || CAP_HOURLY;
    if (plan.hourly > cap) throw new Error(`${plan.label} is $${plan.hourly} an hour, over your $${cap.toFixed(2)} cap`);
    if (K.needsToken && !fs.existsSync(tokenFile)) throw new Error(`save a read-only Hugging Face token in ${tokenFile} first: the voice model is gated`);
    busy = true;
    try {
      const span = Math.min(MAX_HOURS, Math.max(1, Number(hours) || 2));
      const stray = await tagged();
      if (stray.length) throw new Error(`a ${K.tag} server already exists on Vultr. Say "${K.stopWords}" to destroy it`);
      const acct = (await api('GET', '/account')).account;
      const credit = Math.max(0, -(Number(acct.balance) || 0) - (Number(acct.pending_charges) || 0));
      if (credit < plan.hourly * span) throw new Error(`credit is $${credit.toFixed(2)}, less than this session's $${(plan.hourly * span).toFixed(2)}`);
      const region = await pickRegion(plan.id);
      if (!region) throw new Error(`${plan.label} has no capacity right now`);
      const sshKeyId = await ensureSshKey();
      const firewallId = await ensureFirewall();
      const key = crypto.randomBytes(32).toString('hex');
      const made = await api('POST', '/instances', {
        region, plan: plan.id, os_id: OS_ID, label: K.label, tags: [K.tag], sshkey_id: [sshKeyId], firewall_group_id: firewallId,
        backups: 'disabled', user_data: Buffer.from(K.userData({ key, root })).toString('base64'),
      });
      const now = Date.now();
      s = { instanceId: made.instance.id, need, planKey, region, key, startedAt: now, deadline: now + span * 3600000, lastActive: now, phase: 'server booting', ip: '', tokenSent: false };
      save();
      log(`Vultr ${plan.label} created in ${region} at $${plan.hourly}/h, destroys by ${new Date(s.deadline).toLocaleTimeString()}`, 'on');
      return status();
    } finally { busy = false; }
  }

  function closeTunnel() { try { tunnel?.kill(); } catch {} tunnel = null; }

  /* Destroy means gone: delete, then ask until Vultr says it no longer exists. */
  async function destroy(id) {
    await api('DELETE', `/instances/${id}`, null, true);
    for (let i = 0; i < 5; i++) {
      if (!(await api('GET', `/instances/${id}`, null, true))) return true;
      await new Promise((ok) => setTimeout(ok, tickMs > 1000 ? 3000 : 5));
      await api('DELETE', `/instances/${id}`, null, true);
    }
    return false;
  }

  /* KIZZY STEALTH rule 1: bring every finished file home and check it landed before the server is destroyed. */
  const REMOTE_OUT = K.outDirs;
  async function pullToVault() {
    if (!s.instanceId || !s.ip || !['ready', 'found running'].includes(s.phase)) return { files: 0 };
    const { stdout } = await exec('ssh', [...sshArgs(), `root@${s.ip}`, `find ${REMOTE_OUT.join(' ')} -type f -size +0 2>/dev/null; true`]);
    const files = String(stdout).split('\n').filter((l) => REMOTE_OUT.some((d) => l.startsWith(d + '/')));
    if (!files.length) return { files: 0 };
    const dest = path.join(vaultDir, `${new Date(s.startedAt).toISOString().slice(0, 10)}-${String(s.instanceId).slice(0, 8)}`);
    fs.mkdirSync(dest, { recursive: true, mode: 0o700 });
    for (const dir of REMOTE_OUT.filter((d) => files.some((f) => f.startsWith(d + '/')))) {
      await exec('rsync', ['-a', '--protect-args', '-e', `ssh ${sshArgs().join(' ')}`, `root@${s.ip}:${dir}/`, `${path.join(dest, path.basename(dir))}/`], { timeout: 1800000 });
    }
    const missing = files.filter((f) => {
      const dir = REMOTE_OUT.find((d) => f.startsWith(d + '/'));
      try { return !fs.statSync(path.join(dest, path.basename(dir), f.slice(dir.length + 1))).size; } catch { return true; }
    });
    if (missing.length) throw new Error(`${missing.length} of ${files.length} files did not arrive`);
    log(`Copied ${files.length} files to ${dest}`, 'info');
    return { files: files.length, dest };
  }

  /* Rule 2: snapshots and block volumes keep billing after the server is gone, so say if any exist. */
  async function leftovers() {
    const count = async (route, key) => { try { return ((await api('GET', route))[key] || []).length; } catch { return null; } };
    return { snapshots: await count('/snapshots?per_page=100', 'snapshots'), volumes: await count('/blocks?per_page=100', 'blocks') };
  }

  async function stop(why = 'you asked', { force = false } = {}) {
    /* A Bye pressed while the server is still being created waits for it to exist, then destroys it. */
    for (let i = 0; busy && i < 360; i++) await new Promise((ok) => setTimeout(ok, tickMs > 1000 ? 500 : 5));
    /* The session limit is the money cap, so it destroys even if the copy fails. Everything else waits for the files. */
    try {
      /* A forced stop never sits copying for long while the meter runs. */
      let late;
      await Promise.race([pullToVault(), ...(force ? [new Promise((_, no) => { late = setTimeout(() => no(new Error('copying took too long')), 60000); })] : [])]).finally(() => clearTimeout(late));
    }
    catch (e) {
      if (!force && why !== 'session limit') {
        s.error = `Not destroyed: your files could not be copied home (${String(e.message).slice(0, 120)}). Say "destroy it anyway" to lose them.`;
        save(); log(s.error, 'info'); throw new Error(s.error);
      }
      log(`Destroying without a full copy (${why}): ${String(e.message).slice(0, 120)}`, 'info');
    }
    closeTunnel();
    const ids = new Set((await tagged()).map((i) => i.id));
    if (s.instanceId) ids.add(s.instanceId);
    let all = true;
    for (const id of ids) all = (await destroy(id).catch(() => false)) && all;
    if (!all) { s.error = 'destroy not confirmed, retrying. Check console.vultr.com'; s.deadline = 0; save(); log(s.error, 'info'); throw new Error(s.error); }
    if (s.instanceId) {
      log(`Vultr server destroyed (${why})`, 'off');
      const plan = LIVE_PLANS[s.planKey] || LIVE_PLANS.a16;
      try { onUsage?.({ service: 'Vultr GPU server', provider: 'Vultr', what: `${plan.label} for ${s.need || 'voice'}, ${why}`, units: { minutes: (Date.now() - s.startedAt) / 60000 }, ref: s.instanceId }); } catch {}
    }
    s = {}; save();
    const left = await leftovers();
    if (left.snapshots || left.volumes) log(`Still billing storage: ${left.snapshots || 0} snapshots, ${left.volumes || 0} volumes`, 'info');
    return { ...status(), leftovers: left };
  }

  const sshArgs = () => ['-i', keyPath, '-o', 'StrictHostKeyChecking=accept-new', '-o', `UserKnownHostsFile=${path.join(sshDir, 'known_' + s.instanceId)}`,
    '-o', 'ConnectTimeout=10', '-o', 'BatchMode=yes'];

  function sendToken() {
    return new Promise((resolve, reject) => {
      const c = spawnImpl('ssh', [...sshArgs(), `root@${s.ip}`, 'umask 077; cat > /root/.hf_token'], { stdio: ['pipe', 'ignore', 'ignore'] });
      c.on('error', reject);
      c.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('ssh not ready'))));
      c.stdin.end(fs.readFileSync(tokenFile, 'utf8').trim() + '\n');
    });
  }

  function openTunnel() {
    if (tunnel) return;
    tunnel = spawnImpl('ssh', [...sshArgs(), '-N', '-o', 'ExitOnForwardFailure=yes', '-o', 'ServerAliveInterval=20',
      '-L', `127.0.0.1:${K.localPort}:127.0.0.1:${K.remotePort}`, `root@${s.ip}`], { stdio: 'ignore' });
    const mine = tunnel;
    mine.on('exit', () => { if (tunnel === mine) tunnel = null; });
    mine.on('error', () => { if (tunnel === mine) tunnel = null; });
  }

  async function tick() {
    if (ticking) return;
    ticking = true;
    try {
      if (!s.instanceId) return;
      const now = Date.now();
      if (now >= s.deadline) return void await stop('session limit');
      if (s.phase === 'ready' && K.busy && tunnel && await K.busy(fetchImpl)) { s.lastActive = Date.now(); save(); }
      if (s.phase === 'ready' && Date.now() - s.lastActive > K.idleMin * 60000 && now - s.lastActive > K.idleMin * 60000) return void await stop(`${K.idleMin} quiet minutes`);
      if (s.phase !== 'ready' && now - s.startedAt > (K.bootMin || BOOT_MIN) * 60000) return void await stop(`not ready after ${K.bootMin || BOOT_MIN} minutes: ${s.phase}`);
      const inst = await api('GET', `/instances/${s.instanceId}`, null, true);
      if (!inst) { log('Vultr server is gone', 'off'); closeTunnel(); s = {}; save(); return; }
      const i = inst.instance;
      if (!i.main_ip || i.main_ip === '0.0.0.0' || i.status !== 'active') { s.phase = 'server booting'; save(); return; }
      s.ip = i.main_ip;
      try {
        if (K.needsToken && !s.tokenSent) { await sendToken(); s.tokenSent = true; }
        const { stdout } = await exec('ssh', [...sshArgs(), `root@${s.ip}`, 'cat /var/lib/storyville/phase 2>/dev/null || echo starting']);
        s.phase = String(stdout).trim() || 'starting';
      } catch { s.phase = 'waiting for the server to accept SSH'; }
      if (s.phase.startsWith('failed')) { const why = s.phase; await stop(why, { force: true }); s = { error: why }; save(); return; }
      /* Quiet time counts from the moment it is ready, not from the rental. */
      if (s.phase === 'ready' && !s.readyAt) s.readyAt = s.lastActive = Date.now();
      if (s.phase === 'ready') openTunnel();
      save();
    } catch (e) { s.error = String(e.message || e); save(); } finally { ticking = false; }
  }

  /* A call in progress keeps the server; silence lets the idle limit run. */
  const touch = () => { if (s.instanceId) { s.lastActive = Date.now(); save(); } };

  async function reconcile() {
    if (!keyOf()) return;
    try {
      const live = await tagged();
      if (!live.length) { if (s.instanceId) { s = {}; save(); } return; }
      if (!s.instanceId) {
        const i = live[0], born = Date.parse(i.date_created) || Date.now();
        const planKey = Object.keys(LIVE_PLANS).find((k) => LIVE_PLANS[k].id === i.plan) || K.planKey;
        s = { instanceId: i.id, planKey, need: 'voice', startedAt: born, deadline: born + MAX_HOURS * 3600000, lastActive: Date.now(), phase: 'found running', tokenSent: true };
        save(); log('Found a Vultr server already running', 'on');
      }
    } catch (e) { s.error = String(e.message || e); }
  }

  const timer = setInterval(tick, tickMs); timer.unref?.();
  return {
    status, quote, start, stop, tick, reconcile, touch,
    target: () => (s.phase === 'ready' && tunnel ? { url: `http://127.0.0.1:${K.localPort}`, key: s.key } : null),
    close: () => { clearInterval(timer); closeTunnel(); },
  };
}
