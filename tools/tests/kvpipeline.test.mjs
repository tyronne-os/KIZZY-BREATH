// Kizzy Vanity pipeline with fake models and a fake renderer: nothing is generated or billed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { kvPipeline, modelIn } from '../../server/kvpipeline.mjs';

const check = (n, ok) => { console.log(ok ? 'PASS' : 'FAIL', n); if (!ok) process.exitCode = 1; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kv-'));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=teal:size=160x90:duration=1', '-pix_fmt', 'yuv420p', path.join(dir, 'clip.mp4')]);
fs.writeFileSync(path.join(dir, 'media-index.json'), JSON.stringify({ 'old.mp4': { prompt: 'harbor at dusk, slow push in', engine: 'lite' } }));
let blocked = false, started = [];
const ask = async (m) => { const s = JSON.stringify(m); if (s.includes('safety gate')) return JSON.stringify({ blocked }); if (s.includes('route a video')) return '{"tier":"top","why":"x"}'; return '{"score":8,"why":"good skin"}'; };
const call = async (method, url, body) => { if (method === 'POST') { started.push(body.engine); return { job: 'j1' }; } return { status: 'done', segments: [{ name: 'clip.mp4' }] }; };
const kv = kvPipeline({ dataDir: dir, root: path.resolve(import.meta.dirname, '../..'), outputs: dir, call, ask, embed: async (t) => t.map((x) => [x.length % 7, 1, 2]), wait: async () => {} });
const events = [];
const r = await kv.run({ prompt: 'a ferry at the harbor' }, (e) => events.push(e));
check('all stages in order', [0, 1, 2, 3, 4, 5, 6].every((s) => events.some((e) => e.stage === s)));
check('no model named means the free floor', started[0] === 'lite' && r.tier === 'floor');
check('realness scored and saved to the session', r.score === 8 && kv.recent().length === 1);
check('retrieves related past work', events.find((e) => e.node === 'Text Encoder').retrieved.length > 0);
let paid = ''; try { await kv.run({ prompt: 'use flagship. a ferry at dawn' }, () => {}); } catch (e) { paid = e.message; }
check('a named paid model waits for confirm', /paid job/.test(paid) && started.length === 1);
await kv.run({ prompt: '[lite] a ferry at dawn' }, () => {});
check('the named model renders', started[1] === 'lite');
check('the naming words are removed, the rest is untouched', modelIn('model: wan\nShe turns. Audio: rain.').text === 'She turns. Audio: rain.' && modelIn('model: wan\nShe turns.').tier === 'mid');
check('ordinary words are not a model name', modelIn('She stands at the top of the stairs in standard light').tier === null);
blocked = true;
let why = ''; try { await kv.run({ prompt: 'x' }, () => {}); } catch (e) { why = e.message; }
check('the safety gate stops the run', /safety gate/.test(why) && started.length === 2);
