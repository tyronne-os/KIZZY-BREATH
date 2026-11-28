// Factory against a fake Vultr: no network, no money.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { factory, cloudInit, safeToPush, wgKeys } from '../factory.mjs';

const check = (n, ok) => { console.log(ok ? 'PASS' : 'FAIL', n); if (!ok) process.exitCode = 1; };
const refused = async (fn) => { try { await fn(); return ''; } catch (e) { return e.message; } };
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'fx-'));
let instances = [], sent = null;
const calls = [];
const res = (status, body) => ({ ok: status < 300, status, text: async () => (body ? JSON.stringify(body) : '') });
const fetchImpl = async (url, o = {}) => {
  const u = new URL(url), m = o.method || 'GET', p = u.pathname.replace('/v2', '');
  calls.push(`${m} ${p}`);
  if (p === '/instances' && m === 'GET') return res(200, { instances });
  if (p === '/instances') { sent = JSON.parse(o.body); instances = [{ id: 'i1', main_ip: '203.0.113.9' }]; return res(202, { instance: instances[0] }); }
  if (p.startsWith('/instances/')) { if (m === 'DELETE') { instances = []; return res(204); } return instances[0] ? res(200, { instance: instances[0] }) : res(404, {}); }
  if (p === '/ssh-keys') return m === 'GET' ? res(200, { ssh_keys: [] }) : res(201, { ssh_key: { id: 'k' } });
  if (p.includes('availability')) return res(200, { available_plans: ['vc2-1c-1gb', 'vc2-2c-4gb'] });
  return res(500, {});
};
const exec = (cmd, args) => { if (cmd === 'ssh-keygen') { fs.writeFileSync(args.at(-1) + '.pub', 'ssh-ed25519 AAAAfake k'); return ''; } return args.at(-1).includes('wg.pub') ? 'SERVERPUB=' : 'ready'; };
const f = factory({ home, fetchImpl, keyOf: () => 'fake', exec, myIp: async () => '198.51.100.7' });

check('plan creates nothing', f.plan('relay').monthly === 5 && calls.length === 0);
check('no server without the typed price', /confirm 5/.test(await refused(() => f.up('relay', {}))) && !calls.includes('POST /instances'));
await f.up('relay', { confirm: 5 });
const script = Buffer.from(sent.user_data, 'base64').toString();
const state = JSON.parse(fs.readFileSync(path.join(home, '.config/kizzy/factory/state.json')));
check('start-up data holds no private key', !script.includes(state.relay.wg.private));
check('SSH only from this computer', script.includes('ufw allow from 198.51.100.7 to any port 22') && !/ufw allow 22/.test(script));
const sh = path.join(home, 's.sh'); fs.writeFileSync(sh, script);
check('relay start-up script parses', !(await refused(() => execFileSync('bash', ['-n', sh]))));
fs.writeFileSync(sh, cloudInit('claw', { myIp: '198.51.100.7', files: { containerfile: 'FROM x', config: '{}' } }));
check('claw start-up script parses', !(await refused(() => execFileSync('bash', ['-n', sh]))));
const st = await f.status('relay');
check('ready writes the private tunnel file', st[0].phase === 'ready' && fs.readFileSync(path.join(home, '.config/kizzy/factory/wg-relay.conf'), 'utf8').includes('SERVERPUB='));
const site = path.join(home, 'storyville-site'); fs.mkdirSync(site); fs.writeFileSync(path.join(site, 'index.html'), 'x');
check('any website folder with an index page can be published', safeToPush(site) === fs.realpathSync(site));
const priv = path.join(home, 'site'); fs.mkdirSync(priv); fs.writeFileSync(path.join(priv, 'index.html'), 'x'); fs.writeFileSync(path.join(priv, '.env'), 'x');
check('private files are never published', /private/.test(await refused(() => safeToPush(priv))));
check('down destroys and forgets', (await f.down('relay')) === 'destroyed' && instances.length === 0);
const k = wgKeys(); check('tunnel keys have WireGuard shape', Buffer.from(k.private, 'base64').length === 32 && Buffer.from(k.public, 'base64').length === 32);
check('a bad domain is refused', /domain/.test(await refused(() => cloudInit('relay', { myIp: '198.51.100.7', domain: 'x; rm -rf /' }))));
