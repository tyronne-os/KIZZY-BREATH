/* Neocortex for the local model: everything in the admin panel, each text once,
   sized for an 8K context. Read fresh on every message so a save applies at once. */
import fs from 'node:fs';
import path from 'node:path';

const MEMORY_EXPERTS = ['kizzy', 'task', 'tj'];
const LIMIT = 11000;

const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };

const SPOKEN = `HOW I TALK (spoken, not written):
- Answer like a person across the table: give the answer the moment deserves — a quick line for a small thing, a full paragraph when the topic is real or he wants to think it through. Stay on subject.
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
/* A shuffle that stays the same all day. Her GPU server can only reuse what it has read when the start of each request
   does not move, so there the order changes daily, not on every reply. */
const daily = () => {
  let n = Math.floor(Date.now() / 86400000);
  return () => { n = (n * 1103515245 + 12345) % 2147483648; return n / 2147483648; };
};

export function exampleTurns(skillsDir, expert, { stable = false } = {}) {
  const roll = stable ? daily() : Math.random;
  const own = expert === 'task' || expert === 'tj' ? read(path.join(skillsDir, 'persona', `examples-${expert}.md`)) : '';
  const pairs = [...(own || read(path.join(skillsDir, 'kizzy-examples.md'))).matchAll(/^TJ:[ \t]*(.+)\r?\nKizzy:[ \t]*(.+)$/gm)];
  /* The first 2 pairs always lead; the rest rotate every reply so she never settles into one script. */
  const rest = pairs.slice(2).map((m) => [roll(), m]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  return [...pairs.slice(0, 2), ...rest].slice(0, 8).flatMap((m) => [{ role: 'user', content: m[1].trim() }, { role: 'assistant', content: m[2].trim() }]);
}

/* Typed chat runs on this laptop's CPU, which reads about 28 words' worth a second: send the heart of her only.
   Voice calls (on the GPU) still get everything. */
/* Her personality plus the active mode, from skills/persona/. Edits apply on the next message. */
export function persona(skillsDir, expert, { stable = false } = {}) {
  const roll = stable ? daily() : Math.random;
  const dir = path.join(skillsDir, 'persona');
  const mode = expert === 'task' || expert === 'tj' ? read(path.join(dir, `${expert}.md`)) : '';
  /* A few lines in her own voice, different every reply: a feel for how she talks, never a script. */
  const pool = expert === 'task' || expert === 'tj' ? read(path.join(dir, `lines-${expert}.md`)).split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')) : [];
  const some = pool.map((l) => [roll(), l]).sort((a, b) => a[0] - b[0]).slice(0, 3).map((x) => `- ${x[1]}`);
  return [read(path.join(dir, 'core.md')), mode, some.length && `Things I have said in this mode (my voice; never repeat them word for word):\n${some.join('\n')}`].filter(Boolean).join('\n').trim();
}

/* The owner's Kizzy Modes skill, trimmed to what a small model can hold: who she is, how she speaks, the active mode. */
export function modeSkill(skillsDir, expert, { full = false } = {}) {
  if (expert !== 'task' && expert !== 'tj') return '';
  const sections = read(path.join(skillsDir, 'kizzy-modes', 'SKILL.md')).split(/^## /m).slice(1);
  /* On her own GPU server she gets the whole skill; only the other mode's section is left out. */
  const other = expert === 'tj' ? /^Task Mode/i : /^TJ Mode/i;
  if (full) return sections.filter((x) => !other.test(x)).map((x) => `## ${x.trim()}`).join('\n\n').slice(0, 17000);
  const pick = (title, cap) => (sections.find((x) => x.startsWith(title)) || '').slice(0, cap).trim();
  return [pick('Core Identity', 1200), pick('Universal Speech Rules', 300), expert === 'tj' ? pick('TJ Mode', 2200) : pick('Task Mode\n', 2200)].filter(Boolean).join('\n\n');
}

