/* Kizzy Rhythm: which mode Kizzy is in, by the clock and by what TJ tells her.
   Task Mode at work and on late nights; TJ Mode once he is home.
   "I'll be home at 8:30" sets the arrival time; the lead time before it is the prep window:
   Storyville warms up and the Lulu White render queue starts on free engines (never a paid one).
   State: data/rhythm.json, written atomically. Times are this machine's local time (US Central). */
import fs from 'node:fs';
import path from 'node:path';

const DEFAULTS = {
  work: { days: [1, 2, 3, 4, 5], start: '09:00', end: '17:30' },
  homeDefault: '19:00',        // usual arrival when no time was given
  prepLeadMin: 45,             // prep starts this long before arrival
  warmStoryville: true,        // start the Kaggle backend in the prep window (free weekly GPU hours)
  offlineWan: false,           // keep rendering the queue on Wan even while TJ is away
  holdUntil: '2026-12-15',     // the Lulu White queue waits until this date
  homeEta: null,               // ms; arrival TJ gave today
  override: null,              // { mode, until, why }
  prepFor: null,               // arrival time the prep already ran for
  queue: [],                   // { id, kind: 'image'|'clip', prompt, status, url, error, at }
  log: [],                     // { at, text }
};

const HHMM = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); };
const minutesOf = (d) => d.getHours() * 60 + d.getMinutes();
const clock = (ms) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty-five': 45, fortyfive: 45, fifty: 50, an: 1, a: 1, half: 0.5 };
const num = (w) => (w == null ? NaN : /^\d+(\.\d+)?$/.test(w) ? Number(w) : WORDS[w.toLowerCase()] ?? NaN);

/* "8:30", "8.30", "8 30 pm", "eight thirty", "half past 8", "in 45 minutes", "in an hour", "in half an hour". */
export function parseArrival(text, now = Date.now()) {
  const t = String(text).toLowerCase().replace(/[,!?]/g, ' ').replace(/\s+/g, ' ');
  let m = t.match(/\bin (?:about |around )?(half an hour|an hour and a half|(\S+) (?:and a half )?(minutes?|mins?|hours?|hrs?))/);
  if (m) {
    if (m[1] === 'half an hour') return now + 30 * 60000;
    if (m[1] === 'an hour and a half') return now + 90 * 60000;
    const n = num(m[2]) + (/and a half/.test(m[1]) ? 0.5 : 0);
    if (!Number.isFinite(n)) return null;
    return now + n * (/^h/.test(m[3]) ? 60 : 1) * 60000;
  }
  m = t.match(/\bhalf past (\S+)/);
  let h, min = 0, ap = null;
  if (m) { h = num(m[1]); min = 30; }
  else {
    m = t.match(/\b(?:at|by|around|about|before)? ?(\d{1,2})(?:[:.](\d{2})| (\d{2})(?!\s*(?:min|hour)))? ?(a\.?m\.?|p\.?m\.?|tonight|this evening)?/)
      || t.match(/\b(?:at|by|around|about) (one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?: (fifteen|thirty|forty-five|forty|fifty|twenty))? ?(a\.?m\.?|p\.?m\.?|tonight)?/);
    if (!m) return null;
    h = num(m[1]);
    if (m.length === 5) { min = Number(m[2] || m[3] || 0); ap = m[4] || null; } else { min = num(m[2]) || 0; ap = m[3] || null; }
    if (!/\b(home|back|there|leave|leaving|off|get in|make it|arrive|be)\b/.test(t)) return null;
  }
  if (!Number.isFinite(h) || h > 23 || min > 59) return null;
  const pm = ap && /p|tonight|evening/.test(ap), am = ap && /a/.test(ap) && !pm;
  const cands = [];
  for (const day of [0, 1]) {
    const hours = h > 12 ? [h] : am ? [h % 12] : pm ? [(h % 12) + 12] : [h % 12 + 12, h % 12];
    for (const hh of hours) {
      const d = new Date(now); d.setDate(d.getDate() + day); d.setHours(hh, min, 0, 0);
      if (d.getTime() > now - 5 * 60000) cands.push(d.getTime());
    }
  }
  return cands.length ? Math.min(...cands) : null;
}

