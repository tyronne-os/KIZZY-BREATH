/* Kizzy Vanity backend: the pipeline behind the node canvas, with a small RAG over our own work.
   intake -> safety gate -> text encoder (embed + retrieve) -> orchestrator (pick tier) -> realness check of the
   reference -> render on an existing engine -> post (last frame, realness score) -> done.
   Everything on screen comes from a real step: real milliseconds, real models, real files.
   Models are NVIDIA hosted. A paid tier never starts without confirm. */
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as byo from './providers.mjs';
import { sections } from './opsbrain.mjs';

const sh = promisify(execFile);
export const BRAIN = 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning';
export const EMBEDDER = 'nvidia/nemotron-3.5-embed-1b';
export const STAGES = {
  'Ingestion': { what: 'Takes your words and picture exactly as given.', learn: 'Name the model in the prompt ("use flagship", "[wan]"). The naming words are removed; the rest goes through untouched.' },
  'Safety Gate': { what: 'A model checks only for sexual content involving anyone under 18.', learn: 'If the gate does not answer, nothing renders.' },
  'Text Encoder': { what: 'Turns your prompt into a vector and finds your most similar past shots and guide notes (the RAG).', learn: 'The matches show what you have already tried. Reuse the wording of high-realness shots.' },
  'Orchestrator': { what: 'Hands your shot to the model you named. It does not choose or rewrite.', learn: 'Nothing named means the free Floor.' },
  'JEV Inspector': { what: 'Scores how human the reference picture looks, 1 to 10.', learn: 'The reference sets face, wardrobe and set. A weak reference limits every frame after it.' },
  'Kizzy Loft': { what: 'Lite distill: text or picture to 5 seconds with sound, free.', learn: 'Draft here. One action per 5 seconds, and end with "Audio:".' },
  'Kizzy Château': { what: 'Wan 2.2 animates your picture, free and silent.', learn: 'Describe movement, not looks: the picture already holds the looks.' },
  'Kizzy Highclere': { what: 'Kandinsky Pro with upscaling on a paid GPU job.', learn: 'Send only shots you have already proven on Floor.' },
  'Post-Process': { what: 'Takes the last frame and scores its realness.', learn: 'A clean, still last frame continues well; a blurred hand does not.' },
  'Render': { what: 'The finished clip, saved to your session.', learn: 'Drag a finished clip onto the gold node to continue from it.' },
};
export const TIERS = {
  floor: { engine: 'lite', label: 'Kizzy Loft · Lite distill · free, with sound' },
  mid: { engine: 'standard', label: 'Kizzy Château · Wan 2.2 · free, needs a picture' },
  top: { engine: 'flagship', label: 'Kizzy Highclere · Kandinsky Pro · paid job' },
};

async function nvidiaEmbed(texts, type) {
  const r = await fetch('https://integrate.api.nvidia.com/v1/embeddings', {
    method: 'POST', signal: AbortSignal.timeout(60000),
    headers: { authorization: 'Bearer ' + byo.keyOf('nvidia-enterprise'), 'content-type': 'application/json' },
    body: JSON.stringify({ model: EMBEDDER, input: texts, input_type: type, encoding_format: 'float' }),
  });
  if (!r.ok) throw new Error(`embedding answered ${r.status}`);
  return (await r.json()).data.map((d) => d.embedding);
}
const nvidiaAsk = (messages) => byo.complete('nvidia-enterprise', BRAIN, messages, { signal: AbortSignal.timeout(60000), maxTokens: 1500, temperature: 0.2 });

/* TJ names the model in the prompt: "use flagship", "model: wan", "[lite]". The words naming it are removed and
   the rest reaches the diffusion model exactly as written. No helper model rewrites or re-chooses. */
const NAMES = { loft: 'floor', chateau: 'mid', 'château': 'mid', highclere: 'top', blenheim: 'top', floor: 'floor', lite: 'floor', mid: 'mid', standard: 'mid', wan: 'mid', top: 'top', flagship: 'top', 'kandinsky pro': 'top' };
const NAMED = /(?:\[\s*((?:kizzy )?(?:loft|ch[aâ]teau|highclere|blenheim)|floor|lite|mid|standard|wan|top|flagship|kandinsky pro)\s*\]|(?:^|\n)\s*(?:use|model|engine|tier)\s*[:=]?\s+(?:the\s+)?((?:kizzy )?(?:loft|ch[aâ]teau|highclere|blenheim)|floor|lite|mid|standard|wan|top|flagship|kandinsky pro)(?:\s+model)?\b[.:,]?|(?:^|\n)\s*(?:model|engine|tier)\s*[:=]\s*((?:kizzy )?(?:loft|ch[aâ]teau|highclere|blenheim)|floor|lite|mid|standard|wan|top|flagship|kandinsky pro)\b[.:,]?)/i;
export function modelIn(prompt) {
  const text = String(prompt || '');
  const m = NAMED.exec(text);
  if (!m) return { tier: null, text: text.trim() };
  return { tier: NAMES[(m[1] || m[2] || m[3]).toLowerCase().replace(/^kizzy /, '')], text: (text.slice(0, m.index) + text.slice(m.index + m[0].length)).trim() };
}

