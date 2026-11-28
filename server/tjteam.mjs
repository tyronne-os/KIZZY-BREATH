/* TJ's Studio Krewe (2026-11-28 CST): specialists for building an adult content studio, run one after another on
   TJ's own server only. No hosted model and no laptop fallback: if her server is not up, nothing runs.
   TJ edits the team; the house rules below are added to every specialist and are not editable. */
import fs from 'node:fs';
import path from 'node:path';
import { allowed } from './hollavoice.mjs';

export const OWN = 'http://127.0.0.1:18434/v1';
export const RULES = 'House rules: every person and character is a clearly adult 18 or older. No real person’s face, name or voice without their consent. Nothing without consent between adults. Stay within the law and each platform’s terms.';
const role = (id, name, brief) => ({ id, name, brief, on: true });
/* The one job that must name children and sexual material together: keeping children out. */
const PROTECTS = /age[- ]?(verif|check|gate)|2257|record[- ]?keeping|keep(ing)? (minors|children|underage)[^.]{0,40}(out|off|away)/i;
const WRITES = /stor(y|ies)|scene|script|role-?play|image|picture|video|prompt|describe|character|voice/i;
export const ROLES = [
  role('producer', 'Executive Producer', 'You run the studio build. Break TJ’s goal into the few pieces that matter, put them in order, name who does each, and keep scope, budget and launch date honest.'),
  role('creative', 'Creative Director', 'You own the brand: concept, characters, series ideas, tone, look and what makes this studio unlike the others. Give concrete options and pick one.'),
  role('writer', 'Head Writer', 'You write adult fiction and scripts: series bibles, character voices, chapter outlines, slow-build tension, consent shown naturally, and hooks that bring listeners back.'),
  role('voice', 'Voice Director', 'You direct HOLLA: casting, voice descriptions for VoiceDesign, performance notes, pacing, breath and chapter-by-chapter audiobook production.'),
  role('visual', 'Visual Director', 'You direct Kizzy Vanity: shot lists and prompts, lighting, wardrobe, continuity, covers, thumbnails and trailers.'),
  role('builder', 'Studio Builder', 'You are the engineer and automation builder: site and member area, catalogue, delivery, age gate, payments hookup, file storage, backups and repeatable pipelines. Give exact steps and complete code when asked, simplest thing first.'),
  role('seo', 'Master of Search', 'You own being found: keyword map, page structure, titles, descriptions, internal links, adult-site filtering realities and a 90-day content calendar.'),
  role('marketing', 'Growth Marketer', 'You own audience and sales: positioning, free samples, email list, social channels that allow the content, launch plan, offers and simple measurement.'),
  role('money', 'Monetization Lead', 'You own revenue: pricing, bundles, subscriptions, platforms and payment processors that accept adult work, fees, chargebacks and cash flow.'),
  role('compliance', 'Compliance and Safety Lead', 'You protect the studio: age verification, consent and likeness releases, record keeping, content labelling, takedowns, privacy and what to confirm with a lawyer.'),
];

const stamp = (d = new Date()) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
  return { text: `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute} CST`, file: `${p.year}-${p.month}-${p.day}_${p.hour}${p.minute}${p.second}` };
};

