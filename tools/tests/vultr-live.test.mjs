// Fake Vultr: no network, no money. Exercises create, limits and destroy.
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { vultrLive, cloudInit } from '../../server/vultr-live.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const base = fs.mkdtempSync(path.join((await import('node:os')).tmpdir(), 'vl-'));
const calls = [];
let instances = [];
const res = (status, body) => ({ ok: status < 300, status, text: async () => (body ? JSON.stringify(body) : '') });
const fetchImpl = async (url, o = {}) => {
  const u = new URL(url), m = o.method || 'GET', p = u.pathname.replace('/v2', '');
  calls.push(`${m} ${p}`);
  if (p === '/instances' && m === 'GET') return res(200, { instances });
  if (p === '/instances' && m === 'POST') { const b = JSON.parse(o.body); instances = [{ id: 'i1', plan: b.plan, tags: b.tags, main_ip: '203.0.113.5', status: 'active', date_created: new Date().toISOString(), sent: b }]; return res(202, { instance: instances[0] }); }
  if (p.startsWith('/instances/')) { const id = p.split('/')[2]; if (m === 'DELETE') { instances = instances.filter((i) => i.id !== id); return res(204); } const i = instances.find((x) => x.id === id); return i ? res(200, { instance: i }) : res(404, { error: 'gone' }); }
  if (p === '/account') return res(200, { account: { balance: -250, pending_charges: 0 } });
  if (p.includes('/availability')) return res(200, { available_plans: ['vcg-a16-6c-60g-16vram', 'vcg-a16-12c-120g-32vram', 'vcg-l40s-16c-180g-48vram'] });
  if (p === '/ssh-keys') return m === 'GET' ? res(200, { ssh_keys: [] }) : res(201, { ssh_key: { id: 'k1' } });
  if (p === '/firewalls') return m === 'GET' ? res(200, { firewall_groups: [] }) : res(201, { firewall_group: { id: 'f1' } });
  if (p.includes('/rules')) return m === 'GET' ? res(200, { firewall_rules: [] }) : res(201, {});
  return res(500, { error: 'unexpected ' + p });
};
const sshDir = path.join(base, 'ssh');
const tokenFile = path.join(base, 'tok');
let phase = 'installing packages', remoteFiles = '', copyFails = false;
const exec = async (cmd, args) => { if (cmd === 'ssh-keygen') { fs.mkdirSync(sshDir, { recursive: true }); fs.writeFileSync(args.at(-1) + '.pub', 'ssh-ed25519 AAAAfake kizzy'); return {}; } if (cmd === 'rsync') { if (copyFails) throw new Error('link dropped'); const to = args.at(-1); fs.mkdirSync(to, { recursive: true }); fs.writeFileSync(path.join(to, 'clip.mp4'), 'x'); return {}; } return { stdout: String(args.at(-1)).startsWith('find ') ? remoteFiles : phase }; };
const spawnImpl = () => { const c = new EventEmitter(); c.stdin = { end: () => setImmediate(() => c.emit('exit', 0)) }; c.kill = () => {}; return c; };
const make = () => vultrLive({ vaultDir: path.join(base, 'vault'), dataDir: base, root, fetchImpl, keyOf: () => 'fake', exec, spawnImpl, sshDir, tokenFile, tickMs: 600000, myIp: async () => '198.51.100.7' });
const check = (name, ok) => { console.log(ok ? 'PASS' : 'FAIL', name); if (!ok) process.exitCode = 1; };
const refused = async (fn) => { try { await fn(); return ''; } catch (e) { return e.message; } };

let v = make();
check('refuses without confirm', /confirm/.test(await refused(() => v.start({}))));
check('refuses without model token', /token/.test(await refused(() => v.start({ confirm: true }))));
check('nothing created yet', !calls.includes('POST /instances'));
fs.writeFileSync(tokenFile, 'hf_fake');
await v.start({ confirm: true, hours: 99 });
const sent = instances[0].sent;
check('creates one A16 tagged storyville', sent.plan === 'vcg-a16-6c-60g-16vram' && sent.tags[0] === 'storyville');
check('session capped at 4 hours', v.status().destroyAt - Date.now() <= 4 * 3600000 + 1000);
const ud = Buffer.from(sent.user_data, 'base64').toString();
check('no token or Vultr key in user data', !ud.includes('hf_fake') && !ud.includes('fake kizzy'));
check('second start refused', /already/.test(await refused(() => v.start({ confirm: true }))));
await v.tick(); check('shows setup phase', v.status().phase === 'installing packages' && !v.status().ready);
phase = 'ready'; await v.tick(); check('ready with tunnel target', v.status().ready && v.target().url === 'http://127.0.0.1:18001' && v.target().key.length === 64);
const st = JSON.parse(fs.readFileSync(path.join(base, 'vultr-live.json')));
st.lastActive = Date.now() - 20 * 60000; fs.writeFileSync(path.join(base, 'vultr-live.json'), JSON.stringify(st));
v.close(); v = make(); phase = 'ready'; await v.tick();
check('idle server destroyed', instances.length === 0 && !v.status().up);
await v.start({ confirm: true }); phase = 'failed: no NVIDIA driver on this image'; await v.tick();
check('failed setup destroys server', instances.length === 0 && /NVIDIA/.test(v.status().error));
instances = [{ id: 'old', plan: 'vcg-a16-6c-60g-16vram', date_created: new Date(Date.now() - 6 * 3600000).toISOString() }];
v.close(); fs.rmSync(path.join(base, 'vultr-live.json')); v = make(); await v.reconcile(); await v.tick();
check('leftover server past limit destroyed', instances.length === 0);
const script = cloudInit({ key: 'k', throatSource: 'print(1)' });
fs.writeFileSync(path.join(base, 'ci.sh'), script);
for (const line of script.split('\n').filter((l) => l.startsWith('echo '))) { const parts = line.split(" "); const b64 = parts[1], file = parts.at(-1); fs.writeFileSync(path.join(base, path.basename(file)), Buffer.from(b64, 'base64')); }
v.close();

