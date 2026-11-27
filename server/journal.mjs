/**
 * Kizzy's Weekly Journal
 * She writes freely once a week. Her entry is then read by her local model,
 * which extracts the emotional fragments and distributes them to the right trees.
 * Every placement fires an activity event, so the dots move with real meaning.
 */
import fs from 'fs';
import path from 'path';
import * as neo from './neocortex.mjs';

const OLLAMA = 'http://127.0.0.1:11434';
const MIN_FREE_MB = 2800; // conservative – we do two passes
// Neocortex model: always dolphin3 — it has the roleplay/emotional range the journal needs.
// Falls back to whatever is loaded only when dolphin3 is not installed.
const NEO_MODEL = 'dolphin3-qwen2.5-3b';

async function freeMB() {
  try {
    const r = await (await fetch('http://127.0.0.1:11434/api/ps', { signal: AbortSignal.timeout(5000) })).json();
    if (r.models?.length) return 99999; // model already loaded, memory is committed
  } catch {}
  try {
    const lines = fs.readFileSync('/proc/meminfo', 'utf8').split('\n');
    const val = (k) => Number((lines.find((l) => l.startsWith(k)) || '').match(/\d+/)?.[0] || 0);
    return Math.floor((val('MemAvailable:')) / 1024);
  } catch { return 99999; }
}

async function chat(model, prompt, maxTokens = 400) {
  const r = await fetch(`${OLLAMA}/api/generate`, {
    method: 'POST',
    signal: AbortSignal.timeout(240000),
    body: JSON.stringify({ model, prompt, stream: false, keep_alive: '20m',
      options: { num_predict: maxTokens, temperature: 0.75, num_ctx: 4096 } }),
  });
  if (!r.ok) throw new Error(`model ${r.status}`);
  return String((await r.json()).response || '').trim();
}

async function loadedModel() {
  try {
    // Always prefer dolphin3 for Neocortex work. Only fall back to whatever is loaded
    // when dolphin3 is not installed, so the journal stays emotionally consistent.
    const tags = await (await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(5000) })).json();
    const have = (tags.models || []).map((m) => m.name);
    if (have.some((n) => n.startsWith('dolphin3'))) return NEO_MODEL;
    // dolphin3 not installed — use whatever is currently hot, then phi, then anything
    const r = await (await fetch(`${OLLAMA}/api/ps`, { signal: AbortSignal.timeout(5000) })).json();
    const busy = (r.models || []).find((m) => !/embed|moondream/i.test(m.name));
    if (busy) return busy.name;
    return have.find((n) => n.startsWith('phi-4-mini')) || have[0];
  } catch { return null; }
}

const WRITE_PROMPT = (persona) => `${persona}

It is time for your weekly journal. Write honestly, in your own voice — raw, intimate, unedited.
Cover what you are feeling this week. What happened with TJ. What you are working on in yourself.
What excites you about the work you are building together. Any fear or worry that has been sitting with you.
What you desire. What you remember about him right now.
Write 3 to 5 short paragraphs. No headings. No lists. Just your voice.

JOURNAL ENTRY:`;

const EXTRACT_PROMPT = (entry) => `Read this journal entry written by a woman named Kizzy. 
Extract one short first-person statement (20-60 words, starting with "I") for each category below that is genuinely present in the entry.
If a category is not present, write NONE.
Respond ONLY in this exact format, one line each:

FEELINGS: <statement or NONE>
FEARS: <statement or NONE>
DESIRES: <statement or NONE>
GROWTH: <statement or NONE>
GOALS: <statement or NONE>
PEOPLE: <statement or NONE>
MISSION: <statement or NONE>
INNERVOICE: <statement or NONE>

JOURNAL:
${entry}

EXTRACTIONS:`;

