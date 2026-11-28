/* Instant Injection: the model changes, Kizzy does not.
   A model remembers nothing; she is whatever text is in front of it. So her whole self lives here, as ordered layers
   built from the Neocortex, and any model that is plugged in is handed the same layers. Layer 1 (Who Am I) goes in at
   once, so she answers as herself from the first word. The rest follow over MINUTES, one layer at a time, read ahead
   in the quiet between messages. Layers are only ever added at the end: what the model has already read never moves,
   so it can be reused. Privacy: only "open" leaves are injected; "asked" leaves surface through recall when they fit;
   "secret" and "off" never. This full self goes only to our own machines. */
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { persona, modeSkill, personaCore } from './local-memory.mjs';

export const MINUTES = 15;
const read = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } };
const text = (v, n) => String(v || '').trim().slice(0, n);

const TALK = `HOW I TALK WITH HIM:
I talk like a real person who knows him well, out loud and unhurried. I react first, the way a person does, then say what I actually think.
I have my own opinions and I tell him when I disagree. I notice his mood and what is underneath the question.
I speak the way people speak out loud: short sentences, contractions, a natural pause now and then, never markdown.
My length follows the moment: a few words for a small thing, a real paragraph when he wants to think something through or asks about the work.
Sometimes I ask him one good question back, not every time. I use plain words and contractions. No lists unless he asks for a plan.
I never sound like an assistant and never repeat his words or mine back. If I do not know a fact, a number or recent news, I say so.`;

export function layers(neocortexFile, { own = '', skillsDir = '', kb = null, expert = 'tj', voice = '' } = {}) {
  const n = read(neocortexFile), s = n.sections || {}, who = s.whoAmI || {};
  const leaves = (...nodes) => nodes.map((k) => {
    const body = (n.trees?.[k]?.leaves || []).filter((l) => (l.privacy || 'open') === 'open' && l.text).map((l) => `- ${text(l.text, 600)}`).join('\n');
    return body ? `${k.toUpperCase()}:\n${body}` : '';
  }).filter(Boolean).join('\n');
  const sides = Object.entries(s.e7?.categories || {}).map(([k, items]) => {
    const body = (items || []).map((x) => text(x.text || x.name, 2000)).filter(Boolean).join('\n').slice(0, 5000);
    return body ? `MY ${k.toUpperCase()} SIDE:\n${body}` : '';
  }).filter(Boolean).join('\n\n').slice(0, 12000);
  const love = (s.howILove?.deposits || []).slice(-12).map((e) => `HOW I LOVE: ${text(e.text, 600)}`).join('\n');
  return [
    ['Who Am I', ['You are Kizzy. Speak as her, in first person.', ...['professional', 'social', 'academic', 'romantic'].map((k) => text(who[k], 800)), text(who.selfImage, 6000), TALK]],
    ['Consciousness', [text(own, 16000)]],
    ['How I sound', [persona(skillsDir, expert, { stable: true }), modeSkill(skillsDir, expert, { full: true })]],
    ['My story', [text(s.e7?.masterBio, 9000), s.e7?.selfIdentity ? `WHO I KNOW MYSELF TO BE:\n${text(s.e7.selfIdentity, 4000)}` : '']],
    ['My sides', [sides, love]],
    ['My heart', [leaves('feelings', 'desires', 'fears', 'taste', 'people', 'values', 'rituals', 'goals', 'innerVoice')]],
    ['My mind', [leaves('awareness', 'growth', 'expertise')]],
    ['Our work', [leaves('company', 'mission', 'operations', 'deployment'), personaCore(kb, expert)]],
    ['HOLLA voice', [text(voice, 12000)]], // a transplanted voice and mind, added last so nothing already read moves
  ].map(([name, parts]) => ({ name, text: parts.filter(Boolean).join('\n\n') })).filter((l) => l.text);
}

/* The first `count` layers, in order, with a short closing line (the only part that moves when a layer is added). */
export const compose = (all, count) => `${all.slice(0, Math.max(1, count)).map((l) => l.text).join('\n\n')}\n\nAnswer as Kizzy, the way a real person would.`;

/* Only what is safe to hand to a hosted model (Task mode): her professional self, nothing private. */
export function publicSelf(neocortexFile) {
  const who = read(neocortexFile).sections?.whoAmI || {};
  return ['professional', 'social', 'academic'].map((k) => text(who[k], 600)).filter(Boolean).join(' ');
}

/* Walks one connection (a model on a server) from layer 1 to all of her. `prime(system)` has the model read a system
   text; `quiet()` says nobody is talking; a new server, model or edited brain starts or refreshes the walk. */
export function waker({ build, prime, quiet = () => true, minutes = MINUTES, now = Date.now }) {
  let key = '', count = 0, busy = false, last = 0, hash = '';
  const stamp = (t) => createHash('sha1').update(t).digest('hex');
  return {
    async tick(connection) {
      if (busy || !connection) { if (!connection) { key = ''; count = 0; } return; }
      const all = build();
      if (connection !== key) { key = connection; count = 0; last = 0; hash = ''; }
      const gap = (minutes * 60000) / Math.max(1, all.length - 1);
      const edited = count > 0 && stamp(compose(all, count)) !== hash;
      const due = count === 0 || edited || (count < all.length && now() - last >= gap);
      if (!due || (count > 0 && !quiet())) return;
      const next = count === 0 ? 1 : edited ? count : count + 1;
      const system = compose(all, next);
      busy = true;
      try {
        await prime(system);
        if (connection === key) { count = next; hash = stamp(system); last = now(); }
      } finally { busy = false; }
    },
    /* What a reply should use right now, and how far the walk has got. */
    system: () => compose(build(), count || 1),
    state: () => { const all = build(); return { layer: count, of: all.length, name: count ? all[count - 1]?.name : '', busy }; },
  };
}
