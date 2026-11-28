// One Bye Bebe: everything rented is destroyed and Vultr is asked; a Bye during creation still destroys. No network.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { byeAll, OUR_TAGS } from '../../server/bye.mjs';
import { vultrLive, VOICE, VANITY, LOFT, HIGHCLERE, TJCPU, HOLLAVOICE } from '../../server/vultr-live.mjs';

const check = (name, ok) => { console.log(ok ? 'PASS' : 'FAIL', name); if (!ok) process.exitCode = 1; };
for (const K of [VOICE, VANITY, LOFT, HIGHCLERE, TJCPU, HOLLAVOICE]) check(`the sweep knows the tag ${K.tag}`, OUR_TAGS.includes(K.tag));

let servers = [{ id: 'a', label: 'kizzy-loft', tags: ['loft-gpu'] }, { id: 'b', label: 'kizzy-talk', tags: ['tj-talk'] }, { id: 'c', label: 'my-relay', tags: ['factory'] }];
const account = { list: async () => servers, destroy: async (id) => { servers = servers.filter((s) => s.id !== id); } };
const stopped = [];
const guard = (name, up, fail) => ({ name, G: { status: () => ({ up }), stop: async (why, o) => { if (fail) throw new Error('boom'); stopped.push([name, o.force]); } } });
let r = await byeAll({ guards: [guard('Kizzy Loft', true), guard('TJ brain', false), guard('Highclere', true, true)], account, pause: 1 });
check('every guard is told to destroy, by force', stopped.length === 2 && stopped.every((s) => s[1] === true));
check('a server no screen knows about is swept by its tag', !servers.some((s) => s.id === 'b' || s.id === 'a'));
check('one failure does not stop the rest, and is reported', r.problems.some((p) => p.includes('Highclere')) && r.ok);
check('other things on the account are reported, never destroyed', servers.length === 1 && r.others.join() === 'my-relay');

servers = [{ id: 'z', label: 'kizzy-loft', tags: ['loft-gpu'] }];
r = await byeAll({ account: { list: async () => servers, destroy: async () => {} }, pause: 1 });
check('it never says off while Vultr still shows a server', !r.ok && r.say.startsWith('STILL BILLING') && r.remaining[0] === 'kizzy-loft');
r = await byeAll({ account: { list: async () => { throw new Error('no network'); }, destroy: async () => {} }, pause: 1 });
check('and says not confirmed when Vultr cannot be asked', !r.ok && r.say.startsWith('NOT CONFIRMED'));

/* Bye pressed while the server is still being created. */
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'bye-'));
const root = path.resolve(import.meta.dirname, '../..');
let live = [], release;
const gate = new Promise((ok) => { release = ok; });
const res = (status, body) => ({ ok: status < 300, status, text: async () => (body ? JSON.stringify(body) : '') });
const fetchImpl = async (url, o = {}) => {
  const p = new URL(url).pathname.replace('/v2', ''), m = o.method || 'GET';
  if (p === '/instances' && m === 'GET') return res(200, { instances: live });
  if (p === '/instances' && m === 'POST') { await gate; live = [{ id: 'new', tags: ['loft-gpu'] }]; return res(202, { instance: { id: 'new' } }); }
  if (p.startsWith('/instances/')) { if (m === 'DELETE') { live = []; return res(204); } return live[0] ? res(200, { instance: live[0] }) : res(404, {}); }
  if (p === '/account') return res(200, { account: { balance: -250, pending_charges: 0 } });
  if (p.includes('/availability')) return res(200, { available_plans: ['vcg-a16-6c-60g-16vram'] });
  if (p === '/ssh-keys') return m === 'GET' ? res(200, { ssh_keys: [] }) : res(201, { ssh_key: { id: 'k' } });
  if (p === '/firewalls') return m === 'GET' ? res(200, { firewall_groups: [] }) : res(201, { firewall_group: { id: 'f' } });
  if (p.includes('/rules')) return m === 'GET' ? res(200, { firewall_rules: [] }) : res(201, {});
  return res(200, { snapshots: [], blocks: [] });
};
const sshDir = path.join(base, 'ssh');
const v = vultrLive({ vaultDir: path.join(base, 'vault'), dataDir: base, root, kind: LOFT, fetchImpl, keyOf: () => 'fake', sshDir, tickMs: 600000, myIp: async () => '198.51.100.7',
  exec: async (cmd, args) => { if (cmd === 'ssh-keygen') { fs.mkdirSync(sshDir, { recursive: true }); fs.writeFileSync(`${args.at(-1)}.pub`, 'ssh-ed25519 AAAA k'); } return { stdout: '' }; },
  spawnImpl: () => { const c = new EventEmitter(); c.kill = () => {}; return c; } });
const starting = v.start({ confirm: true, plan: 'a16' });
await new Promise((ok) => setTimeout(ok, 30));
const stopping = v.stop('Bye Bebe', { force: true });
await new Promise((ok) => setTimeout(ok, 30));
release();
await starting; await stopping;
check('a Bye during creation destroys the server once it exists', live.length === 0 && !v.status().up);
v.close();
fs.rmSync(base, { recursive: true, force: true });
