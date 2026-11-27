/* Live power log and usage meter. Reads (never changes) each GPU source, records when it turns active or
   inactive, and adds up what was used today. A source that cannot be read is "unknown": it is never
   reported as inactive, and its running session is not closed on a guess. */
import fs from 'node:fs';
import path from 'node:path';

const KEEP = 2000;
const dayOf = (t) => new Date(t).toLocaleDateString('en-CA');
const round = (n) => Math.round(n * 100) / 100;
const mins = (ms) => (ms < 3600000 ? Math.round(ms / 60000) + ' min' : round(ms / 3600000) + ' h');

/* Folds one reading into the saved state and returns the new log lines. Pure, so it can be tested. */
export function advance(state, sample) {
  const events = [];
  const at = sample.at;
  const log = (source, kind, text) => events.push({ at, source, kind, text });
  if (state.day !== dayOf(at)) { state.day = dayOf(at); state.today = {}; state.base = {}; }
  state.sources ||= {}; state.today ||= {}; state.base ||= {};
  for (const [name, now] of Object.entries(sample.sources)) {
    const was = (state.sources[name] ||= { state: null, since: at, seen: at, blind: false });
    const today = (state.today[name] ||= { activeMs: 0, used: 0, estimate: 0 });
    if (now.state === 'unknown') {
      if (!was.blind) log(name, 'unknown', now.label + ': could not be read');
      was.blind = true;
      continue;
    }
    if (was.blind) log(name, 'info', now.label + ': readable again');
    /* time between two readings counts only when both saw it active, and not across a long gap (laptop asleep) */
    const gap = at - was.seen;
    if (was.state === 'active' && now.state === 'active' && !was.blind && gap < 15 * 60000) {
      today.activeMs += gap;
      today.estimate = round(today.estimate + (gap / 3600000) * (now.hourly || 0));
    }
    was.blind = false;
    if (was.state !== now.state) {
      if (now.state === 'active') log(name, 'on', now.label + ' ACTIVE · ' + now.detail + (now.hourly ? ' · $' + now.hourly.toFixed(3) + '/h' : ' · free'));
      else if (was.state === 'active') log(name, 'off', now.label + ' INACTIVE after ' + mins(at - was.since));
      else log(name, 'off', now.label + ' inactive · ' + now.detail);
      was.state = now.state; was.since = at;
    }
    was.seen = at;
    /* meters: hours or money the provider itself reports; a drop (or a quota reset) starts a new baseline */
    if (Number.isFinite(now.meter)) {
      const last = state.base[name];
      if (Number.isFinite(last) && now.meter > last) {
        today.used = round(today.used + (now.meter - last));
        log(name, 'use', now.label + ': ' + now.unit.replace('#', round(now.meter - last)));
      }
      state.base[name] = now.meter;
    }
  }
  return events;
}

export function powerLog({ dataDir, readers, everyMs = 120000 }) {
  const LOG = path.join(dataDir, 'power-log.jsonl');
  const STATE = path.join(dataDir, 'power-state.json');
  let state = {};
  try { state = JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch {}
  let latest = null;
  let running = null;

  async function read() {
    const sources = {};
    await Promise.all(Object.entries(readers).map(async ([name, r]) => {
      try { sources[name] = { label: r.label, ...(await r.read()) }; }
      catch { sources[name] = { label: r.label, state: 'unknown', detail: 'could not be read' }; }
    }));
    latest = { at: Date.now(), sources };
    const events = advance(state, latest);
    fs.writeFileSync(STATE, JSON.stringify(state), { mode: 0o600 });
    if (events.length) fs.appendFileSync(LOG, events.map((e) => JSON.stringify(e)).join('\n') + '\n', { mode: 0o600 });
  }
  const sample = () => (running ||= read().catch((e) => console.log('[power-log] ' + e.message)).finally(() => { running = null; }));

  function events(limit = 80) {
    let lines = [];
    try { lines = fs.readFileSync(LOG, 'utf8').trim().split('\n'); } catch {}
    if (lines.length > KEEP * 2) fs.writeFileSync(LOG, lines.slice(-KEEP).join('\n') + '\n', { mode: 0o600 });
    return lines.slice(-limit).reverse().flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
  }

  return {
    start() { setTimeout(sample, 5000).unref(); setInterval(sample, everyMs).unref(); },
    async view() {
      if (!latest || Date.now() - latest.at > 30000) await sample();
      return { at: latest?.at || null, everyMs, sources: latest?.sources || {}, today: state.today || {}, events: events() };
    },
  };
}
