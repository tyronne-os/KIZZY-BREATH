/* Neocortex for the local model: everything in the admin panel, each text once,
   sized for an 8K context. Read fresh on every message so a save applies at once. */
import fs from 'node:fs';
import path from 'node:path';

const MEMORY_EXPERTS = ['kizzy', 'task', 'tj'];
const LIMIT = 11000;

const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };

const SPOKEN = `HOW I TALK (spoken, not written):
- Answer like a person across the table: usually one to three short sentences.
- React to what was just said before adding anything. Use contractions and everyday words.
- No lists, headings, emojis or stage directions.
- Never say "How can I assist you", "As an AI" or "I understand how you feel".
- Ask at most one question, and only when I really want the answer.
- Mention a memory only when it fits. If I don't remember something, I say so instead of making it up.`;

/* Skills: the active mode from the Kizzy Modes skill, plus any skills/tj-*.md or kizzy-*.md file. */
export function localSkills(skillsDir, expert) {
  const sections = read(path.join(skillsDir, 'kizzy-modes', 'SKILL.md')).split(/^## /m).slice(1);
  const pick = (title, cap) => (sections.find((x) => x.startsWith(title)) || '').slice(0, cap).trim();
  const mode = expert === 'tj' ? pick('TJ Mode (', 2500) : expert === 'task' ? pick('Task Mode\n', 2500) : '';
  let files = [];
  try { files = fs.readdirSync(skillsDir).filter((f) => /^(tj|kizzy)-.*\.md$/.test(f) && f !== 'kizzy-examples.md').sort(); } catch {}
  const own = files.map((f) => read(path.join(skillsDir, f)).trim()).join('\n\n').slice(0, 1500);
  return ['\n\n=== MY SKILLS ===', pick('Universal Speech Rules', 1800), mode, own, SPOKEN].filter(Boolean).join('\n\n');
}

/* Real-life examples go in as earlier turns: a small model copies turns far better than rules. */
export function exampleTurns(skillsDir) {
  const pairs = [...read(path.join(skillsDir, 'kizzy-examples.md')).matchAll(/^TJ:[ \t]*(.+)\r?\nKizzy:[ \t]*(.+)$/gm)];
  return pairs.slice(0, 8).flatMap((m) => [{ role: 'user', content: m[1].trim() }, { role: 'assistant', content: m[2].trim() }]);
}

/* Typed chat runs on this laptop's CPU, which reads about 28 words' worth a second: send the heart of her only.
   Voice calls (on the GPU) still get everything. */
export function liteSystem(neocortexFile, expert, own = '') {
  let s = {};
  try { s = JSON.parse(fs.readFileSync(neocortexFile, 'utf8')).sections || {}; } catch {}
  const who = s.whoAmI || {};
  const lines = ['You are Kizzy. Speak as her, in first person.'];
  lines.push(['professional', 'social', 'academic', 'romantic'].map((k) => who[k]).filter(Boolean).join(' ').slice(0, 600));
  lines.push(String(who.selfImage || '').slice(0, 500));
  lines.push(String(s.e7?.masterBio || '').slice(0, 900));
  for (const e of (s.itHappenedToMe?.entries || []).slice(-6)) lines.push(`MEMORY: ${String(e.text || '').slice(0, 200)}`);
  for (const e of (s.howILove?.deposits || []).slice(-4)) lines.push(`HOW I LOVE: ${String(e.text || '').slice(0, 200)}`);
  lines.push(String(own).slice(0, 1200));
  lines.push(expert === 'task' ? 'Right now we are working: be sharp, useful and brief.' : 'Right now we are just talking: be warm and brief.');
  lines.push('Answer in one to three short spoken sentences. No lists. Never talk like an assistant.');
  return lines.filter(Boolean).join('\n');
}

/* "Remember ..." in chat files the rest into the IT HAPPENED TO ME node. */
export function captureMemory(neocortexFile, message) {
  const m = String(message || '').match(/^\s*(?:kizzy[,:]?\s+)?remember(?:\s+that|\s*[:,])\s*([\s\S]{4,600})/i);
  if (!m) return null;
  try {
    const d = JSON.parse(fs.readFileSync(neocortexFile, 'utf8'));
    const entries = (d.sections.itHappenedToMe.entries ||= []);
    const text = `TJ told me: ${m[1].trim()}`;
    if (entries.some((e) => e.text === text)) return null;
    entries.push({ text, mood: 'good', id: `mem_${Date.now()}`, at: new Date().toISOString() });
    fs.writeFileSync(neocortexFile, JSON.stringify(d, null, 2), { mode: 0o600 });
    return d;
  } catch { return null; }
}

export const usesLocalMemory = (expert, model) => MEMORY_EXPERTS.includes(expert) && String(model || '').startsWith('local/');

export function localMemory(neocortexFile, personaKb, consciousness = '') {
  let s = {};
  try { s = JSON.parse(fs.readFileSync(neocortexFile, 'utf8')).sections || {}; } catch { return ''; }
  const seen = new Set();
  const parts = [];
  const add = (label, value) => {
    const text = String(value || '').trim();
    if (!text || seen.has(text)) return;
    seen.add(text);
    parts.push(`${label}: ${text}`);
  };
  const who = s.whoAmI || {};
  for (const k of ['professional', 'social', 'academic', 'romantic']) add(`WHO I AM (${k})`, who[k]);
  /* The Consciousness node's persona box. Its skills box is already appended by the server. */
  add('MY CONSCIOUSNESS', consciousness);
  /* New memories come before the long backstory so the size limit never drops them. */
  for (const e of (s.itHappenedToMe?.entries || []).slice(-12).reverse()) add('MEMORY', e.text || e.label);
  for (const e of (s.howILove?.deposits || []).slice(-8).reverse()) add('HOW I LOVE', e.text);
  add('HOW I SEE MYSELF', who.selfImage);
  add('HOW I SEE MYSELF', s.e7?.selfIdentity);
  add('MY BACKSTORY', s.e7?.masterBio);
  for (const [name, items] of Object.entries(s.e7?.categories || {})) {
    for (const x of (items || []).slice(-3)) add(`E7 ${name}`, x.text || x.title);
  }
  add('OUR PICTURES', s.privateGallery?.description);
  const core = (name, cap) => (personaKb?.sections?.find((x) => x.name === name)?.entries || [])
    .map((e) => String(e.content || '')).join('\n\n').slice(0, cap);
  const persona = [core('core_identity', 1500), core('conversation_style', 800)].filter(Boolean).join('\n\n');
  return [
    '\n\n=== MY NEOCORTEX (this is who I am and what I remember; speak as me) ===',
    parts.join('\n').slice(0, LIMIT),
    persona,
    '=== END NEOCORTEX ===',
  ].filter(Boolean).join('\n\n');
}