export function parseSteps(raw, roles) {
  const text = String(raw).split(/<\/think>/).pop();
  let plan = null;
  try { plan = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch { return []; }
  const ids = new Set(roles.filter((r) => r.on && r.id !== 'producer').map((r) => r.id));
  return (Array.isArray(plan?.steps) ? plan.steps : [])
    .filter((s) => s && ids.has(s.role) && String(s.task || '').trim())
    .slice(0, 4).map((s) => ({ role: s.role, task: String(s.task).trim().slice(0, 1200) }));
}

export function tjTeam({ dataDir, target, touch = () => {}, fetchImpl = fetch }) {
  const dir = path.join(dataDir, 'tj-team'), file = path.join(dir, 'team.json'), outputs = path.join(dir, 'work');
  let busy = false;
  const people = path.join(dir, 'members'), pictures = path.join(dir, 'portraits');
  const safe = (id) => String(id || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40);
  const roles = () => { try { const r = JSON.parse(fs.readFileSync(file, 'utf8')).roles; if (r.length) return r; } catch {} return ROLES.map((r) => ({ ...r })); };

  function save(list) {
    if (!Array.isArray(list) || !list.length || list.length > 24) throw new Error('a team has 1 to 24 members');
    const seen = new Set();
    const clean = list.map((r) => {
      const name = String(r.name || '').trim().slice(0, 60), brief = String(r.brief || '').trim().slice(0, 4000);
      if (!name || !brief) throw new Error('every member needs a name and a job');
      const bio = String(r.bio || '').trim().slice(0, 2000);
      const no = r.id === 'compliance' && !bio.match(WRITES) ? '' : allowed({ text: `${name}\n${brief}\n${bio}` });
      if (no) throw new Error(no);
      let id = String(r.id || name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'member';
      while (seen.has(id)) id += '-2';
      seen.add(id);
      return { id, name, brief, bio, on: r.on !== false };
    });
    if (!clean.some((r) => r.id === 'producer')) clean.unshift({ ...ROLES[0] });
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ saved: stamp().text, roles: clean }, null, 2), { mode: 0o600 });
    return clean;
  }
  const reset = () => { fs.rmSync(file, { force: true }); return roles(); };
  const work = () => { try { return fs.readdirSync(outputs).filter((f) => f.endsWith('.md')).sort().reverse().slice(0, 60); } catch { return []; } };
  const read = (name) => fs.readFileSync(path.join(outputs, path.basename(String(name))), 'utf8');

  /* ── each member's own existence: a face, and a memory of what you said to her and what she made ── */
  const memory = (id) => { try { return JSON.parse(fs.readFileSync(path.join(people, `${safe(id)}.json`), 'utf8')); } catch { return []; } };
  function remember(id, ...entries) {
    fs.mkdirSync(people, { recursive: true });
    const at = stamp().text;
    fs.writeFileSync(path.join(people, `${safe(id)}.json`), JSON.stringify([...memory(id), ...entries.map((e) => ({ ...e, at }))].slice(-60), null, 2), { mode: 0o600 });
  }
  const forget = (id) => { fs.rmSync(path.join(people, `${safe(id)}.json`), { force: true }); };
  const KINDS = [['png', 'image/png', (b) => b.subarray(1, 4).toString() === 'PNG'], ['jpg', 'image/jpeg', (b) => b[0] === 0xff && b[1] === 0xd8], ['webp', 'image/webp', (b) => b.subarray(8, 12).toString() === 'WEBP']];
  function portrait(id) {
    for (const [ext, type] of KINDS) { const f = path.join(pictures, `${safe(id)}.${ext}`); if (safe(id) && fs.existsSync(f)) return { file: f, type, at: Math.round(fs.statSync(f).mtimeMs) }; }
    return null;
  }
  function setPortrait(id, data) {
    const buf = Buffer.from(String(data || '').replace(/^data:[^,]*,/, ''), 'base64');
    const kind = buf.length > 12 && buf.length < 6e6 && KINDS.find((k) => k[2](buf));
    if (!safe(id) || !kind) throw new Error('choose a PNG, JPEG or WebP picture under 6 MB');
    fs.mkdirSync(pictures, { recursive: true });
    for (const [ext] of KINDS) fs.rmSync(path.join(pictures, `${safe(id)}.${ext}`), { force: true });
    fs.writeFileSync(path.join(pictures, `${safe(id)}.${kind[0]}`), buf, { mode: 0o600 });
    return portrait(id);
  }

  async function ask(system, user, maxTokens, history = []) {
    const t = target();
    if (!t?.model || t.baseUrl !== OWN) throw new Error('Her server is off. Say Hi Bebe, wait for the green light, then send the team in.');
    const keep = setInterval(touch, 60000);
    touch();
    try {
      const r = await fetchImpl(`${OWN}/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(290000),
        body: JSON.stringify({ model: t.model, stream: false, reasoning_effort: 'none', max_tokens: maxTokens, temperature: 0.7, messages: [{ role: 'system', content: system }, ...history, { role: 'user', content: user }] }) });
      if (!r.ok) throw new Error(`her server answered ${r.status}`);
      const text = String((await r.json()).choices?.[0]?.message?.content || '').split(/<\/think>/).pop().trim();
      if (!text) throw new Error('her server sent nothing back');
      return text;
    } finally { clearInterval(keep); touch(); }
  }

  const who = (r) => {
    const made = memory(r.id).filter((e) => e.role === 'job').slice(-4).map((e) => `- ${e.at}: ${e.text.slice(0, 300)}`).join('\n');
    return `You are ${r.name} on TJ’s studio team, working under Kizzy. ${r.brief}${r.bio ? `\n\nWho you are:\n${r.bio}` : ''}${made ? `\n\nYour recent work:\n${made}` : ''}\n\n${RULES}`;
  };
  const persona = (r) => `${who(r)}\n\nDeliver finished, usable work, not advice about doing it. You cannot browse: mark prices, laws and platform rules as "to confirm".`;
  const blocked = (r, text) => (r.id === 'compliance' ? '' : allowed({ text }));

  async function run({ task, who = 'producer' }, send = () => {}) {
    const goal = String(task || '').trim().slice(0, 4000);
    if (!goal) throw new Error('say what the team should do');
    if (busy) throw new Error('the team is still on the last job');
    const team = roles(), lead = team.find((r) => r.id === who && r.on);
    if (!lead) throw new Error('pick a member who is switched on');
    const refused = allowed({ text: goal });
    if (refused && !(who === 'compliance' && PROTECTS.test(goal) && !WRITES.test(goal))) throw new Error(refused);
    busy = true;
    try {
      let steps = [{ role: lead.id, task: goal }];
      if (lead.id === 'producer') {
        const others = team.filter((r) => r.on && r.id !== 'producer');
        send({ type: 'working', name: lead.name, task: 'planning who does what' });
        const raw = await ask(`${persona(lead)}\n\nYour specialists:\n${others.map((r) => `- ${r.id}: ${r.name}. ${r.brief.slice(0, 300)}`).join('\n')}\n\nReply with ONE JSON object only: {"steps":[{"role":"<id>","task":"<complete instruction>"}]} with 1 to 4 steps.`, goal, 700);
        const planned = parseSteps(raw, team);
        if (planned.length) steps = planned;
      }
      const done = [];
      for (const s of steps) {
        const r = team.find((x) => x.id === s.role);
        send({ type: 'working', name: r.name, task: s.task });
        const before = done.map((d) => `From the ${d.name}:\n${d.text.slice(0, 2500)}`).join('\n\n').slice(-7000);
        let text = blocked(r, s.task) || await ask(persona(r), `TJ’s goal: ${goal}\n\nYour job: ${s.task}${before ? `\n\nWork already done by the team:\n${before}` : ''}`, 1400);
        text = blocked(r, text) || text;
        done.push({ role: r.id, name: r.name, task: s.task, text });
        remember(r.id, { role: 'job', text: `${s.task.slice(0, 200)} → ${text.slice(0, 600)}` });
        send({ type: 'result', name: r.name, task: s.task, text });
      }
      const at = stamp(), name = `${at.file}.md`;
      fs.mkdirSync(outputs, { recursive: true });
      fs.writeFileSync(path.join(outputs, name), `# ${goal.slice(0, 120)}\n\n${at.text}\n\n${done.map((d) => `## ${d.name}\n_${d.task}_\n\n${d.text}`).join('\n\n')}\n`, { mode: 0o600 });
      send({ type: 'saved', name });
      return { name, done };
    } finally { busy = false; }
  }

  /* One member, one to one. She answers in character and remembers it next time. */
  async function talk({ id, message }) {
    const r = roles().find((x) => x.id === id);
    if (!r) throw new Error('no such member');
    const said = String(message || '').trim().slice(0, 4000);
    if (!said) throw new Error('say something to her');
    const no = allowed({ text: said });
    if (no && !(r.id === 'compliance' && PROTECTS.test(said) && !WRITES.test(said))) throw new Error(no);
    if (busy) throw new Error('the team is busy, give it a moment');
    busy = true;
    try {
      const history = memory(r.id).filter((e) => e.role !== 'job').slice(-12).map((e) => ({ role: e.role, content: e.text }));
      let reply = await ask(`${who(r)}\n\nYou are talking with TJ one to one. Speak as yourself, in the first person, warm and expert, in plain words. Short unless asked for a full piece of work.`, said, 800, history);
      reply = blocked(r, reply) || reply;
      remember(r.id, { role: 'user', text: said }, { role: 'assistant', text: reply });
      return reply;
    } finally { busy = false; }
  }

  return { roles, save, reset, run, talk, memory, forget, portrait, setPortrait, work, read, state: () => ({ ready: !!target(), busy }) };
}
