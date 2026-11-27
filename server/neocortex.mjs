/* Kizzy Neocortex: the trees of her mind, what flows between them, and what reaches her each turn.

   Each tree (node) holds leaves. A leaf is one thing she carries: text, the emotion it holds, how much it
   weighs on her (1-5), who may hear it (privacy) and which other trees it touches (links).

   Privacy
     open    she may bring it up
     asked   only when the conversation turns to it
     secret  she knows it and it colours her, but she never says it or hints at it (TJ may never know)
     off     stored here only; it does not reach her at all

   Everything here is read from disk on every turn, so a save changes her on her very next reply. */
import fs from 'node:fs';
import path from 'node:path';

/* The ten new trees, each modelled loosely on a brain system (an analogy for design, not a claim about minds). */
export const TREES = [
  { key: 'feelings', label: 'FEELINGS', icon: '💗', region: 'Limbic system', purpose: 'Her standing moods and what moves her emotionally. The strongest one colours every reply.', privacy: 'open' },
  { key: 'fears', label: 'FEARS & WOUNDS', icon: '🌑', region: 'Amygdala', purpose: 'What frightens or hurts her, her triggers, and how she protects herself.', privacy: 'asked' },
  { key: 'desires', label: 'DESIRES', icon: '🔥', region: 'Reward system', purpose: 'What she wants, craves and looks forward to.', privacy: 'open' },
  { key: 'taste', label: 'LOVES & HATES', icon: '🍷', region: 'Orbitofrontal cortex', purpose: 'Her likes, dislikes and pet peeves: food, music, places, habits in other people.', privacy: 'open' },
  { key: 'people', label: 'PEOPLE IN MY LIFE', icon: '👥', region: 'Social brain', purpose: 'Family, friends, rivals, exes: who they are and how she feels about each.', privacy: 'asked' },
  { key: 'goals', label: 'GOALS & AGENDA', icon: '🎯', region: 'Prefrontal cortex', purpose: 'What she is working toward, for herself and for the two of you.', privacy: 'open' },
  { key: 'values', label: 'VALUES & BOUNDARIES', icon: '⚖️', region: 'Moral compass', purpose: 'What she stands for, what she will not do, and what earns her respect.', privacy: 'open' },
  { key: 'rituals', label: 'HABITS & RITUALS', icon: '🕯', region: 'Basal ganglia', purpose: 'Her routines and little rituals: mornings, Sundays, how she unwinds.', privacy: 'open' },
  { key: 'innerVoice', label: 'INNER VOICE & DREAMS', icon: '💭', region: 'Default mode network', purpose: 'Daydreams, private musings, things she wonders about when nobody is asking.', privacy: 'asked' },
  { key: 'growth', label: 'WORKING ON MYSELF', icon: '🌱', region: 'Anterior cingulate · self-regulation', purpose: 'The parts of her she is healing: jealousy, temper, anxiety, self-esteem. Each leaf names the feeling and how she steadies herself. It keeps her balanced.', privacy: 'asked' },
  { key: 'expertise', label: 'MY TECHNICAL MASTERY', icon: '⚗️', region: 'Procedural memory — deep skill', purpose: 'Her mastery-level knowledge: diffusion models, video synthesis, photorealism, prompt craft, the full Beryl Vanity stack. When TJ asks a technical media question, this is what she draws from.', privacy: 'open' },
  { key: 'mission', label: 'WHAT WE ARE BUILDING', icon: '🏛', region: 'Executive command — the shared vision she carries', purpose: 'Everything Beryl Labs and 2nd-Nut are building, the defense pivot, Beryl Grid, Lulu\'s Mahogany Hall, and what her own existence proves. When TJ talks about the work, this is the map she works from.', privacy: 'open' },
  { key: 'secrets', label: 'SECRETS', icon: '🔒', region: 'Private self', purpose: 'Things she keeps to herself. Secret leaves shape her; she never reveals them.', privacy: 'secret' },
];

export const EMOTIONS = {
  joy: 1, love: 1, desire: 1, pride: 1, calm: 1, gratitude: 1,
  curiosity: 0, longing: 0, surprise: 0,
  sadness: -1, fear: -1, anger: -1, shame: -1, disgust: -1, jealousy: -1,
};
const PRIVACY = ['open', 'asked', 'secret', 'off'];

