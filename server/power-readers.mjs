/* One read-only reader per GPU or paid source. Only GET requests, using the keys already saved. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as byo from './providers.mjs';
import * as kslots from './kaggle-slots.mjs';
import * as storyville from './storyville-key.mjs';

const VOICE_HOURLY = 0.40; // t4-small, estimate from the Beryl handoff; Hugging Face does not report spend here

async function getJson(url, token, extra = {}) {
  const r = await fetch(url, { headers: token ? { authorization: 'Bearer ' + token, ...extra } : extra, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

let plans = { at: 0, byId: {} };
async function hourlyOf() {
  if (Date.now() - plans.at > 6 * 3600000) {
    const d = await getJson('https://api.vultr.com/v2/plans?type=all&per_page=500');
    plans = { at: Date.now(), byId: Object.fromEntries((d.plans || []).map((p) => [p.id, Number(p.hourly_cost) || 0])) };
  }
  return plans.byId;
}

export function powerReaders({ kaggleStatus, legacyKaggle, kaggleUrl }) {
  return {
    kaggle: {
      label: 'Kaggle',
      async read() {
        const slot = kslots.slots(legacyKaggle())[0];
        if (!slot.key) return { state: 'unknown', detail: 'no token' };
        const [q, status] = await Promise.all([kslots.quota(slot.key), kaggleStatus()]);
        const word = /KernelWorkerStatus\.(\w+)/.exec(status)?.[1];
        if (!word) throw new Error('no status');
        let gpu = 'GPU T4 ×2 requested';
        const origin = storyville.originOf(kaggleUrl());
        if (word === 'RUNNING' && origin) {
          try {
            const h = await getJson(origin + '/health');
            if (h.gpus?.length) gpu = h.gpus.map((g) => g.name + ' ' + g.util + '%').join(' + ');
          } catch {}
        }
        return { state: word === 'RUNNING' ? 'active' : 'inactive', detail: word === 'RUNNING' ? gpu : 'notebook ' + word.toLowerCase().replace('_', ' '), gpu: word === 'RUNNING' ? gpu : '', hourly: 0, meter: q.used, unit: '# GPU hours used', left: q.remaining, total: q.total };
      },
    },
    vultr: {
      label: 'Vultr',
      async read() {
        const key = byo.keyOf('vultr');
        if (!key) return { state: 'unknown', detail: 'no key' };
        const api = 'https://api.vultr.com/v2';
        const [acct, vm, metal] = await Promise.all([getJson(api + '/account', key), getJson(api + '/instances?per_page=500', key), getJson(api + '/bare-metals?per_page=500', key)]);
        const servers = [...(vm.instances || []), ...(metal.bare_metals || [])];
        const rates = servers.length ? await hourlyOf() : {};
        const balance = Number(acct.account.balance);
        const pending = Number(acct.account.pending_charges);
        const credit = Math.round((-balance - pending) * 100) / 100;
        const gpu = servers.map((s) => s.plan).join(', ');
        return { state: servers.length ? 'active' : 'inactive', detail: servers.length ? gpu : 'no servers', gpu, hourly: servers.reduce((sum, s) => sum + (rates[s.plan] || 0), 0), credit, pending, meter: -credit, unit: '$# charged' };
      },
    },
    voice: {
      label: 'HF live voice',
      async read() {
        const token = fs.readFileSync(path.join(os.homedir(), '.cache/huggingface/token'), 'utf8').trim();
        const rt = await getJson('https://huggingface.co/api/spaces/AIBRUH/kizzy-live-voice/runtime', token);
        const on = /^RUNNING|BUILDING|APP_STARTING/.test(rt.stage);
        const hardware = rt.hardware?.current || rt.hardware?.requested || '';
        return { state: on ? 'active' : 'inactive', detail: on ? hardware : String(rt.stage).toLowerCase(), gpu: on ? hardware : '', hourly: on ? VOICE_HOURLY : 0 };
      },
    },
    runway: {
      label: 'Runway',
      async read() {
        const key = byo.keyOf('runway');
        if (!key) return { state: 'unknown', detail: 'no key' };
        const d = await getJson('https://api.dev.runwayml.com/v1/organization', key, { 'x-runway-version': '2024-11-06' });
        const credits = Number(d.creditBalance);
        if (!Number.isFinite(credits)) throw new Error('no balance');
        return { state: 'inactive', detail: 'prepaid credits', credit: credits, meter: -credits, unit: '# credits spent' };
      },
    },
  };
}
