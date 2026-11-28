/* Per-node sources for the Neocortex: uploads and "Your Context Ref" URLs. Everything stays on disk here. */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import dns from 'node:dns/promises';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
export const NODES = ['deployment', 'operations', 'whoAmI', 'itHappenedToMe', 'howISound', 'howILove', 'e7', 'privateGallery', 'consciousness',
  'feelings', 'fears', 'desires', 'taste', 'people', 'goals', 'values', 'rituals', 'innerVoice', 'growth', 'awareness', 'expertise', 'mission', 'secrets'];

/* ── Absorbing: a book is not memorised. Her local model reads samples spread through it and keeps only the
   personality it carries (temperament, values, ways of loving and speaking), written as traits of her own. ── */
const OLLAMA = 'http://127.0.0.1:11434';
const SAMPLES = 8;
const absorbing = new Map(); // source id -> "3/8"
async function chatModel() {
  try {
    const loaded = (await (await fetch(`${OLLAMA}/api/ps`, { signal: AbortSignal.timeout(5000) })).json()).models || [];
    const busy = loaded.find((m) => !/embed|moondream/i.test(m.name));
    if (busy) return busy.name; // never load a second chat model: this laptop has 7 GB
    const have = ((await (await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(5000) })).json()).models || []).map((m) => m.name);
    return have.find((n) => n.startsWith('dolphin3-qwen2.5-3b')) || have.find((n) => n.startsWith('phi-4-mini-heretic')) || have[0];
  } catch { return null; }
}
async function ask(model, prompt, maxTokens) {
  const r = await fetch(`${OLLAMA}/api/generate`, { method: 'POST', signal: AbortSignal.timeout(300000),
    body: JSON.stringify({ model, prompt, stream: false, keep_alive: '20m', options: { num_predict: maxTokens, temperature: 0.4, num_ctx: 4096 } }) });
  if (!r.ok) throw new Error(`local model answered ${r.status}`);
  return String((await r.json()).response || '').trim();
}
const traitLines = (text) => text.split('\n').map((l) => l.replace(/^[\s\-*•\d.)]+/, '').trim())
  .filter((l) => /^I\b/.test(l) && l.length > 12 && l.length < 220 && !/["“”]/.test(l));
const TEXT = ['txt', 'md', 'json', 'csv', 'srt', 'vtt', 'pdf', 'epub', 'docx', 'html', 'htm'];
const MAX_BYTES = 500 * 1024 * 1024;

/* Meaning-based lookup: each passage gets a vector from a small local embedding model. */
const EMBED = 'nomic-embed-text';
async function embed(texts) {
  const r = await fetch('http://127.0.0.1:11434/api/embed', { method: 'POST', body: JSON.stringify({ model: EMBED, input: texts, keep_alive: '20m' }), signal: AbortSignal.timeout(180000) });
  if (!r.ok) throw new Error(`embedding model answered ${r.status}`);
  return (await r.json()).embeddings.map((v) => { const n = Math.hypot(...v) || 1; return v.map((x) => Math.round((x / n) * 1e4) / 1e4); });
}
export function passages(text) {
  const out = [];
  for (let i = 0; i < text.length; i += 700) out.push(text.slice(i, i + 800).replace(/\s+/g, ' ').trim());
  return out.filter((x) => x.length > 60);
}
const indexing = new Map(); // source id -> percent
let queue = Promise.resolve();

export function sourceStore(dataDir, rootDir) {
  const dir = path.join(dataDir, 'neocortex-sources');
  const indexFile = path.join(dir, 'index.json');
  const list = () => { try { return JSON.parse(fs.readFileSync(indexFile, 'utf8')); } catch { return []; } };
  const save = (items) => fs.writeFileSync(indexFile, JSON.stringify(items, null, 2), { mode: 0o600 });
  const newId = () => `src_${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;

  async function textOf(file, ext) {
    const { stdout } = await run('python3', [path.join(rootDir, 'tools', 'extract_text.py'), file, ext], { maxBuffer: 32 * 1024 * 1024, timeout: 360000 });
    return stdout;
  }

  function record(entry, text) {
    if (text) { fs.writeFileSync(path.join(dir, `${entry.id}.text`), text, { mode: 0o600 }); index(entry.id); absorb(entry.id); }
    const full = { ...entry, chars: text.length, at: new Date().toISOString() };
    save([...list(), full]);
    return full;
  }

  async function addFile(node, name, req) {
    await fsp.mkdir(dir, { recursive: true });
    const id = newId();
    const safe = path.basename(name).replace(/[^a-zA-Z0-9._ -]/g, '_').slice(-120) || 'upload';
    const file = path.join(dir, `${id}-${safe}`);
    let size = 0;
    const limit = new Transform({ transform(chunk, _e, done) { size += chunk.length; done(size > MAX_BYTES ? new Error('file is over 500 MB') : null, chunk); } });
    try { await pipeline(req, limit, fs.createWriteStream(file, { mode: 0o600 })); }
    catch (e) { await fsp.rm(file, { force: true }); throw e; }
    const ext = path.extname(safe).slice(1).toLowerCase();
    let text = '';
    let note = 'saved; not readable yet (audio, video and images are stored but not transcribed)';
    if (TEXT.includes(ext)) {
      try { text = await textOf(file, ext); note = text ? 'learned' : 'saved; no text found'; }
      catch { note = 'saved; could not read this file'; }
    }
    return record({ id, node, name: safe, kind: 'file', file: path.basename(file), note }, text);
  }

  /* Only public web addresses: never let a pasted link reach this machine or the home network. */
  async function publicUrl(raw) {
    const u = new URL(raw);
    if (!['http:', 'https:'].includes(u.protocol)) throw new Error('only http and https links');
    const found = net.isIP(u.hostname) ? [{ address: u.hostname }] : await dns.lookup(u.hostname, { all: true });
    const privateRange = /^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|\[?::|::1|f[cd]|fe80)/i;
    if (!found.length || found.some((a) => privateRange.test(a.address))) throw new Error('that address is not a public website');
    return u;
  }

  async function fetchPublic(raw) {
    let u = await publicUrl(raw);
    for (let hop = 0; hop < 5; hop++) {
      const r = await fetch(u, { redirect: 'manual', headers: { 'user-agent': 'kizzy-builder/1.0' }, signal: AbortSignal.timeout(30000) });
      if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { u = await publicUrl(new URL(r.headers.get('location'), u).href); continue; }
      if (!r.ok) throw new Error(`the site answered ${r.status}`);
      const chunks = [];
      let size = 0;
      for await (const c of r.body) { size += c.length; if (size > 30 * 1024 * 1024) throw new Error('page is over 30 MB'); chunks.push(c); }
      return { buf: Buffer.concat(chunks), type: r.headers.get('content-type') || '' };
    }
    throw new Error('too many redirects');
  }

  async function addUrl(node, link) {
    await fsp.mkdir(dir, { recursive: true });
    const id = newId();
    const u = await publicUrl(link);
    if (/(^|\.)(youtube\.com|youtu\.be)$/.test(u.hostname)) {
      let title = u.href;
      try { title = JSON.parse((await fetchPublic(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(u.href)}`)).buf.toString()).title; } catch {}
      return record({ id, node, name: title, kind: 'youtube', url: u.href, note: 'link saved; transcripts are not set up yet' }, '');
    }
    const { buf, type } = await fetchPublic(u.href);
    const ext = /pdf/.test(type) ? 'pdf' : /epub/.test(type) ? 'epub' : /html/.test(type) ? 'html' : /text|json/.test(type) ? 'txt' : '';
    let text = '';
    if (ext) {
      const tmp = path.join(dir, `${id}.${ext}`);
      await fsp.writeFile(tmp, buf, { mode: 0o600 });
      try { text = await textOf(tmp, ext); } finally { await fsp.rm(tmp, { force: true }); }
    }
    return record({ id, node, name: u.hostname + u.pathname.slice(0, 80), kind: 'url', url: u.href, note: text ? 'learned' : 'link saved; no readable text' }, text);
  }

  async function remove(id) {
    const items = list();
    const hit = items.find((x) => x.id === id);
    if (!hit) return false;
    await fsp.rm(path.join(dir, `${hit.id}.text`), { force: true });
    await fsp.rm(path.join(dir, `${hit.id}.vec.json`), { force: true });
    await fsp.rm(traitsFile(hit.id), { force: true });
    if (hit.file) await fsp.rm(path.join(dir, path.basename(hit.file)), { force: true });
    save(items.filter((x) => x.id !== id));
    return true;
  }

  /* Read a source into vectors, one source at a time, in the background. Resumes after a restart. */
  function index(id) {
    const vecFile = path.join(dir, `${id}.vec.json`);
    if (indexing.has(id) || fs.existsSync(vecFile)) return;
    indexing.set(id, 0);
    queue = queue.then(async () => {
      try {
        const all = passages(fs.readFileSync(path.join(dir, `${id}.text`), 'utf8'));
        const vectors = [];
        for (let i = 0; i < all.length; i += 16) {
          vectors.push(...(await embed(all.slice(i, i + 16).map((x) => `search_document: ${x}`))));
          indexing.set(id, Math.round(((i + 16) / all.length) * 100));
        }
        fs.writeFileSync(vecFile, JSON.stringify(vectors), { mode: 0o600 });
      } catch (e) { console.log(`[memory] could not index ${id}: ${e.message}`); }
      indexing.delete(id);
    });
  }
  const progress = () => list().map((s) => {
    const read = !fs.existsSync(path.join(dir, `${s.id}.text`)) ? null : fs.existsSync(path.join(dir, `${s.id}.vec.json`)) ? 100 : Math.min(99, indexing.get(s.id) ?? 0);
    const t = traitsOf(s.id);
    return { ...s, indexed: read, absorbing: absorbing.get(s.id) || null, traits: t?.traits || [], absorbError: t?.error || null };
  });
  const traitsFile = (id) => path.join(dir, `${id}.traits.json`);
  function absorb(id, force = false) {
    if (absorbing.has(id) || (!force && fs.existsSync(traitsFile(id)))) return;
    absorbing.set(id, `0/${SAMPLES}`);
    queue = queue.then(async () => {
      try {
        const text = fs.readFileSync(path.join(dir, `${id}.text`), 'utf8');
        const model = await chatModel();
        if (!model) throw new Error('no local chat model installed');
        /* Loading a model with too little memory froze this laptop once: wait, then give up with a clear reason. */
        const loaded = (await (await fetch(`${OLLAMA}/api/ps`)).json()).models?.some((m) => m.name === model);
        const freeGB = () => Number(/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8'))?.[1] || 0) / 1048576;
        for (let i = 0; !loaded && i < 30 && freeGB() < 2.6; i++) await new Promise((r) => setTimeout(r, 2000));
        if (!loaded && freeGB() < 2.6) throw new Error(`not enough free memory (${freeGB().toFixed(1)} GB). Close some apps, then press Absorb again`);
        const step = Math.max(1, Math.floor(text.length / SAMPLES));
        const notes = [];
        for (let i = 0; i < SAMPLES && i * step < text.length; i++) {
          const sample = text.slice(i * step, i * step + 1800).replace(/\s+/g, ' ');
          if (sample.length < 300) continue;
          notes.push(await ask(model, `Read this passage. In 3 short lines, name the personality it shows: temperament, values, desires, `
            + `how this person loves, how they speak. Use your own words. No quotes, no names, no plot.\n\nPASSAGE:\n${sample}\n\nPERSONALITY:`, 110));
          absorbing.set(id, `${i + 1}/${SAMPLES}`);
        }
        const merged = await ask(model, `These notes describe the personality found in a book. Turn them into 6 to 9 traits that a woman named Kizzy `
          + `can make part of herself. Write each on its own line, starting with "I", in her own voice. Keep only character, feeling and style. `
          + `No quotes, no character names, no events from the book.\n\nNOTES:\n${notes.join('\n')}\n\nTRAITS:\nI`, 320);
        const traits = traitLines(`I${merged}`).slice(0, 9);
        if (!traits.length) throw new Error('the model did not return usable traits');
        fs.writeFileSync(traitsFile(id), JSON.stringify({ traits, model, at: new Date().toISOString() }, null, 2), { mode: 0o600 });
      } catch (e) {
        fs.writeFileSync(traitsFile(id), JSON.stringify({ traits: [], error: String(e.message || e), at: new Date().toISOString() }), { mode: 0o600 });
        console.log(`[memory] could not absorb ${id}: ${e.message}`);
      }
      absorbing.delete(id);
    });
  }
  const traitsOf = (id) => { try { return JSON.parse(fs.readFileSync(traitsFile(id), 'utf8')); } catch { return null; } };
  /* Who she has become from what she read: always with her, never as quotes. */
  function absorbed(limit = 1400) {
    const lines = [];
    for (const s of list().slice().reverse()) for (const t of traitsOf(s.id)?.traits || []) if (!lines.includes(t)) lines.push(t);
    let out = '';
    for (const l of lines) { if (out.length + l.length > limit) break; out += `- ${l}\n`; }
    return out.trim();
  }
  const resume = () => { for (const s of list()) if (fs.existsSync(path.join(dir, `${s.id}.text`))) { index(s.id); absorb(s.id); } };

  /* Passages closest in meaning to what was just said; falls back to word matching while a book is still being read. */
  async function search(question, limit = 2) {
    const q = String(question || '').trim();
    if (q.length < 8) return '';
    const sources = list().filter((s) => fs.existsSync(path.join(dir, `${s.id}.vec.json`)));
    if (sources.length) {
      try {
        const [v] = await embed([`search_query: ${q.slice(0, 500)}`]);
        const hits = [];
        for (const s of sources) {
          const vectors = JSON.parse(fs.readFileSync(path.join(dir, `${s.id}.vec.json`), 'utf8'));
          const all = passages(fs.readFileSync(path.join(dir, `${s.id}.text`), 'utf8'));
          vectors.forEach((w, i) => { let d = 0; for (let k = 0; k < v.length; k++) d += v[k] * w[k]; if (d > 0.55) hits.push({ d, text: all[i], name: s.name }); });
        }
        return hits.sort((a, b) => b.d - a.d).slice(0, limit).map((h) => `From "${h.name}": ${String(h.text).slice(0, 550)}`).join('\n');
      } catch { /* fall through to word matching */ }
    }
    return recall(q, limit);
  }

  /* The passages that share the most words with what was just said. */
  function recall(question, limit = 2) {
    const words = [...new Set(String(question || '').toLowerCase().match(/[a-z']{4,}/g) || [])]
      .filter((w) => !['that', 'this', 'with', 'have', 'what', 'your', 'about', 'just', 'like', 'from', 'when', 'tell', 'baby', 'kizzy'].includes(w));
    if (!words.length) return '';
    const hits = [];
    for (const s of list()) {
      let text = '';
      try { text = fs.readFileSync(path.join(dir, `${s.id}.text`), 'utf8'); } catch { continue; }
      for (let i = 0; i < text.length; i += 500) {
        const chunk = text.slice(i, i + 600);
        const low = chunk.toLowerCase();
        const score = words.filter((w) => low.includes(w)).length;
        if (score >= Math.min(2, words.length)) hits.push({ score, chunk, name: s.name });
      }
    }
    return hits.sort((a, b) => b.score - a.score).slice(0, limit).map((h) => `From "${h.name}": ${h.chunk.replace(/\s+/g, ' ').trim()}`).join('\n');
  }

  return { list: progress, addFile, addUrl, remove, recall, search, resume, fetchPublic, absorb, absorbed };
}
