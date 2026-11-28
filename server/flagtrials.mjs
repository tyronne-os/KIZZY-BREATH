/* Flagship trials: what each run cost, how long it took, and how TJ rated the look, per GPU.
   Prices are read live from Hugging Face Jobs; nothing about performance is assumed.
   Files: data/flagship-trials.jsonl (private). */
import fs from 'node:fs';
import path from 'node:path';

export function flagTrials({ dataDir, fetchImpl = fetch }) {
  const file = path.join(dataDir, 'flagship-trials.jsonl');
  const rows = () => { try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
  const write = (all) => fs.writeFileSync(file, all.map((r) => JSON.stringify(r)).join('\n') + (all.length ? '\n' : ''), { mode: 0o600 });

  async function prices() {
    const r = await fetchImpl('https://huggingface.co/api/jobs/hardware', { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`price list answered ${r.status}`);
    return Object.fromEntries((await r.json()).map((h) => {
      const unit = h.unitCostUSD ?? (h.unitCostMicroUSD || 0) / 1e6;
      return [h.name, Math.round(unit * (h.unitLabel === 'hour' ? 1 : 60) * 100) / 100];
    }));
  }
  const add = (row) => fs.appendFileSync(file, JSON.stringify({ at: Date.now(), ...row }) + '\n', { mode: 0o600 });
  function rate(score) {
    const n = Number(score);
    if (!(n >= 1 && n <= 10)) throw new Error('rate it from 1 to 10');
    const all = rows(), last = [...all].reverse().find((r) => r.ok);
    if (!last) throw new Error('there is no finished Flagship trial to rate');
    last.rating = n;
    write(all);
    return last;
  }
  function report() {
    const by = {};
    for (const r of rows()) {
      const g = (by[r.flavor] ||= { flavor: r.flavor, hourly: r.hourly, runs: 0, ok: 0, cost: 0, minutes: 0, ratings: [], lastError: '' });
      g.runs++; g.hourly = r.hourly;
      if (r.ok) { g.ok++; g.cost += r.cost; g.minutes += r.minutes; } else g.lastError = r.error || '';
      if (r.rating) g.ratings.push(r.rating);
    }
    const cards = Object.values(by).map((g) => ({
      flavor: g.flavor, hourly: g.hourly, runs: g.runs, ok: g.ok, lastError: g.lastError,
      costPerClip: g.ok ? Math.round((g.cost / g.ok) * 100) / 100 : null, minutesPerClip: g.ok ? Math.round((g.minutes / g.ok) * 10) / 10 : null,
      look: g.ratings.length ? Math.round((g.ratings.reduce((a, b) => a + b, 0) / g.ratings.length) * 10) / 10 : null,
    }));
    const best = cards.filter((c) => c.ok && c.look >= 7).sort((a, b) => a.costPerClip - b.costPerClip)[0] || null;
    const say = !cards.length ? 'No Flagship trial has run yet.'
      : `${cards.map((c) => `${c.flavor}: ${c.ok} of ${c.runs} finished${c.ok ? `, $${c.costPerClip} and ${c.minutesPerClip} minutes a clip` : `, last problem: ${c.lastError.slice(0, 80)}`}${c.look ? `, look ${c.look} of 10` : ''}`).join('. ')}.${best ? ` Cheapest that looks right: ${best.flavor}.` : ''}`;
    return { ok: true, cards, best, say };
  }
  return { prices, add, rate, report };
}