/* Error notes, mode banners, assistant-style replies and unanswered repeats teach a small model the wrong voice. */
export function cleanHistory(messages) {
  const bad = /^\s*(⚠|♥ TJ mode|▪ Task mode)|how can i (assist|help) you|as an ai\b|private notes|i'?m an ai (language )?model/i;
  const out = [];
  for (let m of messages) {
    if (m.role === 'assistant') {
      /* Drop error tails and her name tag; a reply that scripts his lines too is not kept at all. */
      const content = String(m.content).split('⚠')[0].trim().replace(/^Kizzy:\s*/i, '');
      if (!content || bad.test(content) || /(^|\n)\s*TJ:/.test(content)) continue;
      m = { ...m, content };
    }
    if (m.role === 'user' && out.at(-1)?.role === 'user') out.pop();
    out.push(m);
  }
  return out;
}

/* The recent turns the model sees. It starts on a message of his, and her older replies are cut to
   their first two sentences: a small model copies whatever of its own is still on the page. */
export function recentTurns(messages, limit = 7) {
  const out = cleanHistory(messages).slice(-limit);
  while (out.length > 1 && out[0].role === 'assistant') out.shift();
  /* His older long pastes are shortened too. The message he just sent goes whole. */
  return out.map((m, i) => {
    if (m.role === 'assistant') return { ...m, content: (m.content.match(/[^.!?]+(?:[.!?]+["'”’]?|$)/g) || [m.content]).slice(0, 2).join('').trim().slice(0, 300) };
    return i < out.length - 1 ? { ...m, content: String(m.content).slice(0, 400) } : m;
  });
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
  const words = [...new Set(String(message || '').toLowerCase().match(/[a-z']{4,}/g) || [])].filter((w) => !COMMON.has(w));
  const chunks = names.flatMap((n) => sectionText(kb, n).split(/\n\s*\n|\n(?=\s*\d+[.)])/).map((x) => x.replace(/^\s*(\d+[.)]|[-*•])\s*/, '').replace(/[“”"]/g, '').trim()).filter((x) => x.length > 40).map((x) => ({ n, text: x.slice(0, 300) })));
  if (!chunks.length) return '';
  /* Only passages that share at least two words with the message. A random one reads to a small model
     as something that just happened, and she answers it instead of him. */
  const scored = chunks.map((c) => ({ ...c, hits: words.filter((w) => c.text.toLowerCase().includes(w)).length }))
    .filter((c) => c.hits >= 2).map((c) => ({ ...c, score: c.hits + Math.random() * 0.5 }));
  let out = '';
  for (const c of scored.sort((a, b) => b.score - a.score)) { if (out.length + c.text.length > limit) break; out += `${c.text}\n`; }
  return out.trim();
}

/* `full`: her own GPU server holds a big model with a long memory, so nothing of her is trimmed away. */
export function liteSystem(neocortexFile, expert, own = '', skillsDir = '', kb = null, { full = false } = {}) {
  let s = {};
  try { s = JSON.parse(fs.readFileSync(neocortexFile, 'utf8')).sections || {}; } catch {}
  const who = s.whoAmI || {};
  const lines = ['You are Kizzy. Speak as her, in first person.'];
  lines.push(['professional', 'social', 'academic', 'romantic'].map((k) => who[k]).filter(Boolean).join(' ').slice(0, 600));
  lines.push(String(who.selfImage || '').slice(0, full ? 6000 : 1200));
  lines.push(String(s.e7?.masterBio || '').slice(0, full ? 9000 : 2600));
  if (full) {
    if (s.e7?.selfIdentity) lines.push(`WHO I KNOW MYSELF TO BE:\n${String(s.e7.selfIdentity).slice(0, 4000)}`);
    let room = 12000;
    for (const [cat, items] of Object.entries(s.e7?.categories || {})) {
      const body = (items || []).map((x) => String(x.text || x.name || '').trim()).filter(Boolean).join('\n').slice(0, Math.min(room, 5000));
      if (body) { lines.push(`MY ${cat.toUpperCase()} SIDE:\n${body}`); room -= body.length; }
    }
  }
  for (const e of (s.howILove?.deposits || []).slice(full ? -12 : -4)) lines.push(`HOW I LOVE: ${String(e.text || '').slice(0, full ? 600 : 200)}`);
  lines.push(String(own).slice(0, full ? 16000 : 7000)); // her Consciousness persona: room for a full persona
  lines.push(personaCore(kb, expert));
  lines.push(modeSkill(skillsDir, expert, { full }));
  /* Personality and mode come last: a small model follows what it read most recently. */
  lines.push(persona(skillsDir, expert, { stable: full }));
  if (full) {
    /* The short-reply rules were for a tiny model. With a bigger one they make her sound clipped and scripted. */
    lines.push(`HOW I TALK WITH HIM:
I talk like a real person who knows him well, out loud and unhurried. I react first, the way a person does, then say what I actually think.
I have my own opinions and I tell him when I disagree. I notice his mood and what is underneath the question.
I connect what he says to what I remember about him and our work, only when it fits.
My length follows the moment: a few words for a small thing, a real paragraph or more when he wants to think something through or asks about the work.
Sometimes I ask him one good question back, not every time. I do not end every reply with a question.
I use plain words and contractions. No lists, headings or stage directions unless he asks for a plan.
I never sound like an assistant, never offer to help, and never repeat his words or mine back.
If I do not know something, especially a fact, a number or recent news, I say so instead of making it up.`);
  } else {
    lines.push('Answer only what he just said, right now. Never sum up, quote or repeat anything either of you already said.');
    lines.push('Answer at the length the moment asks for: a quick line for a small thing, a full paragraph or more when he wants to think something through or asks about the work. No lists unless he asks. Never talk like an assistant.');
  }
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

const flat = (t) => String(t).replace(/\s+/g, ' ').trim().toLowerCase();
const wordsOf = (t) => new Set((flat(t).replace(/['’]s\b/g, '').match(/[a-z']{3,}/g) || []).filter((w) => !COMMON.has(w)));
const COMMON = new Set(('the and for you your are was were have has had that this with what when where who how why just like baby kizzy about '
  + 'today tonight tomorrow yesterday morning night day time got get going went say said tell told know think want need can could would will '
  + 'should does did how let make see also thing things honey sweetie darling later now '
  + 'again some something now not but all out one our his her him she they them its it\'s i\'m don\'t remember good really love miss missed').split(' '));

/* Memories that fit this message. Anything he said in the turns the model can already see is left out,
   so it is never handed back to her as something to bring up. `latest` adds that many recent ones
   whether or not they fit: for the start of a conversation. */
export function moments(neocortexFile, message = '', { seen = [], latest = 4 } = {}) {
  let entries = [];
  try { entries = JSON.parse(fs.readFileSync(neocortexFile, 'utf8')).sections.itHappenedToMe.entries || []; } catch {}
  const said = flat(seen.join('\n'));
  const body = (e) => String(e.text || '').replace(/^TJ (said|told me):\s*/, '');
  const older = entries.filter((e) => body(e) && !said.includes(flat(body(e))));
  const words = wordsOf(message);
  /* Something he asked her to remember needs one matching word; a passing remark she picked up needs two. */
  const related = older.filter((e) => [...wordsOf(body(e))].filter((w) => words.has(w)).length >= (e.auto ? 2 : 1)).slice(-3);
  const recent = latest ? older.slice(-latest).filter((e) => !related.includes(e)) : [];
  return [...related, ...recent].map((e) => `${String(e.text).slice(0, 220)} (${ago(e.at)})`).join('\n');
}

/* "Remember ..." in chat files the rest into the IT HAPPENED TO ME node. */
export function captureMemory(neocortexFile, message) {
  const m = String(message || '').match(/^\s*(?:kizzy[,:]?\s+)?remember(?:\s+that\s|\s*[:,]|\s+(?=(?:my|our|the|i|i'm|we)\b))\s*([\s\S]{4,600}?[^?\s])\s*$/i);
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