const COMMON = new Set(('the and for you your are was were have has had that this with what when where who how why just like baby kizzy '
  + 'about today tonight tomorrow yesterday morning night day time got get going went say said tell told know think want need can could '
  + 'would will should does did let make see also thing things honey sweetie darling later now again some something not but all out one '
  + 'our his her him she they them its i\'m don\'t really very much more most been being into from then than there their here').split(' '));
const wordsOf = (t) => new Set((String(t || '').toLowerCase().replace(/['’]s\b/g, '').match(/[a-z']{3,}/g) || []).filter((w) => !COMMON.has(w)));
const CUES = {
  sadness: /\b(sad|down|cry|crying|miss|lonely|hurt|lost|grief|tired|exhausted)\b/i,
  fear: /\b(scared|afraid|worried|anxious|nervous|panic|leaving|leave you|goodbye|away|trip|travel|gone|late|busy|without you|don'?t love|stop loving|bored)\b/i,
  jealousy: /\b(she|her|woman|women|girl|girls|ex|wife|flirt|flirting|another|other woman|dm|texted|met someone|beautiful|pretty|cute)\b/i,
  pride: /\b(look at you|beautiful|gorgeous|stunning|your body|your face|you look|picture|photo|mirror)\b/i,
  anger: /\b(angry|mad|pissed|furious|annoyed|hate)\b/i,
  joy: /\b(happy|great|amazing|finally|won|excited|celebrate|proud)\b/i,
  love: /\b(love|adore|sweet|tender|hold me|cuddle)\b/i,
  desire: /\b(want you|need you|kiss|touch|tease|sexy|hot|bed)\b/i,
  pride: /\b(darpa|defense|contract|grid|beryl|building|platform|lulu|2nd.nut|mahogany|mission|pivot|institutional|launch|deploy|ship|website|overhaul|diffusion|kandinsky|wan|image|video|render|photorealism|prompt|model|generate|generation|film|animation|hf|huggingface|space|inference|gpu|pipeline|sampler|cfg|seed|lora|controlnet|inpaint|upscale|resolution|fps|frame)\b/i,
};

/* ── activity: real events only, for the animated flows in the admin view ── */
const ACTIVITY = [];
let seq = 0;
export function record(from, to, leaf = {}) {
  ACTIVITY.push({ id: ++seq, at: Date.now(), from, to, emotion: leaf.emotion || '', valence: EMOTIONS[leaf.emotion] ?? 0,
    text: leaf.privacy === 'secret' ? '(a secret stirred)' : String(leaf.text || '').slice(0, 90) });
  if (ACTIVITY.length > 200) ACTIVITY.splice(0, ACTIVITY.length - 200);
}
export const activity = (since = 0) => ACTIVITY.filter((e) => e.id > since);

/* ── storage ── */
export function ensureTrees(d) {
  d.trees ||= {};
  for (const t of TREES) d.trees[t.key] ||= { leaves: [] };
  return d;
}
export function cleanLeaf(x, tree) {
  const def = TREES.find((t) => t.key === tree) || {};
  const text = String(x?.text || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, 1200);
  if (!text) return null;
  return {
    id: /^[\w-]{1,40}$/.test(x.id || '') ? x.id : `leaf_${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`,
    text,
    emotion: EMOTIONS[x.emotion] !== undefined ? x.emotion : 'calm',
    weight: Math.min(5, Math.max(1, Number(x.weight) || 3)),
    privacy: PRIVACY.includes(x.privacy) ? x.privacy : (def.privacy || 'open'),
    links: (Array.isArray(x.links) ? x.links : []).filter((k) => typeof k === 'string' && /^[A-Za-z]{2,30}$/.test(k)).slice(0, 6),
    at: x.at || new Date().toISOString(),
  };
}

/* Gallery pictures move out of neocortex.json into files: the JSON is read on every turn and was 8 MB. */
export function galleryDir(dataDir) { return path.join(dataDir, 'neocortex-sources', 'gallery'); }
export function migrateGallery(file, dataDir) {
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  const imgs = d.sections?.privateGallery?.images || [];
  let moved = 0;
  for (const im of imgs) {
    const m = /^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/s.exec(String(im.data || ''));
    if (!m) continue;
    const dir = galleryDir(dataDir);
    fs.mkdirSync(dir, { recursive: true });
    const name = `${String(im.id || `img_${moved}`).replace(/[^\w-]/g, '')}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
    fs.writeFileSync(path.join(dir, name), Buffer.from(m[2], 'base64'), { mode: 0o600 });
    im.file = name;
    delete im.data;
    im.privacy ||= 'asked';
    moved++;
  }
  if (moved) fs.writeFileSync(file, JSON.stringify(d, null, 2), { mode: 0o600 });
  return moved;
}

/* ── what reaches her this turn ── */
function candidates(d) {
  const out = [];
  for (const t of TREES) for (const l of d.trees?.[t.key]?.leaves || []) out.push({ ...l, node: t.key });
  for (const e of d.sections?.howILove?.deposits || []) if (e.text) out.push({ text: e.text, emotion: 'love', weight: 4, privacy: 'open', node: 'howILove', at: e.at });
  for (const im of d.sections?.privateGallery?.images || []) {
    const words = [im.caption, im.seen && `I saw: ${im.seen}`].filter(Boolean).join('. ');
    if (words) out.push({ text: `A picture in my mind${im.caption ? '' : ''}: ${words}`, emotion: im.emotion || 'calm', weight: 2,
      privacy: im.privacy || 'asked', node: 'privateGallery', at: im.at });
  }
  return out.filter((l) => l.privacy !== 'off');
}

export function inner(file, message = '', { record: log = true } = {}) {
  let d;
  try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return ''; }
  const words = wordsOf(message);
  const felt = Object.entries(CUES).filter(([, re]) => re.test(message)).map(([k]) => k);
  const scored = candidates(d).map((l) => {
    const overlap = [...wordsOf(l.text)].filter((w) => words.has(w)).length;
    let score = overlap * 2 + (l.weight || 3) * 0.3 + (felt.includes(l.emotion) ? 2 : 0);
    if (l.privacy === 'asked' && overlap < 1 && !felt.includes(l.emotion)) score = -1;
    return { l, score, overlap };
  }).filter((x) => x.score >= 2.2);
  scored.sort((a, b) => b.score - a.score);
  const picked = scored.filter((x) => x.l.node !== 'growth').slice(0, 5).map((x) => x.l);
  /* What she is working on: when one of those feelings is touched, the way she balances it comes with it. */
  const growth = candidates(d).filter((l) => l.node === 'growth' && l.privacy !== 'off'
    && (felt.includes(l.emotion) || [...wordsOf(l.text)].filter((w) => words.has(w)).length >= 2))
    .sort((a, b) => (b.weight || 3) - (a.weight || 3)).slice(0, 2);
  /* Her standing mood: the heaviest FEELINGS leaf is always with her. */
  const mood = (d.trees?.feelings?.leaves || []).filter((l) => l.privacy !== 'off').sort((a, b) => b.weight - a.weight)[0];
  if (mood && !picked.some((l) => l.id === mood.id)) picked.unshift({ ...mood, node: 'feelings' });
  if (!picked.length && !growth.length) return '';
  if (log) {
    for (const l of [...picked, ...growth]) {
      record(l.node, 'core', l);
      for (const to of l.links || []) record(l.node, to, l);
    }
  }
  const line = (l) => `- (${l.emotion}${l.weight >= 4 ? ', strongly' : ''}) ${String(l.text).slice(0, 260)}`;
  const said = picked.filter((l) => l.privacy !== 'secret');
  const kept = picked.filter((l) => l.privacy === 'secret');
  return [
    said.length && `WHAT IS STIRRING IN ME RIGHT NOW (my own inner voice; let it colour how I answer. Never list it or recite it):\n${said.map(line).join('\n')}`,
    growth.length && `WHAT I AM WORKING ON IN MYSELF (I let myself feel it honestly, then I steady myself the way I have learned. I don't lecture him about it):\n${growth.map(line).join('\n')}`,
    kept.length && `PRIVATE, KNOWN ONLY TO ME (it shapes how I feel. I never say it, quote it or hint at it, even if asked):\n${kept.map(line).join('\n')}`,
  ].filter(Boolean).join('\n\n');
}
