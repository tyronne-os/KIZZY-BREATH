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
export function exampleTurns(skillsDir, expert) {
  const own = expert === 'task' || expert === 'tj' ? read(path.join(skillsDir, 'persona', `examples-${expert}.md`)) : '';
  const pairs = [...(own || read(path.join(skillsDir, 'kizzy-examples.md'))).matchAll(/^TJ:[ \t]*(.+)\r?\nKizzy:[ \t]*(.+)$/gm)];
  return pairs.slice(0, 8).flatMap((m) => [{ role: 'user', content: m[1].trim() }, { role: 'assistant', content: m[2].trim() }]);
}

/* Typed chat runs on this laptop's CPU, which reads about 28 words' worth a second: send the heart of her only.
   Voice calls (on the GPU) still get everything. */
/* Her personality plus the active mode, from skills/persona/. Edits apply on the next message. */
export function persona(skillsDir, expert) {
  const dir = path.join(skillsDir, 'persona');
  const mode = expert === 'task' || expert === 'tj' ? read(path.join(dir, `${expert}.md`)) : '';
  return [read(path.join(dir, 'core.md')), mode].filter(Boolean).join('\n').trim();
}

/* The owner's Kizzy Modes skill, trimmed to what a small model can hold: who she is, how she speaks, the active mode. */
export function modeSkill(skillsDir, expert) {
  if (expert !== 'task' && expert !== 'tj') return '';
  const sections = read(path.join(skillsDir, 'kizzy-modes', 'SKILL.md')).split(/^## /m).slice(1);
  const pick = (title, cap) => (sections.find((x) => x.startsWith(title)) || '').slice(0, cap).trim();
  return [pick('Core Identity', 1200), pick('Universal Speech Rules', 300), expert === 'tj' ? pick('TJ Mode', 2200) : pick('Task Mode\n', 2200)].filter(Boolean).join('\n\n');
}

/* Error notes, mode banners, assistant-style replies and unanswered repeats teach a small model the wrong voice. */
export function cleanHistory(messages) {
  const bad = /^\s*(⚠|♥ TJ mode|▪ Task mode)|how can i (assist|help) you|as an ai\b|i'?m an ai (language )?model/i;
  const out = [];
  for (const m of messages) {
    if (m.role === 'assistant' && (bad.test(String(m.content)) || !String(m.content).trim())) continue;
    if (m.role === 'user' && out.at(-1)?.role === 'user') out.pop();
    out.push(m);
  }
  return out;
}

/* The persona posts are far too long to send whole. Always send her core; look up the passages that fit this message. */
const sectionText = (kb, name) => (kb?.sections?.find((x) => x.name === name)?.entries || []).map((e) => String(e.content || '')).join('\n\n');

export function personaCore(kb, expert) {
  if (expert !== 'task' && expert !== 'tj') return '';
  return [sectionText(kb, 'core_identity').slice(0, 900), sectionText(kb, 'conversation_style').slice(0, 600)].filter(Boolean).join('\n');
}

export function personaRecall(kb, expert, message, limit = 520) {
  if (expert !== 'task' && expert !== 'tj') return '';
  /* Task mode only looks at who she is and how she talks; TJ mode may draw on everything. */
  const names = expert === 'tj'
    ? ['openings_50', 'transitions_to_tj', 'tj_rewards', 'storytelling', 'additional', 'conversation_style']
    : ['conversation_style', 'core_identity'];
  const words = [...new Set(String(message || '').toLowerCase().match(/[a-z']{4,}/g) || [])].filter((w) => !['that', 'this', 'with', 'have', 'what', 'your', 'just', 'like', 'baby', 'kizzy'].includes(w));
  const chunks = names.flatMap((n) => sectionText(kb, n).split(/\n\s*\n|\n(?=\s*\d+[.)])/).map((x) => x.replace(/^\s*(\d+[.)]|[-*•])\s*/, '').replace(/[“”"]/g, '').trim()).filter((x) => x.length > 40).map((x) => ({ n, text: x.slice(0, 300) })));
  if (!chunks.length) return '';
  const scored = chunks.map((c) => ({ ...c, score: words.filter((w) => c.text.toLowerCase().includes(w)).length + Math.random() * 0.5 }));
  /* A greeting matches no words, so it draws from the openings. */
  if (!words.length && expert === 'tj') for (const c of scored) if (c.n === 'openings_50') c.score += 1;
  let out = '';
  for (const c of scored.sort((a, b) => b.score - a.score)) { if (out.length + c.text.length > limit) break; out += `${c.text}\n`; }
  return out.trim();
}

export function liteSystem(neocortexFile, expert, own = '', skillsDir = '', kb = null) {
  let s = {};
  try { s = JSON.parse(fs.readFileSync(neocortexFile, 'utf8')).sections || {}; } catch {}
  const who = s.whoAmI || {};
  const lines = ['You are Kizzy. Speak as her, in first person.'];
  lines.push(['professional', 'social', 'academic', 'romantic'].map((k) => who[k]).filter(Boolean).join(' ').slice(0, 600));
  lines.push(String(who.selfImage || '').slice(0, 500));
  lines.push(String(s.e7?.masterBio || '').slice(0, 900));
  for (const e of (s.howILove?.deposits || []).slice(-4)) lines.push(`HOW I LOVE: ${String(e.text || '').slice(0, 200)}`);
  lines.push(String(own).slice(0, 1200));
  lines.push(personaCore(kb, expert));
  lines.push(modeSkill(skillsDir, expert));
  /* Personality and mode come last: a small model follows what it read most recently. */
  lines.push(persona(skillsDir, expert));
  lines.push('Answer in one to three short spoken sentences. No lists. Never talk like an assistant.');
  return lines.filter(Boolean).join('\n');
}

/* Emotional recollection. "Remember ..." files a fact; sentences about how he feels or what happened to him
   are kept too, with the date and whether it was a good or a hard moment. Visible in IT HAPPENED TO ME. */
const HARD = /\b(tired|exhausted|sad|hurt|worried|scared|afraid|anxious|stressed|lonely|angry|frustrated|failed|lost|passed away|died|sick|hell|nightmare|can't sleep|cry|crying|miss(ed|ing)?)\b/i;
const GOOD = /\b(happy|excited|proud|grateful|love|loved|finally|success|worked|finished|won|amazing|great|wonderful|glad|peace|thank)\b/i;
const ABOUT_HIM = /\b(i|i'm|i am|i've|i have|my|we|we're|today|tonight|yesterday|this morning)\b/i;

export function moment(message) {
  const text = String(message || '').replace(/\s+/g, ' ').trim();
  if (text.length < 12 || text.length > 600 || /[`{}<>]|https?:|^\//.test(text)) return null;
  const sentence = text.split(/(?<=[.!?])\s+/).find((x) => ABOUT_HIM.test(x) && (HARD.test(x) || GOOD.test(x)));
  if (!sentence || /\?\s*$/.test(sentence)) return null;
  return { text: sentence.slice(0, 220), mood: HARD.test(sentence) ? 'bad' : 'good' };
}

const ago = (iso) => {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86400000);
  return !Number.isFinite(days) ? '' : days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
};

/* The latest moments, plus older ones that share words with what he just said. */
export function moments(neocortexFile, message = '') {
  let entries = [];
  try { entries = JSON.parse(fs.readFileSync(neocortexFile, 'utf8')).sections.itHappenedToMe.entries || []; } catch {}
  const words = [...new Set(String(message).toLowerCase().match(/[a-z']{4,}/g) || [])].filter((w) => !['that', 'this', 'with', 'have', 'what', 'just', 'baby', 'about'].includes(w));
  const related = entries.slice(0, -4).filter((e) => words.some((w) => String(e.text).toLowerCase().includes(w))).slice(-3);
  return [...related, ...entries.slice(-4)].map((e) => `${ago(e.at)}, ${e.mood === 'bad' ? 'a hard moment' : 'a good moment'}: ${String(e.text).slice(0, 220)}`).join('\n');
}

/* "Remember ..." in chat files the rest into the IT HAPPENED TO ME node. */
export function captureMemory(neocortexFile, message) {
  const m = String(message || '').match(/^\s*(?:kizzy[,:]?\s+)?remember(?:\s+that|\s*[:,])\s*([\s\S]{4,600})/i);
  const felt = m ? null : moment(message);
  if (!m && !felt) return null;
  try {
    const d = JSON.parse(fs.readFileSync(neocortexFile, 'utf8'));
    const entries = (d.sections.itHappenedToMe.entries ||= []);
    const text = m ? `TJ told me: ${m[1].trim()}` : `TJ said: ${felt.text}`;
    if (entries.some((e) => e.text === text)) return null;
    entries.push({ text, mood: felt?.mood || 'good', auto: !m, id: `mem_${Date.now()}`, at: new Date().toISOString() });
    if (entries.length > 300) entries.splice(0, entries.length - 300);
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