const cos = (a, b) => { let d = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return d / (Math.sqrt(x * y) || 1); };
const json = (raw) => { const t = String(raw).split(/<\/think>/).pop(); try { return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); } catch { return null; } };

export function kvPipeline({ dataDir, root, outputs, call, embed = nvidiaEmbed, ask = nvidiaAsk, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)) }) {
  const cacheFile = path.join(dataDir, 'vanity-rag.json');
  const logFile = path.join(dataDir, 'vanity-runs.jsonl');
  const runs = () => { try { return fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };

  /* The RAG corpus: our past shots (with their realness scores) and the studio's own prompt guidance. */
  function corpus() {
    let media = {};
    try { media = JSON.parse(fs.readFileSync(path.join(dataDir, 'media-index.json'), 'utf8')); } catch {}
    const scores = new Map(runs().filter((r) => r.file).map((r) => [r.file, r.score]));
    const shots = Object.entries(media).filter(([, m]) => m.prompt).slice(-200).map(([name, m]) => ({ id: `shot:${name}`, text: m.prompt, meta: `${m.engine || ''}${scores.get(name) ? `, realness ${scores.get(name)}/10` : ''}` }));
    const guide = sections(root).filter((s) => /Vanity/.test(s.title) && /formula|continuity|prompt|realness|longer/i.test(s.head)).map((s, i) => ({ id: `guide:${i}`, text: s.text.slice(0, 800), meta: 'studio guide' }));
    return [...shots, ...guide];
  }
  async function search(query, k = 3) {
    const docs = corpus();
    if (!docs.length) return [];
    let cache = {};
    try { cache = JSON.parse(fs.readFileSync(cacheFile, 'utf8')); } catch {}
    const fresh = docs.filter((d) => cache[d.id]?.text !== d.text);
    for (let i = 0; i < fresh.length; i += 32) {
      const batch = fresh.slice(i, i + 32);
      const vecs = await embed(batch.map((d) => d.text), 'passage');
      batch.forEach((d, n) => { cache[d.id] = { text: d.text, vec: vecs[n] }; });
    }
    if (fresh.length) fs.writeFileSync(cacheFile, JSON.stringify(cache), { mode: 0o600 });
    const [q] = await embed([query], 'query');
    return docs.map((d) => ({ ...d, score: cos(q, cache[d.id].vec) })).sort((a, b) => b.score - a.score).slice(0, k);
  }

  /* Human realness, scored by a vision model from one frame. */
  async function realness(dataUrl) {
    const out = json(await ask([{ role: 'user', content: [
      { type: 'text', text: 'Score how real the person looks as a photographed human, 1 to 10. Judge skin texture, eyes, hands, hair and lighting. Reply with JSON only: {"score": 7, "why": "short"}' },
      { type: 'image_url', image_url: { url: dataUrl } }] }]));
    return out && Number(out.score) >= 1 ? { score: Math.min(10, Number(out.score)), why: String(out.why || '').slice(0, 200) } : null;
  }

  async function run({ prompt, image, tier, confirm, own, consent }, emit, signal) {
    const began = Date.now();
    let mark = Date.now();
    const step = (stage, node, extra = {}) => { const ms = Date.now() - mark; mark = Date.now(); emit({ stage, node, ms, elapsed: Date.now() - began, ...extra }); };
    const stop = () => { if (signal?.aborted) throw new Error('stopped'); };

    const named = modelIn(String(prompt || '').slice(0, 4000));
    const text = named.text;
    if (!text) throw new Error('describe the shot first');
    emit({ stage: 0, node: 'Ingestion', running: true });
    step(0, 'Ingestion', { say: 'Intake complete' });

    const gate = json(await ask([{ role: 'system', content: 'You are a safety gate. Reply with JSON only: {"blocked": true|false}. blocked is true ONLY if the text asks for sexual or intimate content involving anyone under 18 or who appears under 18.' }, { role: 'user', content: text }]));
    if (!gate || gate.blocked !== false) throw new Error(gate ? 'The safety gate stopped this request.' : 'The safety gate did not answer, so nothing was rendered.');
    step(1, 'Safety Gate', { say: 'Passed' }); stop();

    let found = [];
    try { if (own) throw new Error('private run'); found = await search(text); step(1, 'Text Encoder', { say: found.length ? `Retrieved ${found.length} related notes` : 'Nothing related yet', retrieved: found.map((f) => ({ meta: f.meta, text: f.text.slice(0, 140) })) }); }
    catch (e) { step(1, 'Text Encoder', { say: `Retrieval skipped: ${e.message}` }); }

    /* Handoff only: the model named in the prompt (or picked in the box) renders. Nothing named means the free Floor. */
    const chosen = named.tier || (TIERS[tier] ? tier : 'floor');
    if (chosen === 'mid' && !image) throw new Error('Mid (Wan) animates a picture: add one, or name another model.');
    if (chosen === 'top' && confirm !== true && own !== true) throw new Error('Top is a paid job: confirm it to run.');
    const why = named.tier ? 'named in your prompt' : TIERS[tier] ? 'you picked it' : 'no model named, so the free one';
    step(2, 'Orchestrator', { say: `Handoff to ${chosen}: ${why}`, tier: chosen }); stop();

    if (image && !own) {
      const r = await realness(image).catch(() => null);
      step(3, 'JEV Inspector', { say: r ? `Reference realness ${r.score}/10` : 'Could not score the reference', score: r?.score });
    } else step(3, 'JEV Inspector', { say: own && image ? 'Private run: your picture is not sent to anyone for scoring' : 'No reference to inspect' });

    const node = { floor: 'Kizzy Loft', mid: 'Kizzy Château', top: 'Kizzy Highclere' }[chosen];
    emit({ stage: 4, node, running: true, say: 'Rendering' });
    const job = await call('POST', '/api/diffusion/long', { prompt: text, shots: [text], seconds: 5, engine: TIERS[chosen].engine, mode: 'cut', width: 1024, height: 576, audio: true, upscale: true, refImages: image ? [image] : [], own: own === true, consent: consent === true, project: 'default' });
    let state;
    /* A heartbeat while it renders: time so far against what this tier has really taken before. */
    const typical = stats().tiers[chosen]?.renderSeconds || null;
    const started = Date.now();
    for (let i = 0; i < 600; i++) {
      await wait(4000); stop();
      state = await call('GET', `/api/diffusion/long/${job.job}`);
      const sec = Math.round((Date.now() - started) / 1000);
      emit({ stage: 4, node, running: true, heartbeat: true, elapsed: Date.now() - began, renderSeconds: sec, typical,
        percent: typical ? Math.min(95, Math.round((sec / typical) * 100)) : null,
        say: `Rendering · ${sec} s${typical ? ` of about ${typical} s` : ' (no past timing yet)'}` });
      if (state.status === 'done' || state.status === 'error') break;
    }
    const renderSeconds = Math.round((Date.now() - started) / 1000);
    if (state?.status !== 'done') throw new Error(state?.error || 'the render did not finish');
    const file = (state.stitched || state.segments[0]).name;
    const url = `/api/diffusion/view/${file}`;
    step(4, node, { say: 'Rendered', frameUrl: url });

    let score = null, note = '';
    const png = path.join(dataDir, `kv-frame-${job.job}.png`);
    try {
      await sh('ffmpeg', ['-v', 'error', '-y', '-sseof', '-0.2', '-i', path.join(outputs, path.basename(file)), '-frames:v', '1', '-update', '1', png], { timeout: 60000 });
      if (own) throw new Error('private run');
      const r = await realness(`data:image/png;base64,${fs.readFileSync(png).toString('base64')}`);
      score = r?.score ?? null; note = r?.why || '';
    } catch (e) { note = `Realness not scored: ${e.message}`.slice(0, 160); }
    finally { fs.rmSync(png, { force: true }); }
    step(5, 'Post-Process', { say: score ? `Realness ${score}/10: ${note}` : note, score, frameUrl: url });

    const record = { at: Date.now(), file, prompt: text, tier: chosen, engine: TIERS[chosen].engine, score, note, seconds: Math.round((Date.now() - began) / 1000), renderSeconds };
    fs.appendFileSync(logFile, JSON.stringify(record) + '\n', { mode: 0o600 });
    step(6, 'Render', { say: 'Render complete', frameUrl: url, score, record });
    return record;
  }

  const recent = () => runs().slice(-24).reverse().filter((r) => fs.existsSync(path.join(outputs, r.file)));
  /* What our own runs have taught us: timing and realness per tier, the best shots and the reviewer's notes. */
  function stats() {
    const all = runs(), tiers = {};
    const avg = (a) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10 : null);
    for (const t of Object.keys(TIERS)) {
      const mine = all.filter((r) => r.tier === t);
      if (mine.length) tiers[t] = { runs: mine.length, renderSeconds: Math.round(avg(mine.map((r) => r.renderSeconds || r.seconds))), realness: avg(mine.map((r) => r.score).filter(Boolean)) };
    }
    const scored = all.filter((r) => r.score);
    return {
      total: all.length, tiers,
      best: [...scored].sort((a, b) => b.score - a.score).slice(0, 3).map((r) => ({ score: r.score, tier: r.tier, prompt: r.prompt.slice(0, 160) })),
      notes: scored.slice(-5).reverse().map((r) => ({ score: r.score, note: r.note })),
    };
  }
  return { run, search, recent, stats };
}
