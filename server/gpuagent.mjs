/* GPU STRATEGIST: the agent in charge of renting GPUs well and wasting nothing.
   Order of choice: free route, then Vultr Serverless Inference (per token, no server), then the cheapest GPU that
   fits, from live Vultr prices and stock. Money decisions are rules, not a model. It only reads and advises;
   renting and destroying stay with the confirm-gated commands.
   From Vultr's docs (read 2026-11-27): a stopped Cloud GPU is charged as if running; destroy to stop charges.
   https://docs.vultr.com/product-overviews/cloud-gpu  ·  /product-overviews/serverless-inference */
import fs from 'node:fs';
import path from 'node:path';
import * as byo from './providers.mjs';

const API = 'https://api.vultr.com/v2';
/* Owner's rule (2026-11-27): computer use and models stay on NVIDIA (Enterprise and startup programme, under
   Kizzy's management). GPU money goes on two things only: how Kizzy sounds and how Kizzy Vanity looks. */
export const JOBS = {
  loft: { vram: 0, label: 'Kizzy Loft', first: 'it renders free on your Hugging Face ZeroGPU allowance, with sound (about 40 GPU-minutes a day, roughly 26 five-second clips by my estimate); that is the option to keep. A rented 16 GB GPU is the fallback if the allowance runs out, and running Loft on a rented one is not built yet' },
  chat: { vram: 0, label: 'chat, planning and writing', first: 'NVIDIA handles it' },
  computer: { vram: 0, label: 'computer use', first: 'it stays on NVIDIA' },
  speech: { vram: 0, label: 'text to speech', first: 'her everyday voice runs on this laptop' },
  video: { vram: 16, label: 'Kizzy Vanity rendering' },
  voice: { vram: 16, label: 'live voice' },
};

export function jobOf(text) {
  const t = String(text || '').toLowerCase();
  if (/\b(loft|lite|floor)\b/.test(t)) return 'loft';
  if (/\b(highclere|blenheim)\b/.test(t)) return 'video';
  if (/\b(text.to.speech|tts|narration)\b/.test(t)) return 'speech';
  if (/\b(live voice|voice|talk|call|persona ?plex)\b/.test(t)) return 'voice';
  if (/\b(computer|screen)\b/.test(t)) return 'computer';
  if (/\b(video|clip|film|render|vanity|beryl|image|picture)\b/.test(t)) return 'video';
  if (/\b(chat|plan|write|code|model)\b/.test(t)) return 'chat';
  return null;
}

const CPU_FAMILIES = { vc2: 'Regular shared CPU', vhf: 'High Frequency', vhp: 'High Performance', voc: 'Optimized, dedicated CPU', vx1: 'VX1, dedicated CPU' };
/* What a CPU server is good for here, by memory. */
const FITS = [
  [1, 'a website relay or a WireGuard point'],
  [4, 'your own OpenClaw (about 1 GB in use), Kizzy’s server, a private Git host'],
  [8, 'the above together, speech-to-text and Kokoro voice, builds and video stitching'],
  [16, 'the above plus a small local model of about 3 to 8 billion parameters, answering slowly'],
];

/* Vultr plan ids carry their memory size: vcg-a16-6c-60g-16vram. */
export const vramOf = (p) => Number(p.gpu_vram_gb) || Number(/-(\d+)vram$/.exec(p.id)?.[1]) || 0;