export function rhythm({ dataDir, startStoryville, render }) {
  const file = path.join(dataDir, 'rhythm.json');
  let s = { ...DEFAULTS, ...(() => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } })() };
  let running = false;
  const save = () => {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(s, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, file);
  };
  const note = (text) => { s.log.push({ at: Date.now(), text }); s.log = s.log.slice(-60); save(); };

  /* Arrival time in effect today: what TJ said, else the usual time on a work day. */
  function arrival(now = Date.now()) {
    if (s.homeEta && now - s.homeEta < 10 * 3600000) return s.homeEta;
    const d = new Date(now);
    if (!s.work.days.includes(d.getDay())) return null;
    d.setHours(0, 0, 0, 0);
    return d.getTime() + HHMM(s.homeDefault) * 60000;
  }

  /* The clock alone: Task Mode from work start until he gets home; TJ Mode otherwise. */
  function scheduled(now = Date.now()) {
    const d = new Date(now), min = minutesOf(d);
    const arr = arrival(now);
    const workday = s.work.days.includes(d.getDay());
    const start = HHMM(s.work.start);
    if (arr && now >= arr) return { mode: 'tj', why: `home since ${clock(arr)}` };
    if (workday && min >= start) {
      if (min < HHMM(s.work.end)) return { mode: 'task', why: 'work hours' };
      return { mode: 'task', why: arr ? `still working, home at ${clock(arr)}` : 'late work' };
    }
    if (s.homeEta && now < s.homeEta) return { mode: 'task', why: `still out, home at ${clock(s.homeEta)}` };
    return { mode: 'tj', why: workday ? 'before work' : 'day off' };
  }

  function nextChange(now = Date.now()) {
    const cur = scheduled(now).mode;
    for (let t = now + 60000; t < now + 36 * 3600000; t += 60000) {
      if (scheduled(t).mode !== cur) return t;
    }
    return null;
  }

  function status(now = Date.now()) {
    if (s.override && now >= s.override.until) { s.override = null; save(); }
    const sch = scheduled(now);
    const mode = s.override?.mode || sch.mode;
    const arr = arrival(now);
    const prepAt = arr ? arr - s.prepLeadMin * 60000 : null;
    return {
      ok: true, mode, why: s.override ? s.override.why : sch.why, scheduledMode: sch.mode,
      override: s.override, homeEta: s.homeEta, arrival: arr, prepAt,
      prepping: !!(arr && now >= prepAt && now < arr), prepDone: s.prepFor === arr,
      next: s.override ? s.override.until : nextChange(now),
      settings: { work: s.work, homeDefault: s.homeDefault, prepLeadMin: s.prepLeadMin, warmStoryville: s.warmStoryville, offlineWan: s.offlineWan },
      queue: s.queue.slice(-30), log: s.log.slice(-12), rendering: running, now,
    };
  }

  function setMode(mode, why = 'you asked') {
    const now = Date.now();
    if (!['task', 'tj'].includes(mode)) throw new Error('mode is task or tj');
    if (scheduled(now).mode === mode) s.override = null;
    else s.override = { mode, until: Math.min(nextChange(now) || now + 4 * 3600000, now + 12 * 3600000), why };
    note(`${mode === 'tj' ? 'TJ' : 'Task'} Mode (${why})`);
    return status();
  }

  function setHome(ms) {
    s.homeEta = ms; s.prepFor = null;
    if (s.override?.mode === 'tj' && Date.now() < ms) s.override = null; // he is not home yet
    note(`Home at ${clock(ms)}`);
    tick();
    return status();
  }

  function configure(patch = {}) {
    const ok = (v) => /^\d{1,2}:\d{2}$/.test(v);
    if (patch.work) {
      const w = patch.work;
      if (w.start && ok(w.start)) s.work.start = w.start;
      if (w.end && ok(w.end)) s.work.end = w.end;
      if (Array.isArray(w.days)) s.work.days = w.days.map(Number).filter((n) => n >= 0 && n <= 6);
    }
    if (patch.homeDefault && ok(patch.homeDefault)) s.homeDefault = patch.homeDefault;
    if (Number.isFinite(Number(patch.prepLeadMin))) s.prepLeadMin = Math.min(Math.max(Number(patch.prepLeadMin), 5), 180);
    if (typeof patch.warmStoryville === 'boolean') s.warmStoryville = patch.warmStoryville;
    if (typeof patch.offlineWan === 'boolean') s.offlineWan = patch.offlineWan;
    save();
    return status();
  }

  function enqueue(kind, prompt) {
    prompt = String(prompt || '').trim().slice(0, 1500);
    if (!prompt) throw new Error('say what to render');
    const item = { id: `r_${Date.now().toString(36)}`, kind: kind === 'clip' ? 'clip' : 'image', prompt, status: 'queued', at: Date.now() };
    s.queue.push(item); s.queue = s.queue.slice(-80); save();
    tick();
    return item;
  }

  function unqueue(id) { s.queue = s.queue.filter((q) => q.id !== id || q.status === 'running'); save(); return status(); }

  const held = () => !!s.holdUntil && Date.now() < Date.parse(`${s.holdUntil}T00:00:00`);
  async function drain() {
    if (running || held()) return;
    running = true;
    try {
      for (let q; (q = s.queue.find((x) => x.status === 'queued'));) {
        q.status = 'running'; save();
        try { Object.assign(q, await render(q), { status: 'done' }); note(`Rendered: ${q.prompt.slice(0, 60)}`); }
        catch (e) { q.status = 'failed'; q.error = String(e.message || e).slice(0, 300); note(`Render failed: ${q.error.slice(0, 80)}`); }
        save();
      }
    } finally { running = false; }
  }

  async function prep(arr) {
    s.prepFor = arr; note(`Getting ready for ${clock(arr)}`);
    if (s.warmStoryville) {
      try { const r = await startStoryville(); note(r?.ok === false ? `Storyville did not start: ${r.error || r.detail || 'no reason given'}` : 'Storyville warming up'); }
      catch (e) { note(`Storyville did not start: ${e.message}`); }
    }
    drain();
  }

  /* Every 30 s: run the prep once per arrival, and keep the queue moving when it is allowed to. */
  function tick() {
    const now = Date.now(), st = status(now);
    if (st.arrival && now >= st.prepAt && st.arrival + 3 * 3600000 > now && s.prepFor !== st.arrival) prep(st.arrival);
    else if (s.queue.some((q) => q.status === 'queued') && (st.mode === 'tj' || st.prepping || s.offlineWan)) drain();
  }
  for (const q of s.queue) if (q.status === 'running') q.status = 'queued'; // interrupted by a restart
  setInterval(tick, 30000).unref();
  setTimeout(tick, 5000).unref();

  /* Spoken commands about the schedule. Anything else returns handled: false and goes to the chat. */
  function hear(text) {
    const t = String(text || '').toLowerCase().trim();
    if (!t) return { handled: false };
    if (/\b(switch|go|put|change)\b.*\b(tj|t\.j\.|home|personal) mode\b|^tj mode\b/.test(t)) {
      const st = setMode('tj'); return { handled: true, status: st, say: "Mm. TJ Mode. I'm all yours." };
    }
    if (/\b(switch|go|put|change|back)\b.*\b(task|work) mode\b|^task mode\b|\bback to work\b/.test(t)) {
      const st = setMode('task'); return { handled: true, status: st, say: 'Task Mode. What are we building?' };
    }
    if (/\b(follow|back to) (the )?schedule\b|\bcancel (the )?override\b/.test(t)) {
      s.override = null; save(); const st = status();
      return { handled: true, status: st, say: `Back on schedule. ${st.mode === 'tj' ? 'TJ' : 'Task'} Mode.` };
    }
    if (/\b(home|back|make it|get in|get there|arrive|be there)\b/.test(t) && !/\bhome ?page|homework\b/.test(t)) {
      const ms = parseArrival(t);
      if (ms) {
        const st = setHome(ms);
        const lead = Math.round((ms - Date.now()) / 60000);
        const ready = lead <= s.prepLeadMin ? "I'm getting everything ready now." : `I'll start getting ready at ${clock(st.prepAt)}.`;
        return { handled: true, status: st, say: `Got it, baby. Home at ${clock(ms)}. ${ready}` };
      }
      if (/\b(when|what time)\b/.test(t) && s.homeEta) return { handled: true, say: `You told me ${clock(s.homeEta)}.` };
    }
    if (/\b(working late|staying late|late night|still working)\b/.test(t) && !parseArrival(t)) {
      const st = setMode('task', 'working late');
      return { handled: true, status: st, say: "Okay. I'll keep us in Task Mode. Tell me when you're on your way." };
    }
    let m = t.match(/\b(?:queue|add|render|make|save)(?: up)?(?: a| an| the)? (clip|video|image|picture|photo|still)s?(?: for (?:lulu|the lulu white project|tonight))?(?: of| with| showing|:)? (.+)/);
    if (m && /\b(queue|render|lulu|tonight|for later)\b/.test(t)) {
      const item = enqueue(/clip|video/.test(m[1]) ? 'clip' : 'image', m[2]);
      return { handled: true, status: status(), say: held() ? `Saved. Lulu White is on hold until ${s.holdUntil}, so it waits.` : `Queued for tonight: ${item.kind === 'clip' ? 'a clip' : 'an image'}. ${s.queue.filter((q) => q.status === 'queued').length} waiting.` };
    }
    if (/\bwhat('?s| is) (the|my|our) (schedule|plan)\b|\bwhat mode\b/.test(t)) {
      const st = status();
      const home = st.arrival ? ` Home at ${clock(st.arrival)}.` : '';
      const q = st.queue.filter((x) => x.status === 'queued').length;
      return { handled: true, status: st, say: `${st.mode === 'tj' ? 'TJ' : 'Task'} Mode, ${st.why}.${home}${q ? ` ${q} renders queued.` : ''}` };
    }
    return { handled: false };
  }

  return { status, setMode, setHome, configure, enqueue, unqueue, hear, drain };
}
