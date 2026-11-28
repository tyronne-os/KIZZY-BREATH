/* Usage ledger for the Invoices overlay.
   Records what really happened (a render, a GPU job's minutes, a server's minutes, a hosted model call).
   It never assumes a price: a dollar estimate exists only for a service TJ gave a confirmed rate,
   and a free trial counts as $0. Everything else is shown as usage with "no confirmed rate".
   Files (private, git-ignored): data/usage.jsonl, data/usage-rates.json. */
import fs from 'node:fs';
import path from 'node:path';

export const SESSION = Date.now(); // a session = this run of Kizzy
const UNITS = ['shot', 'image', 'minute', 'hour', 'call', 'million tokens'];

export function usage({ dataDir }) {
  const file = path.join(dataDir, 'usage.jsonl');
  const ratesFile = path.join(dataDir, 'usage-rates.json');

  function record(e) {
    try {
      const row = {
        at: Date.now(), session: SESSION,
        service: String(e.service || 'unknown').slice(0, 60), provider: String(e.provider || '').slice(0, 60),
        what: String(e.what || '').slice(0, 200), project: String(e.project || '').slice(0, 80),
        units: Object.fromEntries(Object.entries(e.units || {}).filter(([, v]) => Number.isFinite(v)).map(([k, v]) => [k, Math.round(v * 1000) / 1000])),
        ref: e.ref ? String(e.ref).slice(0, 120) : undefined,
      };
      fs.appendFileSync(file, JSON.stringify(row) + '\n', { mode: 0o600 });
    } catch (err) { console.warn(`[usage] ${err.message}`); }
  }

  const rates = () => { try { return JSON.parse(fs.readFileSync(ratesFile, 'utf8')); } catch { return {}; } };
  function setRate(service, r) {
    const all = rates();
    if (!r || r.status === 'unset') delete all[service];
    else if (r.status === 'trial') all[service] = { status: 'trial', note: String(r.note || '').slice(0, 200), at: Date.now() };
    else {
      const price = Number(r.price);
      if (!(price >= 0) || !UNITS.includes(r.unit)) throw new Error('a confirmed rate needs a price and a unit');
      all[service] = { status: 'confirmed', price, unit: r.unit, note: String(r.note || '').slice(0, 200), at: Date.now() };
    }
    fs.writeFileSync(ratesFile, JSON.stringify(all, null, 2), { mode: 0o600 });
    return all;
  }

  function rows() {
    try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); }
    catch { return []; }
  }

  /* How many of the rate's unit a row used. Minutes and hours convert; other units must match. */
  function amount(row, unit) {
    const u = row.units || {};
    if (unit === 'shot') return u.shots;
    if (unit === 'image') return u.images;
    if (unit === 'call') return u.calls;
    if (unit === 'minute') return u.minutes;
    if (unit === 'hour') return u.minutes != null ? u.minutes / 60 : undefined;
    if (unit === 'million tokens') return u.tokens != null ? u.tokens / 1e6 : undefined;
    return undefined;
  }

  function report({ project = '', period = 'session' } = {}) {
    const now = Date.now();
    const since = { session: SESSION, today: new Date(new Date().setHours(0, 0, 0, 0)).getTime(), week: now - 7 * 864e5, all: 0 }[period] ?? SESSION;
    const r = rates();
    const list = rows().filter((x) => (period === 'session' ? x.session === SESSION : x.at >= since) && (!project || x.project === project));
    const groups = new Map();
    for (const x of list) {
      const g = groups.get(x.service) || { service: x.service, provider: x.provider, count: 0, units: {}, cost: 0, priced: 0, unpriced: 0 };
      g.count++;
      for (const [k, v] of Object.entries(x.units || {})) g.units[k] = Math.round(((g.units[k] || 0) + v) * 1000) / 1000;
      const rate = r[x.service];
      if (rate?.status === 'trial') g.priced++;
      else if (rate?.status === 'confirmed') {
        const n = amount(x, rate.unit);
        if (n != null) { g.cost += n * rate.price; g.priced++; } else g.unpriced++;
      } else g.unpriced++;
      groups.set(x.service, g);
    }
    const services = [...groups.values()].map((g) => ({ ...g, rate: r[g.service] || null, cost: Math.round(g.cost * 100) / 100 }));
    return {
      ok: true, period, project, since, session: SESSION, rates: r, units: UNITS,
      services, total: Math.round(services.reduce((a, g) => a + g.cost, 0) * 100) / 100,
      unpriced: services.reduce((a, g) => a + g.unpriced, 0),
      items: list.slice(-200).reverse(),
    };
  }

  return { record, report, setRate, rates };
}