export function gpuAgent({ dataDir, fetchImpl = fetch, keyOf = () => byo.keyOf('vultr') }) {
  const file = path.join(dataDir, 'gpu-policy.json');
  const policy = () => { try { return { monthly: null, maxHourly: 0.8, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { return { monthly: null, maxHourly: 0.8 }; } };
  function setPolicy(patch) {
    const next = policy();
    for (const k of ['monthly', 'maxHourly']) if (patch[k] !== undefined) { const n = Number(patch[k]); if (!(n >= 0)) throw new Error('give a number of dollars'); next[k] = n; }
    fs.writeFileSync(file, JSON.stringify(next, null, 2), { mode: 0o600 });
    return next;
  }
  const get = async (route) => {
    const key = keyOf();
    if (!key) throw new Error('no Vultr key saved');
    const r = await fetchImpl(API + route, { headers: { authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`Vultr answered ${r.status}`);
    return r.json();
  };
  const money = async () => {
    const a = (await get('/account')).account;
    const pending = Math.max(0, Number(a.pending_charges) || 0);
    return { pending, credit: Math.max(0, Math.round((-(Number(a.balance) || 0) - pending) * 100) / 100) };
  };

  async function plan(text, hours = 2) {
    const job = JOBS[text] ? text : jobOf(text);
    if (!job) return { ok: true, rent: false, say: 'A GPU is for live voice or Kizzy Vanity. Computer use and models stay on NVIDIA.' };
    const j = JOBS[job], span = Math.min(24, Math.max(1, Number(hours) || 2)), p = policy();
    if (!j.vram) return { ok: true, job, rent: false, say: `No GPU for ${j.label}: ${j.first}.` };
    const plans = ((await get('/plans?type=all&per_page=500')).plans || []).filter((x) => x.id.startsWith('vcg-') && vramOf(x) >= j.vram)
      .map((x) => ({ id: x.id, vram: vramOf(x), hourly: Number(x.hourly_cost) || Math.round((x.monthly_cost / 672) * 1000) / 1000, locations: x.locations || [] }))
      .filter((x) => x.locations.length && x.hourly > 0).sort((a, b) => a.vram - b.vram || a.hourly - b.hourly); // smallest first
    const pick = plans.find((x) => x.hourly <= p.maxHourly);
    const bigger = plans.find((x) => pick && x.vram > pick.vram);
    if (!pick) return { ok: true, job, rent: false, say: `${plans.length ? `The cheapest ${j.vram} GB GPU is $${plans[0].hourly.toFixed(2)} an hour, over your $${p.maxHourly} limit.` : `No ${j.vram} GB GPU is in stock.`}` };
    const cost = Math.round(pick.hourly * span * 100) / 100, m = await money();
    const left = p.monthly == null ? null : Math.round((p.monthly - m.pending) * 100) / 100;
    const blocked = cost > m.credit ? `credit is only $${m.credit.toFixed(2)}` : left != null && cost > left ? `only $${Math.max(0, left).toFixed(2)} is left in your $${p.monthly} budget` : '';
    return {
      ok: true, job, rent: !blocked, plan: pick.id, vram: pick.vram, hourly: pick.hourly, hours: span, cost, region: pick.locations[0], credit: m.credit,
      say: `For ${j.label}: ${pick.id}, ${pick.vram} GB, $${pick.hourly.toFixed(2)} an hour, $${cost.toFixed(2)} for ${span} hours. This is the smallest that can try the job.${bigger ? ` The next size up is ${bigger.vram} GB at $${bigger.hourly.toFixed(2)}${bigger.hourly > p.maxHourly ? ', over your cap' : ''}.` : ''}${blocked ? ` Hold: ${blocked}.` : ''}`,
    };
  }

  /* Waste: anything that is billing, and whether it should be. */
  async function audit() {
    const list = async (route, key) => { try { return (await get(route))[key] || []; } catch { return null; } };
    const [vms, metal, snaps, blocks, ips] = await Promise.all([list('/instances?per_page=500', 'instances'), list('/bare-metals?per_page=500', 'bare_metals'),
      list('/snapshots?per_page=500', 'snapshots'), list('/blocks?per_page=500', 'blocks'), list('/reserved-ips?per_page=500', 'reserved_ips')]);
    const m = await money(), p = policy(), findings = [], unknown = [];
    for (const [rows, name] of [[vms, 'servers'], [metal, 'bare metal'], [snaps, 'snapshots'], [blocks, 'volumes'], [ips, 'reserved IPs']]) if (rows === null) unknown.push(name);
    for (const i of [...(vms || []), ...(metal || [])]) {
      const age = Math.round((Date.now() - Date.parse(i.date_created || 0)) / 3600000);
      const stopped = i.power_status === 'stopped';
      findings.push({ kind: 'server', id: i.id, waste: stopped || (String(i.plan).startsWith('vcg-') && age > 8),
        text: `${i.label || i.id} (${i.plan}) ${stopped ? 'is STOPPED but still billing: destroy it' : `has been up ${age} h`}` });
    }
    if (snaps?.length) findings.push({ kind: 'snapshot', waste: true, text: `${snaps.length} snapshot(s) are billing` });
    for (const b of blocks || []) findings.push({ kind: 'volume', waste: !b.attached_to_instance, text: `volume ${b.label || b.id}${b.attached_to_instance ? '' : ' is attached to nothing'}` });
    for (const r of ips || []) findings.push({ kind: 'ip', waste: !r.instance_id, text: `reserved IP ${r.subnet || r.id}${r.instance_id ? '' : ' is unused'}` });
    if (p.monthly != null && m.pending > p.monthly) findings.push({ kind: 'budget', waste: true, text: `charges of $${m.pending.toFixed(2)} are over your $${p.monthly} budget` });
    const say = `${findings.length ? findings.map((f) => f.text).join('. ') + '.' : 'No servers, snapshots, volumes or reserved IPs are billing.'} Charges so far $${m.pending.toFixed(2)}, credit $${m.credit.toFixed(2)}.${unknown.length ? ` I could not check: ${unknown.join(', ')}.` : ''}`;
    return { ok: true, findings, waste: findings.filter((f) => f.waste).length, pending: m.pending, credit: m.credit, policy: p, unknown, say };
  }

  /* CPU research from Vultr's live catalogue: the cheapest plan at each size, and what it can carry. */
  async function cpu() {
    const all = ((await get('/plans?type=all&per_page=500')).plans || []).filter((x) => CPU_FAMILIES[x.id.split('-')[0]] && x.locations?.length && !(x.disk < 20)); // diskless plans need paid block storage
    const tiers = FITS.map(([gb, fits]) => {
      const best = all.filter((x) => x.ram / 1024 >= gb && x.ram / 1024 < gb * 2).sort((a, b) => a.monthly_cost - b.monthly_cost)[0];
      const dedicated = all.filter((x) => /^(voc|vx1)/.test(x.id) && x.ram / 1024 >= gb && x.ram / 1024 < gb * 2).sort((a, b) => a.monthly_cost - b.monthly_cost)[0];
      const row = (x) => x && { id: x.id, family: CPU_FAMILIES[x.id.split('-')[0]], vcpu: x.vcpu_count, gb: x.ram / 1024, disk: x.disk, monthly: x.monthly_cost, hourly: x.hourly_cost };
      return { gb, fits, cheapest: row(best), dedicated: row(dedicated) };
    }).filter((t) => t.cheapest);
    const not = 'A CPU server cannot run live voice, make video, or serve large models; those stay on a GPU or NVIDIA.';
    const say = `${tiers.map((t) => `${t.gb} GB from $${t.cheapest.monthly} a month: ${t.fits}`).join('. ')}. ${not} A server bills until destroyed, whether or not it is busy.`;
    return { ok: true, at: new Date().toISOString(), tiers, not, say };
  }

  return { plan, audit, cpu, policy, setPolicy };
}

export const NODE_LEAVES = [
  ['gpu_role', 'I am the GPU Strategist. GPU money goes on two things: live voice and Kizzy Vanity. Computer use and models stay on NVIDIA, under my management. Say "GPU plan for live voice", "GPU audit" or "CPU report".'],
  ['gpu_products', 'TJ has NVIDIA Enterprise and the NVIDIA startup programme; that model selection is enough. Vultr Cloud GPU: the A16 16 GB starts at $0.471 an hour and carries live voice.'],
  ['gpu_sizes', 'Always start on the smallest GPU that can try the job: live voice and Kizzy Vanity both start at 16 GB, and step up only if it does not fit and the price is within the cap. CPU servers carry relays, my claw, builds and everyday speech, never live voice or video.'],
  ['gpu_loft', 'Kizzy Loft stays, with the free Hugging Face GPU option: it renders on TJ’s ZeroGPU allowance with sound, about 40 GPU-minutes a day. Use that first; rent only if it runs out. Kizzy Château (Wan) also renders free there, silent. Kizzy Highclere is the paid job, capped at $3.50 an hour.'],
  ['gpu_waste', 'Waste rules: a stopped Vultr server is charged as if running, so destroy, never stop. Copy files home first. Hunt for snapshots, unattached volumes and unused reserved IPs. Idle GPUs are destroyed after 15 quiet minutes.'],
  ['gpu_money', 'Money rules: nothing is rented without TJ saying confirm. "Set GPU budget 50" sets a monthly ceiling I will not recommend past; the hourly cap is $0.80.'],
];

export function seedGpuNode(file, { ensureTrees, cleanLeaf }) {
  let d;
  try { d = ensureTrees(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { return 0; }
  const have = d.trees.deployment.leaves;
  let changed = 0;
  for (const [id, text] of NODE_LEAVES) {
    const old = have.find((l) => l.id === id);
    if (old?.text === text) continue;
    const leaf = cleanLeaf({ id, text, emotion: 'calm', weight: 4, privacy: 'open' }, 'deployment');
    if (old) Object.assign(old, leaf); else have.push(leaf);
    changed++;
  }
  if (changed) { fs.writeFileSync(`${file}.tmp`, JSON.stringify(d, null, 2), { mode: 0o600 }); fs.renameSync(`${file}.tmp`, file); }
  return changed;
}
