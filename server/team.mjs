/* Kizzy's team: a small "manager" model splits TJ's build design into steps and names our own worker for each.
   It only PLANS. Kizzy shows the plan, waits for "go", and runs each step through the worker that already
   exists, so every worker keeps its own confirm gates (writing over files, risky clicks, paid renders, servers).
   The manager gets only the design TJ spoke: no memory, chats, files or screen.
   A small Hugging Face model is used when a Hugging Face key is saved in Providers; otherwise a hosted NVIDIA one. */
import * as byo from './providers.mjs';

export const WORKERS = {
  builder: 'writes and tests code or files in a sandboxed project folder (no internet)',
  screen: "operates TJ's computer screen: open apps, click, type",
  studio: 'directs Kizzy Vanity video and pictures: projects, shot description, settings, render',
  server: 'quotes a Vultr GPU server for live voice only (never rents without TJ)',
  app: 'opens any section of Kizzy Builder: chat, projects, brain, staff, live, browser, files, builder, voice studio, diffusion, utilities, vultr, vanity, script studio, image edit, gallery, invoices, kizzy studio, settings, neocortex, github, job hunt, report, home',
  claw: 'Kizzy Krewe, the private sealed builder crew: thinking, writing, research notes and planning; it cannot see the laptop, its files or screen',
};
const MANAGERS = [
  ['huggingface', 'HuggingFaceTB/SmolLM3-3B'],
  ['nvidia-enterprise', 'minimaxai/minimax-m3.1-flash'],
  ['nvidia-enterprise', 'nvidia/nemotron-3.5-super-vl-120b-a12b'],
];
const SYSTEM = `You are the manager of TJ's own worker team. Split the request into the fewest steps (1 to 5).
Workers:
${Object.entries(WORKERS).map(([k, v]) => `- ${k}: ${v}`).join('\n')}
Reply with exactly ONE JSON object, nothing else:
{"say": "one short spoken sentence", "steps": [{"worker": "builder|screen|studio|server|app|claw", "task": "a complete instruction for that worker"}]}
Each task must stand alone. Use only these workers. Never add steps TJ did not ask for.`;

export function parsePlan(raw) {
  const text = String(raw).split(/<\/think>/).pop();
  let plan = null;
  try { plan = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch { return null; }
  const steps = (Array.isArray(plan?.steps) ? plan.steps : [])
    .filter((s) => s && Object.hasOwn(WORKERS, s.worker) && String(s.task || '').trim())
    .slice(0, 5).map((s) => ({ worker: s.worker, task: String(s.task).trim().slice(0, 1200) }));
  return steps.length ? { say: String(plan.say || '').slice(0, 300), steps } : null;
}

export async function planTeam(design, { complete = byo.complete } = {}) {
  const messages = [{ role: 'system', content: SYSTEM }, { role: 'user', content: String(design || '').slice(0, 4000) }];
  let last = new Error('say what to build');
  for (const [id, model] of MANAGERS) {
    try {
      const plan = parsePlan(await complete(id, model, messages, { signal: AbortSignal.timeout(60000), maxTokens: 3000, temperature: 0.1 }));
      if (plan) return { ok: true, manager: model, ...plan };
      last = new Error('the manager did not return a usable plan');
    } catch (e) { last = e; }
  }
  throw last;
}
