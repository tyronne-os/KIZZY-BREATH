/* Kizzy directs Kizzy Vanity: by voice, from the terminal box in the studio, or tools/vanity in a shell.
   The studio and Kizzy share one state, so what she changes appears on screen.
   Plain commands are understood here. Anything looser ("make it warmer and a bit longer") goes to a hosted
   NVIDIA model, which gets only the current shot, project names and the sentence: no memory, chats or files.
   Money and loss are decided here, never by the model:
   - a paid Flagship render waits for "confirm" and is never started by the model's say-so alone
   - deleting a project waits for "confirm"; "clear" empties the shot and keeps every render */
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as byo from './providers.mjs';

const sh = promisify(execFile);
export const BLANK = { prompt: '', engine: 'lite', ratio: '16:9', seconds: 5, filmMode: 'chain', seed: -1, audio: true, upscale: true, negative: '', ref: '' };
const WH = { '16:9': [1024, 576], '9:16': [576, 1024], '1:1': [1024, 1024] };
const LENGTHS = [5, 10, 15, 30, 60, 120];
const BRAINS = ['minimaxai/minimax-m3.1-flash', 'nvidia/nemotron-3.5-super-vl-120b-a12b'];
const NUM = { one: 1, two: 2, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30, sixty: 60, a: 1, an: 1 };
const isVideo = (n) => /\.(mp4|webm)$/i.test(n);
const isImage = (n) => /\.(png|jpe?g|webp)$/i.test(n);
const fixLength = (n) => LENGTHS.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));

export function cleanShot(v = {}) {
  const s = { ...BLANK };
  if (typeof v.prompt === 'string') s.prompt = v.prompt.slice(0, 4000);
  if (['lite', 'standard', 'flagship'].includes(v.engine)) s.engine = v.engine;
  if (WH[v.ratio]) s.ratio = v.ratio;
  if (Number(v.seconds) > 0) s.seconds = fixLength(Number(v.seconds));
  if (['chain', 'cut'].includes(v.filmMode)) s.filmMode = v.filmMode;
  if (Number.isFinite(Number(v.seed))) s.seed = Math.max(-1, Math.floor(Number(v.seed)));
  if (typeof v.audio === 'boolean') s.audio = v.audio;
  if (typeof v.upscale === 'boolean') s.upscale = v.upscale;
  if (typeof v.negative === 'string') s.negative = v.negative.slice(0, 2000);
  if (typeof v.ref === 'string' && /^[\w.-]{0,160}$/.test(v.ref)) s.ref = v.ref;
  return s;
}

const SYSTEM = `You are Kizzy, directing TJ's video studio, Kizzy Vanity. Turn what TJ says into changes.
Reply with exactly ONE JSON object, nothing else:
{"for_studio": true|false,
 "set": {"prompt": "...", "engine": "lite|standard|flagship", "ratio": "16:9|9:16|1:1", "seconds": 5|10|15|30,
         "filmMode": "chain|cut", "audio": true|false, "upscale": true|false, "negative": "..."},
 "do": "none|render|new_project|open_project|clear|continue_last|picture",
 "name": "project name or picture description when needed",
 "say": "one or two short spoken sentences to TJ"}
Put only the settings that change in "set". When TJ describes a shot or asks for a change to it, write the full
new prompt: subject, action, camera move, light, mood, then "Audio:" with the sound, in plain sentences.
Keep the character's look word for word from the current prompt when only the action changes.
"do" is render only when TJ clearly asks to render or shoot now, and picture only when TJ asks for a still picture or photo.
Changing the shot is never a reason for picture. If TJ is not talking about the studio,
for_studio is false. Never claim a render finished.`;

