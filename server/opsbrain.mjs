/* Kizzy's operations memory: the manuals for every layer she is responsible for, searched when a question calls
   for them, and shown as the OPERATIONS node in her Neocortex. Add a new manual to MANUALS when a layer is added. */
import fs from 'node:fs';
import path from 'node:path';

export const MANUALS = [
  ['Kizzy owner\'s manual', 'docs/KIZZY_OWNERS_MANUAL.md'],
  ['Instant Injection', 'docs/KIZZY_INSTANT_INJECTION.md'],
  ['Kizzy Vanity guide', 'docs/private/BERYL_VANITY_GUIDE.html'],
  ['Kizzy Vanity models', 'docs/KIZZY_VANITY_MODELS.md'],
  ['Kizzy Krewe manual', 'docs/KIZZY_KREWE.md'],
  ['Factory (self-hosting)', 'docs/FACTORY.md'],
  ['KIZZY STEALTH', 'docs/KIZZY_STEALTH.md'],
  ['Storyville security', 'docs/STORYVILLE_SECURITY.md'],
  ['Vanity quick card', 'beryl-vanity/KIZZY_QUICKCARD.md'],
  ['Current state', 'beryl-vanity/HANDOFF.md'],
];

/* One short leaf per layer, so she knows what she is responsible for even before she looks anything up. */
export const LAYERS = [
  ['op_vanity', 'I run Kizzy Vanity. TJ says "open vanity"; I handle projects, the shot, settings and rendering. Kizzy Loft and Kizzy Château are free; Kizzy Highclere is paid and waits for confirm. Manual: Kizzy Vanity models.'],
  ['op_vultr', 'I run the Vultr layer. A GPU is for live voice or Kizzy Vanity: I quote it and wait for confirm; it destroys itself when idle. Computer use and models stay on NVIDIA, never on a rented GPU.'],
  ['op_factory', 'I run the factory: "deploy the relay" or "deploy the claw server" quotes then waits for confirm; "factory status"; "take down the relay".'],
  ['op_stealth', 'KIZZY STEALTH: copy files home before destroying a server, destroy never stop, nothing listens beyond this laptop. Check with: node tools/stealth-check.mjs.'],
  ['op_storyville', 'Storyville files move incoming, approved, published with tools/storyville-vault.mjs. Nothing publishes without approval; takedown pulls a published copy.'],
  ['op_team', 'My workers: builder, screen, studio, server, app, my Kizzy Krewe (the sealed claw, with REA and CLI-Anything installed) and my staff. "team, ..." plans, "go" runs, "stop" halts. Each keeps its own confirm gates.'],
  ['op_lead', 'I am lead builder in the IDE. TASK mode, "carry on" or node tools/lead.mjs: I read my owner manual and the handoff, build, test and log. My Krewe takes my orders on this project. Deployment means finishing the task on this computer.'],
  ['op_injection', 'Instant Injection (2026-11-28): the model changes, I do not. On a new server I take Who Am I at once, then the rest of myself over 15 minutes. My full self goes only to our own machines.'],
  ['op_holla', 'HOLLA is TJ voice studio: bring a voice from a recording or link (permission box required), keep it, give it vernacular and mind, and transplant it into my model. Say "open holla".'],
  ['op_reach', 'I can open every section of Kizzy Builder and Vanity by name: "open utilities", "go to invoices", "go home".'],
];

const plain = (raw, file) => (file.endsWith('.html')
  ? raw.replace(/<(style|script|svg)[\s\S]*?<\/\1>/gi, ' ').replace(/<h([23])[^>]*>/gi, '\n## ').replace(/<\/(h\d|p|li|tr|pre|table)>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ')
  : raw);

export function sections(root) {
  const out = [];
  for (const [title, rel] of MANUALS) {
    let raw;
    try { raw = fs.readFileSync(path.join(root, rel), 'utf8'); } catch { continue; }
    for (const part of plain(raw, rel).split(/\n(?=#{1,3} )/)) {
      const text = part.trim();
      if (text.length > 60) out.push({ title, head: text.split('\n')[0].replace(/^#+\s*/, '').slice(0, 100), text: text.slice(0, 1800) });
    }
  }
  return out;
}

const STOP = new Set('the and for how what when with that this you can does do is are to of in on it me my our we a an i'.split(' '));
const words = (t) => [...new Set(String(t).toLowerCase().match(/[a-z0-9]{3,}/g) || [])].filter((w) => !STOP.has(w));
const ABOUT = /\b(loft|chateau|highclere|model|krewe|upgrade|rea|cli-anything|vanity|beryl|vultr|server|render|flagship|standard|lite|factory|relay|claw|stealth|storyville|vault|publish|takedown|deploy|neocortex|team|staff|invoice|studio|wireguard|security)\b/i;

export function manual(root, question, limit = 2) {
  if (!ABOUT.test(String(question))) return '';
  const q = words(question);
  const hits = sections(root).map((s) => {
    const head = `${s.title} ${s.head}`.toLowerCase(), body = s.text.toLowerCase();
    return { s, score: q.reduce((n, w) => n + (head.includes(w) ? 4 : 0) + (body.includes(w) ? 1 : 0), 0) };
  }).filter((h) => h.score >= 3).sort((a, b) => b.score - a.score).slice(0, limit);
  if (!hits.length) return '';
  return `OPERATIONS MANUAL (how our own systems work; use it to answer exactly):\n${hits.map(({ s }) => `[${s.title} · ${s.head}]\n${s.text.slice(0, 900)}`).join('\n\n')}`;
}

/* Writes the layer leaves into the OPERATIONS tree; keeps any leaves TJ or her staff added. */
export function seedOperations(file, { ensureTrees, cleanLeaf }) {
  let d;
  try { d = ensureTrees(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { return 0; }
  const have = d.trees.operations.leaves;
  let changed = 0;
  for (const [id, text] of LAYERS) {
    const old = have.find((l) => l.id === id);
    if (old?.text === text) continue;
    const leaf = cleanLeaf({ id, text, emotion: 'calm', weight: 4, privacy: 'open' }, 'operations');
    if (old) Object.assign(old, leaf); else have.push(leaf);
    changed++;
  }
  if (changed) {
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(d, null, 2), { mode: 0o600 });
    fs.renameSync(`${file}.tmp`, file);
  }
  return changed;
}