const { needOf } = await import('../../server/vultr-live.mjs');
check('reads the need from speech', needOf('live voice') === 'voice' && needOf('private computer use') === null && needOf('hello') === null);
fs.rmSync(path.join(base, 'vultr-live.json'), { force: true }); instances = []; v = make();
const free = await v.quote(null); check('no need means no server', !free.need && /NVIDIA/.test(free.say));
const before = calls.filter((c) => c === 'POST /instances').length;
const q = await v.quote('voice'); check('voice quotes the A16 and creates nothing', q.planKey === 'a16' && q.canStart && calls.filter((c) => c === 'POST /instances').length === before);
check('no server for computer use', /only for live voice/.test(await refused(() => v.start({ confirm: true, need: 'computer' }))));
v.close();

// KIZZY STEALTH: files come home before the server is destroyed.
fs.writeFileSync(tokenFile, 'hf_fake'); fs.rmSync(path.join(base, 'vultr-live.json'), { force: true }); instances = []; v = make();
phase = 'ready'; await v.start({ confirm: true }); await v.tick();
remoteFiles = '/root/kizzy-out/clip.mp4\n'; copyFails = true;
check('a failed copy keeps the server', /Not destroyed/.test(await refused(() => v.stop('you asked'))) && instances.length === 1);
copyFails = false; await v.stop('you asked');
const saved = fs.readdirSync(path.join(base, 'vault'));
check('files are in the vault, then the server is destroyed', saved.length === 1 && fs.existsSync(path.join(base, 'vault', saved[0], 'kizzy-out', 'clip.mp4')) && instances.length === 0);
phase = 'ready'; await v.start({ confirm: true }); await v.tick(); copyFails = true;
await v.stop('you asked', { force: true }); check('"destroy it anyway" destroys', instances.length === 0);
v.close();

// The Vanity server: its own tag, no token, same guards.
const { VANITY, vanityInit } = await import('../../server/vultr-live.mjs');
fs.rmSync(tokenFile, { force: true }); instances = []; copyFails = false; remoteFiles = ''; phase = 'ready';
const vg = vultrLive({ vaultDir: path.join(base, 'vault2'), dataDir: base, root, fetchImpl, keyOf: () => 'fake', exec, spawnImpl, sshDir, tokenFile, tickMs: 600000, myIp: async () => '198.51.100.7', kind: VANITY });
check('Vanity server needs a confirm', /confirm/.test(await refused(() => vg.start({ plan: 'l40s' }))));
check('nothing over $0.80 an hour', /cap/.test(await refused(() => vg.start({ confirm: true, plan: 'l40s' }))));
await vg.start({ confirm: true, plan: 'a16' });
check('smallest card, tagged on its own', instances[0].sent.plan === 'vcg-a16-6c-60g-16vram' && instances[0].sent.tags[0] === 'beryl-gpu');
await vg.tick(); check('ready with its own tunnel port', vg.target()?.url === 'http://127.0.0.1:18188');
await vg.stop('you asked'); check('destroyed', instances.length === 0);
fs.writeFileSync(path.join(base, 'v.sh'), vanityInit()); const { execFileSync } = await import('node:child_process');
check('setup script parses', !(await refused(() => execFileSync('bash', ['-n', path.join(base, 'v.sh')]))));
vg.close();

