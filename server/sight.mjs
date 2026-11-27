/* Kizzy's sight: a small local vision model (Moondream) looks at a picture once, and what it saw becomes
   part of her visual memory. Pictures never leave this machine. Everything lives in
   data/neocortex-sources/pictures/, which git ignores. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const OLLAMA = 'http://127.0.0.1:11434';
const MODEL = 'moondream';
const NEEDED_GB = 2.6; // free memory required before loading: this laptop has 7 GB and has run out once
const MAX_BYTES = 15 * 1024 * 1024;

const freeGB = () => {
  const m = /MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8'));
  return m ? Number(m[1]) / 1048576 : 0;
};
const post = (route, body, ms = 240000) =>
  fetch(OLLAMA + route, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(ms) });

export function sight(dataDir) {
  const dir = path.join(dataDir, 'neocortex-sources', 'pictures');
  const indexFile = path.join(dir, 'index.json');
  const read = () => { try { return JSON.parse(fs.readFileSync(indexFile, 'utf8')); } catch { return []; } };
  const write = (list) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(indexFile, JSON.stringify(list, null, 2), { mode: 0o600 }); };

  async function releaseModels() {
    const loaded = await (await fetch(`${OLLAMA}/api/ps`, { signal: AbortSignal.timeout(5000) })).json();
    for (const m of loaded.models || []) await post('/api/generate', { model: m.name, keep_alive: 0 }, 30000).catch(() => {});
  }

  async function look(base64) {
    await releaseModels(); // one model at a time
    for (let i = 0; i < 20 && freeGB() < NEEDED_GB; i++) await new Promise((r) => setTimeout(r, 500));
    if (freeGB() < NEEDED_GB) throw new Error(`not enough free memory to look (${freeGB().toFixed(1)} GB free, needs ${NEEDED_GB}). Close some apps.`);
    const r = await post('/api/generate', { model: MODEL, prompt: 'Describe this image in detail.', images: [base64], stream: false,
      keep_alive: 0, options: { num_ctx: 2048, temperature: 0.2, num_predict: 220 } });
    if (!r.ok) throw new Error(`vision model answered HTTP ${r.status}`);
    return String((await r.json()).response || '').trim();
  }

  /* Returns what she sees; remembers it with whatever was said when the picture was shown. */
  async function see(base64, said = '') {
    const bytes = Buffer.from(String(base64 || ''), 'base64');
    if (!bytes.length || bytes.length > MAX_BYTES) throw new Error('that picture is empty or over 15 MB');
    const png = bytes[0] === 0x89 && bytes[1] === 0x50;
    const jpg = bytes[0] === 0xff && bytes[1] === 0xd8;
    const webp = bytes.slice(8, 12).toString('latin1') === 'WEBP';
    if (!png && !jpg && !webp) throw new Error('only PNG, JPEG or WebP pictures');
    const id = crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 16);
    const list = read();
    let entry = list.find((e) => e.id === id);
    if (!entry) {
      const seen = await look(base64);
      if (!seen) return null;
      const file = `${id}.${png ? 'png' : jpg ? 'jpg' : 'webp'}`;
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, file), bytes, { mode: 0o600 });
      entry = { id, file, seen, said: '', at: new Date().toISOString() };
      list.push(entry);
    }
    if (said.trim()) entry.said = said.trim().slice(0, 400);
    write(list);
    return entry.said ? `${entry.seen}\n(What he told you about it: ${entry.said})` : entry.seen;
  }

  /* The pictures that fit what he just said, for her to recall. */
  function recall(message, limit = 2) {
    const text = String(message || '').toLowerCase();
    const asking = /\b(picture|photo|pic|image|see|saw|look|looks|looked|wear|wearing|outfit|remember (me|you|that))\b/.test(text);
    const words = new Set(text.match(/[a-z]{4,}/g) || []);
    const scored = read().map((e) => {
      const hay = `${e.said} ${e.seen}`.toLowerCase();
      let score = 0;
      for (const w of words) if (hay.includes(w)) score += 1;
      return { e, score };
    }).filter((x) => x.score >= 2 || (asking && x.score >= 0));
    scored.sort((a, b) => b.score - a.score || b.e.at.localeCompare(a.e.at));
    return scored.slice(0, limit).map(({ e }) => `${e.said || 'A picture he showed you.'} You saw: ${e.seen.slice(0, 420)}`).join('\n');
  }

  return { see, recall, list: read };
}
