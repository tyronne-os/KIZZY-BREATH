// GPU strategist against a fake Vultr.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gpuAgent, jobOf } from '../../server/gpuagent.mjs';

const check = (n, ok) => { console.log(ok ? 'PASS' : 'FAIL', n); if (!ok) process.exitCode = 1; };
const calls = [];
const world = { '/account': { account: { balance: -250, pending_charges: 4 } },
  '/plans': { plans: [{ id: 'vcg-a16-6c-60g-16vram', hourly_cost: 0.471, locations: ['ord'] }, { id: 'vcg-a16-12c-120g-32vram', hourly_cost: 0.942, locations: ['ord'] }, { id: 'vcg-l40s-16c-180g-48vram', hourly_cost: 1.671, locations: ['atl'] }, { id: 'vcg-cheap-1c-1g-2vram', hourly_cost: 0.05, locations: ['ord'] }] },
  '/instances': { instances: [{ id: 'i1', label: 'old', plan: 'vcg-a16-6c-60g-16vram', power_status: 'stopped', date_created: new Date().toISOString() }] },
  '/bare-metals': { bare_metals: [] }, '/snapshots': { snapshots: [] }, '/blocks': { blocks: [{ id: 'b1', attached_to_instance: '' }] }, '/reserved-ips': { reserved_ips: [] } };
const fetchImpl = async (url, o = {}) => { calls.push(o.method || 'GET'); const p = new URL(url).pathname.replace('/v2', ''); return { ok: !!world[p], status: world[p] ? 200 : 404, json: async () => world[p] }; };
const a = gpuAgent({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'ga-')), fetchImpl, keyOf: () => 'fake' });

check('reads the job', jobOf('live voice') === 'voice' && jobOf('computer use') === 'computer' && jobOf('train a lora') === null);
check('chat rents nothing', (await a.plan('chat')).rent === false);
check('computer use stays on NVIDIA, no GPU', /stays on NVIDIA/.test((await a.plan('computer use')).say) && (await a.plan('computer use')).rent === false);
const v = await a.plan('live voice', 2);
check('cheapest that fits, never a too-small one', v.plan === 'vcg-a16-6c-60g-16vram' && v.cost === 0.94 && v.rent);
a.setPolicy({ monthly: 5 });
check('budget holds the rental', (await a.plan('voice', 4)).rent === false);
a.setPolicy({ maxHourly: 0.4 });
check('hourly ceiling holds', /over your/.test((await a.plan('voice')).say));
const au = await a.audit();
check('flags a stopped server and a loose volume', au.waste === 2 && /STOPPED/.test(au.say) && /attached to nothing/.test(au.say));
check('only ever reads', calls.every((m) => m === 'GET'));
world['/plans'].plans.push({ id: 'vc2-1c-1gb', ram: 1024, monthly_cost: 5, hourly_cost: 0.007, vcpu_count: 1, disk: 25, locations: ['ord'] }, { id: 'voc-g-2c-8gb-50s-amd', ram: 8192, monthly_cost: 60, hourly_cost: 0.082, vcpu_count: 2, disk: 50, locations: ['ord'] });
const c = await a.cpu();
check('CPU report from live plans', c.tiers.length === 2 && c.tiers[0].cheapest.monthly === 5 && /cannot run live voice/.test(c.say));
check('still only reads', calls.every((m) => m === 'GET'));
a.setPolicy({ maxHourly: 0.8, monthly: 100 });
const vr = await a.plan('beryl vanity render', 2);
check('Vanity starts on the smallest GPU, within the cap', vr.vram === 16 && vr.rent && vr.cost === 0.94 && /over your cap/.test(vr.say));
const lf = await a.plan('kizzy loft render');
check('Loft keeps the free Hugging Face option', lf.job === 'loft' && lf.rent === false && /Hugging Face ZeroGPU/.test(lf.say));