// Kizzy Loft on our own GPU: same guards, no token anywhere.
const { LOFT, loftInit } = await import('../../server/vultr-live.mjs');
instances = []; phase = 'ready';
const lg = vultrLive({ vaultDir: path.join(base, 'vault3'), dataDir: base, root, fetchImpl, keyOf: () => 'fake', exec, spawnImpl, sshDir, tokenFile, tickMs: 600000, myIp: async () => '198.51.100.7', kind: LOFT });
check('Loft server needs a confirm', /confirm/.test(await refused(() => lg.start({}))));
await lg.start({ confirm: true }); await lg.tick();
check('Loft: A16, own tag, own port', instances[0].sent.plan === 'vcg-a16-6c-60g-16vram' && instances[0].sent.tags[0] === 'loft-gpu' && lg.target()?.url === 'http://127.0.0.1:18786');
await lg.stop('you asked'); check('Loft destroyed', instances.length === 0);
const li = loftInit(root);
fs.writeFileSync(path.join(base, 'loft.sh'), li);
check('Loft setup parses, uses offload, holds no token', !(await refused(() => execFileSync('bash', ['-n', path.join(base, 'loft.sh')]))) && Buffer.from(/echo (\S+) \| base64 -d > \/opt\/loft\/app.py/.exec(li)[1], 'base64').toString().includes('pipe._get_prompt_embeds = _cpu_embeds') && !/hf_[A-Za-z0-9]{10}/.test(li));
lg.close();
const { hfVideoClient } = await import('../../server/hfvideo.mjs');
const seen = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => { seen.push([String(u), o?.headers?.authorization || '']); throw new Error('stop here'); };
await refused(() => hfVideoClient('http://127.0.0.1:18786', 'hf_secret').lite({ prompt: 'x', ratio: '1:1', seed: 1 }));
await refused(() => hfVideoClient('https://aibruh-beryl-lite.hf.space', 'hf_secret').lite({ prompt: 'x', ratio: '1:1', seed: 1 }));
globalThis.fetch = realFetch;
check('the Hugging Face token never reaches the rented server', seen[0]?.[1] === '' && seen[1]?.[1] === 'Bearer hf_secret');

// Kizzy Highclere on our own GPU: A100, its own $3.50 cap.
const { HIGHCLERE, highclereInit } = await import('../../server/vultr-live.mjs');
instances = []; phase = 'ready';
const fi = async (url, o) => (String(url).includes('/availability') ? { ok: true, status: 200, text: async () => JSON.stringify({ available_plans: ['vcg-a100-12c-120g-80vram'] }) } : fetchImpl(url, o));
const hc = vultrLive({ vaultDir: path.join(base, 'vault4'), dataDir: base, root, fetchImpl: fi, keyOf: () => 'fake', exec, spawnImpl, sshDir, tokenFile, tickMs: 600000, myIp: async () => '198.51.100.7', kind: HIGHCLERE });
check('Highclere needs a confirm', /confirm/.test(await refused(() => hc.start({ plan: 'a100' }))));
await hc.start({ confirm: true, plan: 'a100' }); await hc.tick();
check('Highclere: A100 within its cap, own tag and port', instances[0].sent.plan === 'vcg-a100-12c-120g-80vram' && instances[0].sent.tags[0] === 'highclere-gpu' && hc.target()?.url === 'http://127.0.0.1:18787');
await hc.stop('you asked'); check('Highclere destroyed', instances.length === 0);
fs.writeFileSync(path.join(base, 'hc.sh'), highclereInit(root));
check('Highclere setup parses and holds no token', !(await refused(() => execFileSync('bash', ['-n', path.join(base, 'hc.sh')]))) && !/hf_[A-Za-z0-9]{10}/.test(highclereInit(root)));
hc.close();

// The server image ships Python 3.10; the model packages need 3.12.
check('Loft and Highclere setups bring their own Python 3.12', [loftInit(root), highclereInit(root)].every((x) => x.includes('--python 3.12')));

// TJ CPU test: our own CPU server, own tag and port, no token, model stays on the server's loopback.
const { TJCPU, tjCpuInit } = await import('../../server/vultr-live.mjs');
const ci = tjCpuInit(root);
fs.writeFileSync(path.join(base, 'tj.sh'), ci);
check('CPU test setup parses, holds no token, exposes nothing', !(await refused(() => execFileSync('bash', ['-n', path.join(base, 'tj.sh')]))) && !/hf_[A-Za-z0-9]{10}|OLLAMA_HOST|0\.0\.0\.0/.test(ci));
check('her CPU server runs Gemma 3 12B', ci.includes('gemma-3-12b') && ci.includes('kizzy-gemma'));
check('TJ server is an A16 behind its own tunnel port', TJCPU.planKey === 'a16' && TJCPU.localPort === 18434 && TJCPU.remotePort === 11434);

// TJ talker: our own GPU, loopback only on the server, no token, the seeing model.
const { TJTALK, tjTalkInit } = await import('../../server/vultr-live.mjs');
const ti = tjTalkInit(root);
fs.writeFileSync(path.join(base, 'talk.sh'), ti);
check('talker setup parses, loopback only, no token', !(await refused(() => execFileSync('bash', ['-n', path.join(base, 'talk.sh')]))) && ti.includes('--host 127.0.0.1') && !ti.includes('0.0.0.0') && !/hf_[A-Za-z0-9]{10}/.test(ti) && ti.includes('gemma-3-12b'));
check('talker is an A16 behind its own port', TJTALK.planKey === 'a16' && TJTALK.localPort === 18860);

// The second TJ brain: Huihui 27B on an A40, same server otherwise, its own cap.
const { TJBIG, TJBIG_BASE } = await import('../../server/vultr-live.mjs');
check('the 27B test is an A40 within its allowed rate', TJBIG.planKey === 'a40' && TJBIG.capHourly === 1.8 && TJBIG.userData({ root }).includes(TJBIG_BASE) && TJBIG.localPort === 18434);
