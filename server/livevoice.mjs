/* Kizzy Live: GPU Space control, local voice gallery, and the browser <-> GPU bridge.
   Memory, history and voice samples live on this machine and are sent per call. */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import WebSocket from 'ws';

export const SPACE_ID = 'AIBRUH/kizzy-live-voice';
const SPACE_URL = 'wss://aibruh-kizzy-live-voice.hf.space/live';
const HTTP_URL = 'https://aibruh-kizzy-live-voice.hf.space';
const HUB = `https://huggingface.co/api/spaces/${SPACE_ID}`;
const IDLE_PAUSE_MS = 10 * 60 * 1000;
const SAMPLE_LINE = 'Well hey there. I was just thinking about you. Come sit with me a while and tell me how your day went, because I want to hear all of it, the good parts and the hard parts.';
const STARTERS = [['heart', 'Heart', 'af_heart'], ['bella', 'Bella', 'af_bella'], ['nicole', 'Nicole', 'af_nicole']];

export function liveVoice({ dataDir, fallbackToken }) {
  const dir = path.join(dataDir, 'voices-gallery');
  const index = path.join(dir, 'index.json');
  let idleTimer = null;
  let calls = 0;

  const token = () => {
    try { return fs.readFileSync(path.join(os.homedir(), '.cache/huggingface/token'), 'utf8').trim(); } catch { return fallbackToken(); }
  };
  const auth = () => ({ authorization: `Bearer ${token()}` });

  const read = () => { try { return JSON.parse(fs.readFileSync(index, 'utf8')); } catch { return { active: 'heart', voices: [] }; } };
  const write = (d) => fs.writeFileSync(index, JSON.stringify(d, null, 2), { mode: 0o600 });
  const audioPath = (id) => path.join(dir, `${path.basename(id)}.wav`);

  /* First use: three female starter voices, rendered by the local Kokoro service. */
  async function gallery() {
    await fsp.mkdir(dir, { recursive: true });
    const d = read();
    if (d.voices.length) return d;
    for (const [id, name, voice] of STARTERS) {
      try {
        const r = await fetch('http://127.0.0.1:8096/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: SAMPLE_LINE, voice, ratio: 0, mastering: 'natural' }), signal: AbortSignal.timeout(90000) });
        if (!r.ok) continue;
        await fsp.writeFile(audioPath(id), Buffer.from(await r.arrayBuffer()));
        d.voices.push({ id, name, vernacular: '', temperature: 0.8, source: `Kokoro ${voice}` });
      } catch { /* Kokoro is off; try again next time */ }
    }
    write(d);
    return d;
  }

  async function add({ name, vernacular = '', temperature = 0.8, consent, audio }) {
    if (consent !== true) throw new Error('confirm that this is your voice or you have permission to clone it');
    const buf = Buffer.from(String(audio || '').replace(/^data:[^,]+,/, ''), 'base64');
    if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF') throw new Error('no usable audio');
    const seconds = (buf.length - 44) / 48000;
    if (seconds < 6) throw new Error('the sample must be at least 6 seconds long');
    const d = await gallery();
    const id = `v_${Date.now().toString(36)}`;
    await fsp.writeFile(audioPath(id), buf, { mode: 0o600 });
    d.voices.push({ id, name: String(name || 'My voice').slice(0, 60), vernacular: String(vernacular).slice(0, 2000), temperature: Number(temperature) || 0.8, source: 'uploaded sample', consentAt: new Date().toISOString() });
    write(d);
    return d;
  }

  async function update({ id, name, vernacular, temperature, use, remove }) {
    const d = await gallery();
    const v = d.voices.find((x) => x.id === id);
    if (!v) throw new Error('unknown voice');
    if (remove) {
      d.voices = d.voices.filter((x) => x !== v);
      if (d.active === id) d.active = d.voices[0]?.id || '';
      await fsp.rm(audioPath(id), { force: true });
    } else {
      if (name !== undefined) v.name = String(name).slice(0, 60);
      if (vernacular !== undefined) v.vernacular = String(vernacular).slice(0, 2000);
      if (temperature !== undefined) v.temperature = Number(temperature) || 0.8;
      if (use) d.active = id;
    }
    write(d);
    return d;
  }

  async function hub(method, suffix, body) {
    const r = await fetch(`${HUB}${suffix}`, { method, headers: { ...auth(), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(r.status === 401 ? 'Hugging Face login expired: run "hf auth login"' : `Hugging Face answered ${r.status}`);
    return r.json().catch(() => ({}));
  }

  async function status() {
    const rt = await hub('GET', '/runtime');
    const out = { stage: rt.stage, hardware: rt.hardware?.current || rt.hardware?.requested || '', ready: false, detail: '' };
    if (String(rt.stage).startsWith('RUNNING')) {
      try {
        const h = await (await fetch(`${HTTP_URL}/health`, { headers: auth(), signal: AbortSignal.timeout(8000) })).json();
        out.ready = !!h.ready;
        out.detail = h.error || h.stage;
      } catch { out.detail = 'starting'; }
    }
    return out;
  }

  async function wake() {
    clearTimeout(idleTimer);
    const s = await status();
    if (['PAUSED', 'SLEEPING', 'STOPPED', 'RUNTIME_ERROR'].includes(s.stage)) await hub('POST', '/restart');
    armIdle(20 * 60 * 1000);
    return status();
  }
  const pause = async () => { clearTimeout(idleTimer); warm = { phase: 'off', run: warm.run + 1 }; await hub('POST', '/pause'); return status(); };

  /* Live on load: wake the GPU and have it read the voice and memory before anyone presses a button. */
  let warm = { phase: 'off', run: 0 };
  function prewarm(msg, buildStart) {
    if (['waking', 'memory'].includes(warm.phase) || calls) return warm;
    const run = warm.run + 1;
    const began = Date.now();
    const set = (phase, extra = {}) => { if (warm.run === run) warm = { phase, run, seconds: Math.round((Date.now() - began) / 1000), ...extra }; };
    warm = { phase: 'waking', run };
    (async () => {
      try {
        let s = await wake();
        while (!s.ready && warm.run === run) {
          if (/ERROR/.test(s.stage)) throw new Error(`GPU ${s.stage}`);
          if (Date.now() - began > 12 * 60 * 1000) throw new Error('GPU did not wake in 12 minutes');
          set('waking', { detail: s.detail || s.stage });
          await new Promise((r) => setTimeout(r, 4000));
          s = await status().catch(() => s);
        }
        if (warm.run !== run) return;
        set('memory');
        const d = await gallery();
        const voice = d.voices.find((x) => x.id === d.active) || d.voices[0];
        const ref = voice ? (await fsp.readFile(audioPath(voice.id))).toString('base64') : undefined;
        const { system, history } = buildStart(msg, voice);
        await new Promise((resolve, reject) => {
          const ws = new WebSocket(SPACE_URL, { headers: auth() });
          const t = setTimeout(() => { ws.terminate(); reject(new Error('memory warm-up timed out')); }, 240000);
          const end = (err) => { clearTimeout(t); ws.close(); err ? reject(err) : resolve(); };
          ws.on('open', () => ws.send(JSON.stringify({ type: 'start', system, history, ref, temperature: voice?.temperature ?? 0.8 })));
          ws.on('message', (m, bin) => { if (bin) return; const o = JSON.parse(m.toString()); if (o.type === 'ready') end(); else if (o.type === 'error') end(new Error(o.message)); });
          ws.on('error', end);
        });
        set('ready');
        armIdle(20 * 60 * 1000);
      } catch (e) { set('failed', { error: String(e.message || e) }); armIdle(); }
    })();
    return warm;
  }
  const warmState = () => warm;

  /* Billing guard: pause the GPU when no call has been open for a while. */
  function armIdle(ms = IDLE_PAUSE_MS) {
    clearTimeout(idleTimer);
    if (!calls) idleTimer = setTimeout(() => pause().catch((e) => console.log(`[live] could not pause GPU: ${e.message}`)), ms);
  }

  /* buildStart(msg, voice) -> { system, history }; onUser(text) lets the server file memories. */
  function bridge(client, buildStart, onUser) {
    let upstream = null;
    const tell = (o) => { if (client.readyState === 1) client.send(JSON.stringify(o)); };
    calls += 1;
    clearTimeout(idleTimer);
    console.log('[live] call opened');
    let frames = 0, peak = 0;
    const meter = setInterval(() => { console.log(`[live] mic frames ${frames}, peak ${(peak / 32768).toFixed(3)} in 5 s`); frames = 0; peak = 0; }, 5000);
    client.on('close', () => clearInterval(meter));
    client.on('message', async (data, isBinary) => {
      if (isBinary) {
        frames += 1;
        for (let i = 0; i + 1 < data.length; i += 64) peak = Math.max(peak, Math.abs(data.readInt16LE(i)));
        if (upstream?.readyState === 1) upstream.send(data);
        return;
      }
      let msg;
      try { msg = JSON.parse(data.toString()); } catch { return; }
      if (msg.type !== 'start' || upstream) return;
      try {
        const d = await gallery();
        const voice = d.voices.find((x) => x.id === d.active) || d.voices[0];
        const ref = voice ? (await fsp.readFile(audioPath(voice.id))).toString('base64') : undefined;
        const { system, history } = buildStart(msg, voice);
        upstream = new WebSocket(SPACE_URL, { headers: auth(), maxPayload: 20 * 1024 * 1024 });
        upstream.on('open', () => upstream.send(JSON.stringify({ type: 'start', system, history, ref, temperature: voice?.temperature ?? 0.8 })));
        upstream.on('message', (m, bin) => {
          if (client.readyState !== 1) return;
          if (!bin) { try { const o = JSON.parse(m.toString()); console.log(`[live] GPU: ${o.type}${o.message ? ` ${o.message}` : ''}`); if (o.type === 'user') onUser(o.text); } catch {} }
          client.send(m, { binary: bin });
        });
        upstream.on('close', () => client.close());
        upstream.on('error', (e) => { tell({ type: 'error', message: `GPU link: ${e.message}` }); client.close(); });
      } catch (e) { tell({ type: 'error', message: String(e.message || e) }); client.close(); }
    });
    client.on('close', () => { calls -= 1; upstream?.close(); armIdle(); });
    client.on('error', () => {});
  }

  return { gallery, add, update, audioPath, status, wake, pause, bridge, prewarm, warmState };
}
