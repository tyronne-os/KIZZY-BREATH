/* Kizzy's specialist staff. Each has a duty, reads the operations manuals, and learns from approved lessons.
   Learning is reviewed: a lesson is proposed, TJ says "approve lessons", and only then does it change behaviour.
   Approved work is also collected as training examples (data/training/staff.jsonl) for later fine-tuning.
   Staff get the task, manual sections and their own approved lessons: never private memory, chats or files. */
import fs from 'node:fs';
import path from 'node:path';
import * as byo from './providers.mjs';
import { manual } from './opsbrain.mjs';

const BRAINS = ['minimaxai/minimax-m3.1-flash', 'nvidia/nemotron-3.5-super-vl-120b-a12b'];
async function hosted(messages) {
  let last;
  for (const model of BRAINS) {
    try { return await byo.complete('nvidia-enterprise', model, messages, { signal: AbortSignal.timeout(90000), maxTokens: 2500, temperature: 0.3 }); }
    catch (e) { last = e; }
  }
  throw last;
}

export function staff({ dataDir, root, complete = hosted, now = Date.now }) {
  const file = path.join(dataDir, 'staff.json');
  const train = path.join(dataDir, 'training', 'staff.jsonl');
  const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } };
  const save = (s) => { fs.writeFileSync(`${file}.tmp`, JSON.stringify(s, null, 2), { mode: 0o600 }); fs.renameSync(`${file}.tmp`, file); };
  const idOf = (n) => String(n).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
  const get = (s, name) => { const m = s[idOf(name)]; if (!m) throw new Error(`I have no staff called ${name}`); return m; };

  function create(name, duty) {
    const id = idOf(name);
    if (!id || !String(duty || '').trim()) throw new Error('say the name and what they manage');
    const s = read();
    if (s[id]) throw new Error(`${s[id].name} is already on staff`);
    s[id] = { name: String(name).trim().slice(0, 30), duty: String(duty).trim().slice(0, 300), lessons: [], last: null, made: now() };
    save(s);
    return s[id];
  }
  const list = () => Object.values(read()).map((m) => ({ name: m.name, duty: m.duty, approved: m.lessons.filter((l) => l.ok).length, pending: m.lessons.filter((l) => !l.ok).length }));

  function teach(name, text, ok = true) {
    const s = read(), m = get(s, name);
    const t = String(text || '').trim().slice(0, 400);
    if (!t) throw new Error('say the lesson');
    if (!m.lessons.some((l) => l.text === t)) m.lessons.push({ text: t, ok, at: now() });
    m.lessons = m.lessons.slice(-60);
    save(s);
  }

  async function ask(name, task) {
    const s = read(), m = get(s, name);
    const book = manual(root, `${m.duty} ${task}`, 3);
    const lessons = m.lessons.filter((l) => l.ok).map((l) => `- ${l.text}`).join('\n');
    const raw = String(await complete([
      { role: 'system', content: `You are ${m.name}, a specialist on Kizzy's staff. Your duty: ${m.duty}.\n${book}\n${lessons ? `Lessons TJ approved:\n${lessons}\n` : ''}Answer briefly and exactly. You advise; you cannot run anything, spend money or delete. If the manual does not cover it, say so.\nEnd with one line starting "LESSON:" only if this task taught something reusable.` },
      { role: 'user', content: String(task).slice(0, 4000) },
    ])).split(/<\/think>/).pop().trim();
    const lesson = /\nLESSON:\s*(.+)\s*$/.exec(raw)?.[1];
    const answer = raw.replace(/\nLESSON:.*$/s, '').trim();
    m.last = { task: String(task).slice(0, 1000), answer: answer.slice(0, 4000), at: now() };
    if (lesson) m.lessons.push({ text: lesson.slice(0, 400), ok: false, at: now() });
    save(s);
    return { name: m.name, answer, proposed: lesson || '' };
  }

  const pending = () => Object.values(read()).flatMap((m) => m.lessons.filter((l) => !l.ok).map((l) => ({ name: m.name, text: l.text })));
  function approve() {
    const s = read();
    let n = 0;
    fs.mkdirSync(path.dirname(train), { recursive: true, mode: 0o700 });
    for (const m of Object.values(s)) {
      const fresh = m.lessons.filter((l) => !l.ok);
      for (const l of fresh) { l.ok = true; n++; }
      if (fresh.length && m.last) {
        fs.appendFileSync(train, JSON.stringify({ messages: [{ role: 'system', content: `${m.name}: ${m.duty}` }, { role: 'user', content: m.last.task }, { role: 'assistant', content: m.last.answer }] }) + '\n', { mode: 0o600 });
      }
    }
    save(s);
    return n;
  }
  const reject = () => { const s = read(); for (const m of Object.values(s)) m.lessons = m.lessons.filter((l) => l.ok); save(s); };

  return { create, list, teach, ask, pending, approve, reject };
}
