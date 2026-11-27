/* Storyville on Vultr, preflight lamps 1-6 (docs/VULTR_STORYVILLE_PLAN.md).
   Read-only on purpose: every Vultr call here is a GET, so looking can never create or charge anything.
   Lamp states: good | todo (not set up yet) | bad | skip (could not be checked). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const API = 'https://api.vultr.com/v2';
const TAG = 'storyville';

export const GPUS = {
  'vcg-a16-6c-60g-16vram': { label: 'A16 · 16 GB · wiring test', hourly: 0.471 },
  'vcg-l40s-16c-180g-48vram': { label: 'L40S · 48 GB · render', hourly: 1.671 },
  'vcg-a40-24c-120g-48vram': { label: 'A40 · 48 GB · fallback', hourly: 1.712 },
  'vcg-a100-12c-120g-80vram': { label: 'A100 · 80 GB · flagship trial', hourly: 2.397 },
};

function localPublicKeys(dir = path.join(os.homedir(), '.ssh')) {
  try {
    return fs.readdirSync(dir).filter((f) => f.endsWith('.pub'))
      .map((f) => fs.readFileSync(path.join(dir, f), 'utf8').trim().split(/\s+/)[1]).filter(Boolean);
  } catch { return []; }
}

export async function preflight({ key, plan, hours = 1, fetchImpl = fetch, publicKeys = localPublicKeys() }) {
  const gpu = GPUS[plan] ? plan : Object.keys(GPUS)[0];
  const span = Math.min(12, Math.max(1, Number(hours) || 1));
  const lamps = [];
  const lamp = (id, label, state, detail) => lamps.push({ id, label, state, detail });
  const out = { gpu, hours: span, gpus: GPUS, lamps, ready: false, billing: null, credit: null, estimate: null };

  const get = async (route) => {
    const r = await fetchImpl(API + route, { method: 'GET', headers: { authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(20000) });
    if (r.status === 401 || r.status === 403) throw new Error('Vultr refused the key, or this computer’s IP is not allowed (Account, API, Access Control)');
    if (!r.ok) throw new Error('Vultr answered ' + r.status + ' for ' + route.split('?')[0]);
    return r.json();
  };
  const check = async (id, label, fn) => {
    try { const [state, detail] = await fn(); lamp(id, label, state, detail); }
    catch (e) { lamp(id, label, 'bad', String(e.message || e).replaceAll(key || '\u0000', '…').slice(0, 200)); }
  };

  let account = null;
  await check('key', 'Key', async () => {
    if (!key) return ['todo', 'No key saved. Open Providers, Vultr GPU.'];
    account = (await get('/account')).account;
    return ['good', 'Vultr accepted the key.'];
  });
  if (!account) {
    for (const [id, label] of [['credit', 'Credit'], ['stray', 'No stray server'], ['ssh', 'SSH key'], ['firewall', 'Firewall'], ['capacity', 'GPU capacity']]) {
      lamp(id, label, 'skip', 'Needs a working key first.');
    }
    return out;
  }

  let plans = null;
  let planError = '';
  try { plans = (await get('/plans?type=all&per_page=500')).plans || []; } catch (e) { planError = String(e.message || e); }
  const found = plans?.find((p) => p.id === gpu);
  const hourly = Number(found?.hourly_cost) || GPUS[gpu].hourly;
  out.estimate = Math.round(hourly * span * 100) / 100;

  await check('credit', 'Credit', async () => {
    const credit = Math.round((-Number(account.balance) - Number(account.pending_charges)) * 100) / 100;
    if (!Number.isFinite(credit)) return ['bad', 'Vultr did not report a balance.'];
    out.credit = credit;
    const need = '$' + out.estimate.toFixed(2) + ' for ' + span + ' h at $' + hourly.toFixed(3) + '/h';
    return credit >= out.estimate ? ['good', '$' + credit.toFixed(2) + ' credit covers ' + need] : ['bad', '$' + credit.toFixed(2) + ' credit does not cover ' + need];
  });

  await check('stray', 'No stray server', async () => {
    const [vm, metal] = await Promise.all([get('/instances?per_page=500'), get('/bare-metals?per_page=500')]);
    const all = [...(vm.instances || []), ...(metal.bare_metals || [])];
    out.billing = all.map((s) => ({ label: s.label || s.id, plan: s.plan || '', region: s.region || '', created: s.date_created || '' }));
    const mine = all.filter((s) => (s.tags || []).includes(TAG) || String(s.plan).startsWith('vcg-'));
    if (mine.length) return ['bad', mine.length + ' GPU or Storyville server(s) already exist and are billing.'];
    return ['good', all.length ? all.length + ' other server(s) exist; none is Storyville or Cloud GPU.' : 'No servers on the account.'];
  });

  await check('ssh', 'SSH key', async () => {
    if (!publicKeys.length) return ['todo', 'This computer has no SSH public key yet.'];
    const keys = (await get('/ssh-keys?per_page=500')).ssh_keys || [];
    const hit = keys.find((k) => publicKeys.includes(String(k.ssh_key).trim().split(/\s+/)[1]));
    return hit ? ['good', 'Registered as “' + hit.name + '”.'] : ['todo', 'This computer’s public key is not registered on Vultr yet.'];
  });

  await check('firewall', 'Firewall', async () => {
    const groups = (await get('/firewalls?per_page=500')).firewall_groups || [];
    const group = groups.find((g) => g.description === TAG);
    if (!group) return ['todo', 'No “storyville” firewall group yet.'];
    const rules = (await get('/firewalls/' + encodeURIComponent(group.id) + '/rules?per_page=500')).firewall_rules || [];
    const r = await fetchImpl('https://api.ipify.org', { signal: AbortSignal.timeout(10000) });
    const ip = r.ok ? (await r.text()).trim() : '';
    if (!ip) return ['bad', 'Could not learn this computer’s public IP to compare.'];
    const exact = (x) => x.ip_type === 'v4' && x.protocol === 'tcp' && String(x.port) === '22' && x.subnet === ip && Number(x.subnet_size) === 32;
    if (rules.length && rules.every(exact)) return ['good', 'Only port 22 from this computer.'];
    return ['bad', 'The group must allow only port 22 from this computer’s current IP.'];
  });

  await check('capacity', 'GPU capacity', async () => {
    if (!plans) return ['bad', planError || 'Could not read the plan list.'];
    if (!found) return ['bad', 'This GPU plan is not offered to the account.'];
    const where = found.locations || [];
    return where.length ? ['good', 'Offered in: ' + where.join(', ')] : ['bad', 'No region has this GPU right now.'];
  });

  out.ready = lamps.every((l) => l.state === 'good');
  return out;
}