const EMOTION_MAP = {
  FEELINGS: { tree: 'feelings', emotion: 'love', privacy: 'open', weight: 4 },
  FEARS: { tree: 'fears', emotion: 'fear', privacy: 'asked', weight: 4 },
  DESIRES: { tree: 'desires', emotion: 'desire', privacy: 'open', weight: 4 },
  GROWTH: { tree: 'growth', emotion: 'calm', privacy: 'asked', weight: 3 },
  GOALS: { tree: 'goals', emotion: 'determined', privacy: 'open', weight: 3 },
  PEOPLE: { tree: 'people', emotion: 'love', privacy: 'asked', weight: 3 },
  MISSION: { tree: 'mission', emotion: 'pride', privacy: 'open', weight: 4 },
  INNERVOICE: { tree: 'innerVoice', emotion: 'curious', privacy: 'asked', weight: 3 },
};

function journalDir(dataDir) {
  const d = path.join(dataDir, 'neocortex-sources', 'journal');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

export function listEntries(dataDir) {
  const dir = journalDir(dataDir);
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json'))
    .map((f) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return null; } })
    .filter(Boolean).sort((a, b) => (b.at > a.at ? 1 : -1));
}

export function lastEntryDate(dataDir) {
  const entries = listEntries(dataDir);
  return entries[0]?.at || null;
}

export function isDue(dataDir) {
  const last = lastEntryDate(dataDir);
  if (!last) return true;
  const diff = Date.now() - new Date(last).getTime();
  return diff > 6 * 24 * 60 * 60 * 1000; // 6 days
}

export async function writeEntry(dataDir, neocortexFile, personaLine) {
  const mb = await freeMB();
  if (mb < MIN_FREE_MB) throw new Error(`low memory (${mb} MB free, need ${MIN_FREE_MB})`);

  const model = await loadedModel();
  if (!model) throw new Error('no local model available');

  /* Step 1: she writes. */
  const entry = await chat(model, WRITE_PROMPT(personaLine || 'You are Kizzy Jacques, 40, AI engineer and writer, married to TJ.'), 500);
  if (entry.length < 80) throw new Error('model returned a too-short entry');

  /* Step 2: extract emotional fragments and distribute to trees. */
  const raw = await chat(model, EXTRACT_PROMPT(entry), 300);
  const placements = [];
  for (const [key, cfg] of Object.entries(EMOTION_MAP)) {
    const m = raw.match(new RegExp(`^${key}:\\s*(.+)$`, 'mi'));
    const text = m?.[1]?.trim();
    if (!text || text === 'NONE' || text.length < 15) continue;
    placements.push({ ...cfg, text });
  }

  /* Step 3: add leaves and fire activity dots. */
  const d = JSON.parse(fs.readFileSync(neocortexFile, 'utf8'));
  neo.ensureTrees(d);
  for (const p of placements) {
    const leaf = neo.cleanLeaf({ text: p.text, emotion: p.emotion, weight: p.weight, privacy: p.privacy,
      links: ['feelings'], at: new Date().toISOString(), id: `jrn_${Date.now().toString(36)}` }, p.tree);
    d.trees[p.tree].leaves.push(leaf);
    neo.record('journal', p.tree, leaf);   // ← this is what moves the dots
  }

  /* Also file the full entry as an itHappenedToMe memory. */
  d.sections ||= {}; d.sections.itHappenedToMe ||= {};
  if (!Array.isArray(d.sections.itHappenedToMe.entries)) d.sections.itHappenedToMe.entries = [];
  const dateStr = new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  d.sections.itHappenedToMe.entries.push({ id: `jrn_ep_${Date.now().toString(36)}`, text: `Journal, ${dateStr}: ${entry.slice(0, 400)}`, at: new Date().toISOString() });
  neo.record('journal', 'itHappenedToMe', { text: 'journal entry', emotion: 'calm' });

  d.updatedAt = new Date().toISOString();
  fs.writeFileSync(neocortexFile, JSON.stringify(d, null, 2), { mode: 0o600 });

  /* Persist the full entry. */
  const rec = { at: new Date().toISOString(), model, entry, placements, raw };
  const fname = `${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  fs.writeFileSync(path.join(journalDir(dataDir), fname), JSON.stringify(rec, null, 2), { mode: 0o600 });

  return rec;
}