export function vanity({ dataDir, outputs, call, think, now = Date.now }) {
  const file = path.join(dataDir, 'vanity.json');
  const refDir = path.join(dataDir, 'vanity-refs');
  let s = { rev: 1, projectId: 'default', log: [], jobs: {}, pending: null };
  try { s = { ...s, ...JSON.parse(fs.readFileSync(file, 'utf8')), pending: null }; } catch {}
  const save = (bump = true) => {
    if (bump) s.rev++;
    s.log = s.log.slice(-60);
    fs.writeFileSync(file + '.tmp', JSON.stringify(s, null, 2), { mode: 0o600 });
    fs.renameSync(file + '.tmp', file);
  };

  const projects = async () => (await call('GET', '/api/chats')).projects || [];
  const pdata = async (id) => ((await call('GET', '/api/studio')).projects || {})[id] || {};
  const putProject = (id, patch) => call('PUT', `/api/studio/project/${id}`, patch);
  const shotOf = async (id = s.projectId) => cleanShot((await pdata(id)).shot);
  const setShot = async (patch, id = s.projectId) => {
    const next = cleanShot({ ...(await shotOf(id)), ...patch });
    await putProject(id, { shot: next });
    save();
    return next;
  };
  const addAsset = async (id, name) => putProject(id, { assets: [name, ...((await pdata(id)).assets || []).filter((n) => n !== name)] });

  function saveRef(buf, ext) {
    fs.mkdirSync(refDir, { recursive: true, mode: 0o700 });
    const name = `ref_${now()}_${Math.floor(Math.random() * 1e4)}.${ext}`;
    fs.writeFileSync(path.join(refDir, name), buf, { mode: 0o600 });
    return name;
  }
  function saveRefData(dataUrl) {
    const m = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
    if (!m) throw new Error('the reference must be a PNG, JPEG or WebP picture');
    return saveRef(Buffer.from(m[2], 'base64'), m[1].startsWith('jp') ? 'jpg' : m[1]);
  }
  const refPath = (name) => (/^ref_[\w.-]+$/.test(name) && fs.existsSync(path.join(refDir, name)) ? path.join(refDir, name) : null);
  const refData = (name) => {
    const f = name && refPath(name);
    if (!f) return null;
    const ext = path.extname(f).slice(1);
    return `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${fs.readFileSync(f).toString('base64')}`;
  };

  /* Continuity: the last frame of the newest clip becomes the reference for the next one. */
  async function continueLast() {
    const clip = ((await pdata(s.projectId)).assets || []).find((n) => isVideo(n) && fs.existsSync(path.join(outputs, path.basename(n))));
    if (!clip) return 'There is no clip in this project to continue from.';
    fs.mkdirSync(refDir, { recursive: true, mode: 0o700 });
    const name = `ref_${now()}_last.png`;
    await sh('ffmpeg', ['-v', 'error', '-y', '-sseof', '-0.2', '-i', path.join(outputs, path.basename(clip)), '-frames:v', '1', '-update', '1', path.join(refDir, name)], { timeout: 60000 });
    await setShot({ ref: name });
    return 'The last frame is your new starting picture. Tell me what happens next.';
  }

  async function picture(what) {
    const [width, height] = WH[(await shotOf()).ratio];
    const id = s.projectId;
    const d = await call('POST', '/api/diffusion/generate', { project: id, prompt: what, width, height });
    await addAsset(id, d.image);
    const buf = fs.readFileSync(path.join(outputs, path.basename(d.image)));
    await setShot({ ref: saveRef(buf, path.extname(d.image).slice(1).toLowerCase() || 'png') }, id);
    return 'I made the picture and set it as your reference.';
  }

  async function watch(jobId) {
    const meta = s.jobs[jobId];
    let misses = 0;
    while (meta && s.jobs[jobId]) {
      await new Promise((ok) => setTimeout(ok, 6000).unref?.());
      let j;
      try { j = await call('GET', `/api/diffusion/long/${jobId}`); misses = 0; }
      catch { if (++misses < 5) continue; meta.status = 'lost'; break; }
      const names = (j.segments || []).map((x) => x.name);
      if (j.stitched && !names.includes(j.stitched.name)) names.push(j.stitched.name);
      for (const n of names) {
        if (meta.saved.includes(n)) continue;
        meta.saved.push(n); await addAsset(meta.project, n); save();
      }
      meta.done = (j.segments || []).length;
      if (j.status === 'done' || j.status === 'error') {
        meta.status = j.status;
        note('kizzy', j.status === 'done' ? 'Your clip is ready.' : `The render failed: ${j.error}`);
        break;
      }
    }
    if (meta) meta.finished = now();
    for (const [k, v] of Object.entries(s.jobs)) if (v.finished && now() - v.finished > 10 * 60000) delete s.jobs[k];
    save();
  }

  async function render({ script = false, paid = false } = {}) {
    const id = s.projectId, shot = await shotOf(id), data = await pdata(id);
    let shots = script ? String(data.script || '').split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean) : [];
    if (script && !shots.length) return 'There is no saved script in this project.';
    if (!script) {
      if (!shot.prompt.trim()) return 'Tell me the shot first.';
      shots = Array(Math.ceil(shot.seconds / 5)).fill(shot.prompt);
    }
    if (shot.engine === 'standard' && !refData(shot.ref)) return 'Standard animates a picture. Add a reference, say "make a picture of", or switch to Lite.';
    const max = shot.engine === 'flagship' ? 24 : 6;
    if (shots.length > max) return `${shot.engine === 'flagship' ? 'Flagship' : 'The free engines'} stop at ${max * 5} seconds per render. Render ${max * 5}, then say "continue from the last frame".`;
    if (shot.engine === 'flagship' && !paid) {
      s.pending = { kind: 'flagship', script, until: now() + 60000, project: id };
      return 'Kizzy Highclere runs on a rented GPU. Say confirm, or no.';
    }
    const [width, height] = WH[shot.ratio];
    const ref = refData(shot.ref);
    const d = await call('POST', '/api/diffusion/long', {
      prompt: shots[0], shots, seconds: shots.length * 5, project: id, engine: shot.engine, mode: shot.filmMode, seed: shot.seed,
      width, height, audio: shot.audio, upscale: shot.upscale, negative: shot.negative, refImages: ref ? [ref] : [],
    });
    s.jobs[d.job] = { project: id, label: shot.engine[0].toUpperCase() + shot.engine.slice(1), done: 0, total: d.segments, saved: [], status: 'rendering' };
    save(); watch(d.job);
    return `Rendering ${shots.length * 5} seconds ${d.where || ''}. I will tell you when it lands.`;
  }

  const findProject = async (name) => {
    const q = name.toLowerCase().replace(/^(the |my )/, '').replace(/ project$/, '').trim();
    const all = await projects();
    return all.find((p) => p.name.toLowerCase() === q) || all.find((p) => p.name.toLowerCase().includes(q)) || null;
  };
  async function newProject(name) {
    name = String(name || '').trim().replace(/^["']|["'.]$/g, '').slice(0, 80) || `Shoot ${new Date(now()).toLocaleDateString()}`;
    const d = await call('POST', '/api/projects', { name });
    s.projectId = d.project.id;
    await setShot({ ...BLANK });
    return `New project, ${d.project.name}. What are we shooting?`;
  }
  async function openProject(name) {
    const p = await findProject(name);
    if (!p) return `I do not see a project called ${name}.`;
    s.projectId = p.id; save();
    const data = await pdata(p.id);
    return `${p.name} is open${data.assets?.length ? `, with ${data.assets.length} renders` : ''}.`;
  }
  async function clear() {
    await putProject(s.projectId, { script: '' });
    await setShot({ ...BLANK });
    return 'Cleared the shot. Your renders are still here.';
  }
  async function status() {
    const p = (await projects()).find((x) => x.id === s.projectId);
    const shot = await shotOf();
    const running = Object.values(s.jobs).filter((j) => j.status === 'rendering');
    return `${p?.name || 'General'}: ${shot.engine}, ${shot.seconds} seconds, ${shot.ratio}${shot.ref ? ', with a reference' : ''}. `
      + (shot.prompt ? `The shot is: ${shot.prompt.slice(0, 160)}` : 'No shot written yet.')
      + (running.length ? ` Rendering ${running.map((j) => `${j.done} of ${j.total}`).join(', ')}.` : '');
  }

  /* Plain commands: no model needed. Returns null when it is not one of these. */
  async function plain(text) {
    const t = text.toLowerCase().replace(/[.!?]+$/g, '').trim();
    let m;
    if (s.pending && now() > s.pending.until) s.pending = null;
    if (/^(confirm|confirmed|yes|do it|go ahead)$/.test(t)) {
      const w = s.pending; s.pending = null;
      if (!w) return 'There is nothing waiting for a confirm.';
      s.projectId = w.project;
      if (w.kind === 'flagship') return render({ script: w.script, paid: true });
      await call('DELETE', `/api/projects/${w.project}`);
      s.projectId = 'default'; save();
      return 'Project deleted. Its renders stay on disk.';
    }
    if (s.pending && /^(no|nope|cancel|don'?t|stop|never ?mind)$/.test(t)) { s.pending = null; return 'Okay, I will not.'; }
    if ((m = text.match(/^(?:(?:start|make|create) (?:a )?)?new project(?: called| named|:)?\s*(.*)$/i))) return newProject(m[1]);
    if ((m = text.match(/^(?:open|switch to|go to|load)(?: the)?(?: project)? (.+?)[.!]?$/i))) return openProject(m[1]);
    if (/^(list|show)( me)?( my| the)? projects$/.test(t)) return `Your projects are ${(await projects()).map((p) => p.name).join(', ')}.`;
    if ((m = text.match(/^rename (?:this |the )?project (?:to |as )?(.+?)[.!]?$/i))) { await call('PATCH', `/api/projects/${s.projectId}`, { name: m[1] }); save(); return `Renamed to ${m[1]}.`; }
    if (/^delete (this |the )?project$/.test(t)) {
      if (s.projectId === 'default') return 'General stays. You can clear it instead.';
      s.pending = { kind: 'delete', until: now() + 60000, project: s.projectId };
      return 'Delete this project? Say confirm, or no.';
    }
    if (/^clear (the )?(terminal|log)$/.test(t)) { s.log = []; save(); return 'Terminal cleared.'; }
    if (/^(clear|clear (it|this|the project|the shot|everything)|start over|wipe (it|the shot))$/.test(t)) return clear();
    if ((m = text.match(/^(?:the )?(?:shot|prompt|scene)(?: is)?\s*[:,]\s*(.+)$/is))) { await setShot({ prompt: m[1].trim() }); return 'Got the shot.'; }
    if ((m = text.match(/^(?:add|also)(?: to the shot)?\s*[:,]\s*(.+)$/is))) { const cur = (await shotOf()).prompt; await setShot({ prompt: `${cur} ${m[1]}`.trim() }); return 'Added.'; }
    if (/^(render|render it|shoot it|action|roll it|render the shot)$/.test(t)) return render();
    if (/^(render|shoot) the (script|film)$/.test(t)) return render({ script: true });
    if (/^(continue|continue (it|from the last (frame|clip|shot))|use the last (frame|clip)|extend it)$/.test(t)) return continueLast();
    if (/^(remove|clear|drop|no) (the )?reference( picture)?$/.test(t)) { await setShot({ ref: '' }); return 'Reference removed.'; }
    if ((m = text.match(/^(?:make|create|generate|draw)(?: me)? (?:a )?(?:picture|image|photo|still) (?:of |showing )?(.+)$/i))) return picture(m[1]);
    if (/^(status|where are we|what do we have|read (me )?the shot|how('?s| is) (it|the render)( going)?)$/.test(t)) return status();

    const set = {}, said = [];
    const bare = t.replace(/^(make it|make this|set it to|set|switch to|use|go)\s+/, '');
    if (/^(vertical|portrait|9 ?[:x] ?16)$/.test(bare)) { set.ratio = '9:16'; said.push('vertical'); }
    if (/^(wide|widescreen|landscape|horizontal|16 ?[:x] ?9)$/.test(bare)) { set.ratio = '16:9'; said.push('widescreen'); }
    if (/^(square|1 ?[:x] ?1)$/.test(bare)) { set.ratio = '1:1'; said.push('square'); }
    if ((m = bare.match(/^(\d+|one|two|five|ten|fifteen|twenty|thirty|sixty|a|an)[ -]?(seconds?|secs?|s|minutes?|mins?)( long)?$/))) {
      const n = (NUM[m[1]] ?? Number(m[1])) * (m[2].startsWith('m') ? 60 : 1);
      set.seconds = fixLength(n); said.push(`${set.seconds} seconds`);
    }
    if ((m = bare.match(/^(?:kizzy )?(lite|light|standard|flagship|loft|ch[aâ]teau|highclere|blenheim)( mode| engine)?$/))) { set.engine = { light: 'lite', loft: 'lite', chateau: 'standard', 'château': 'standard', highclere: 'flagship', blenheim: 'flagship' }[m[1]] || m[1]; said.push({ lite: 'Kizzy Loft, free', standard: 'Kizzy Château, free', flagship: 'Kizzy Highclere' }[set.engine]); }
    if (/^(sound|audio) off$|^no (sound|audio)$/.test(t)) { set.audio = false; said.push('sound off'); }
    if (/^(sound|audio) on$|^with (sound|audio)$/.test(t)) { set.audio = true; said.push('sound on'); }
    if ((m = t.match(/^(?:1080p|upscale) (on|off)$/))) { set.upscale = m[1] === 'on'; said.push(`1080p ${m[1]}`); }
    if (/^(chain|chain (the )?shots|cut|parallel cuts?)$/.test(t)) { set.filmMode = t.startsWith('chain') ? 'chain' : 'cut'; said.push(set.filmMode); }
    if ((m = t.match(/^seed (\d+)$/))) { set.seed = Number(m[1]); said.push(`seed ${m[1]}`); }
    if (/^random seed$/.test(t)) { set.seed = -1; said.push('random seed'); }
    if (said.length) { await setShot(set); return `Set: ${said.join(', ')}.`; }
    return null;
  }

  async function talk(text) {
    const shot = await shotOf(), all = await projects();
    const messages = [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: `Current shot: ${JSON.stringify({ ...shot, ref: shot.ref ? 'a picture is set' : '' })}\nProjects: ${all.map((p) => p.name).join(', ')}\nTJ says: ${text}` },
    ];
    const raw = String(await think(messages)).split(/<\/think>/).pop();
    let m = null;
    try { m = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)); } catch {}
    if (!m) return { say: 'I did not catch that as a studio change. Say it another way.' };
    if (m.for_studio === false) return { handled: false };
    /* Projects are only made, opened or emptied when TJ's own words say so, not on the model's guess. */
    if (m.do === 'new_project' && !/\bproject\b|\bnew (shoot|film)\b/i.test(text)) m.do = 'none';
    if (m.do === 'open_project' && !/\b(project|open|switch|go back)\b/i.test(text)) m.do = 'none';
    if (m.do === 'clear' && !/\b(clear|wipe|reset|empty|start over|from scratch)\b/i.test(text)) m.do = 'none';
    const said = [String(m.say || '').slice(0, 400)];
    if (m.do === 'new_project') said.push(await newProject(m.name));
    if (m.do === 'open_project' && m.name) said.push(await openProject(m.name));
    if (m.do === 'clear') said.push(await clear());
    if (m.set && typeof m.set === 'object' && Object.keys(m.set).length) {
      const { ref, seed, ...safe } = m.set;
      await setShot(safe);
    }
    if (m.do === 'continue_last') said.push(await continueLast());
    /* A "picture" the sentence never asked for is dropped, so a change of wording never starts image work. */
    if (m.do === 'picture' && m.name && /\b(picture|photo|still|image|portrait)\b/i.test(text)) {
      said.push(await picture(String(m.name)).catch(() => 'The picture maker is not answering, so I left the reference as it was.'));
    }
    if (m.do === 'render') said.push(await render()); // a Flagship render still stops at "confirm"
    return { say: said.filter(Boolean).join(' ') || 'Done.' };
  }

  function note(who, text) { s.log.push({ at: now(), who, text: String(text).slice(0, 600) }); save(); }

  /* One sentence from TJ in, one line from Kizzy out. */
  async function hear(text) {
    text = String(text || '').trim().slice(0, 4000);
    if (!text) return { ok: true, handled: false };
    let say, handled = true;
    try {
      say = await plain(text);
      if (say === null) { const r = await talk(text); say = r.say; handled = r.handled !== false; }
    } catch (e) { say = `That did not work: ${String(e.message || e).slice(0, 200)}`; }
    if (handled) { note('tj', text); note('kizzy', say); }
    return { ok: true, handled, say: handled ? say : '', waiting: !!s.pending };
  }

  async function state() {
    return { ok: true, rev: s.rev, projectId: s.projectId, shot: await shotOf(), log: s.log.slice(-30), jobs: s.jobs, waiting: !!s.pending };
  }
  async function select(id) {
    if ((await projects()).some((p) => p.id === id)) { s.projectId = id; save(); }
    return state();
  }
  async function update(patch = {}) {
    if (typeof patch.refData === 'string') patch.ref = patch.refData ? saveRefData(patch.refData) : '';
    const { refData: _, ...rest } = patch;
    await setShot(rest);
    return state();
  }

  for (const [id, j] of Object.entries(s.jobs)) if (j.status === 'rendering') watch(id);
  return { hear, state, select, update, clear: async () => { await clear(); return state(); }, refPath };
}

export async function thinkHosted(messages) {
  let last;
  for (const model of BRAINS) {
    try { return await byo.complete('nvidia-enterprise', model, messages, { signal: AbortSignal.timeout(60000), maxTokens: 2000, temperature: 0.4 }); }
    catch (e) { last = e; }
  }
  throw last;
}
