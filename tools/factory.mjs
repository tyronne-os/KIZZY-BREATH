#!/usr/bin/env node
/* Kizzy's factory: our own plug-and-play self-hosting. Podman, no web dashboard, no third-party control panel.

   plan <recipe>                       price and what it does (creates nothing)
   up <recipe> --confirm <price>       rent and set up; the price must be typed back
   status [recipe]                     phase, address, what it costs
   key claw                            send your model key to the claw server over SSH
   tunnel claw                         reach the remote claw on 127.0.0.1:18790
   push relay <folder>                 publish a website folder to the relay
   down <recipe>                       destroy it and confirm it is gone

   Rules: nothing is rented without the typed price; SSH is open only to this computer's address; no private key
   or token is ever placed in the server's start-up data. */
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn } from 'node:child_process';
import * as byo from '../server/providers.mjs';

const API = 'https://api.vultr.com/v2';
const UBUNTU_24 = 2284;
const b64 = (s) => Buffer.from(s).toString('base64');

export const RECIPES = {
  relay: { plan: 'vc2-1c-1gb', monthly: 5, web: true, what: 'Public front door: Caddy (HTTPS) in Podman serving a website folder you push, plus WireGuard for your own access.' },
  claw: { plan: 'vc2-2c-4gb', monthly: 20, web: false, what: 'Your private OpenClaw on its own server: sealed Podman container, no public ports, reached through an SSH tunnel.' },
};

export function wgKeys() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('x25519');
  const raw = (k, type) => k.export({ format: 'der', type }).subarray(-32).toString('base64');
  return { private: raw(privateKey, 'pkcs8'), public: raw(publicKey, 'spki') };
}

const BASE = (myIp) => `export DEBIAN_FRONTEND=noninteractive
mkdir -p /var/lib/factory; say() { echo "$1" > /var/lib/factory/phase; echo "== $1"; }
trap 'say "failed: see /var/log/factory.log"' ERR
set -e
say "installing"
apt-get update -qq && apt-get install -y -qq podman ufw rsync unattended-upgrades wireguard-tools
printf 'PasswordAuthentication no\\nKbdInteractiveAuthentication no\\n' > /etc/ssh/sshd_config.d/00-factory.conf; systemctl reload ssh || true
ufw --force reset >/dev/null; ufw default deny incoming; ufw default allow outgoing
ufw allow from ${myIp} to any port 22 proto tcp`;

export function cloudInit(recipe, { myIp, domain = '', wgClientPublic = '', files = {} }) {
  if (!net.isIPv4(myIp)) throw new Error('could not learn this computer’s address');
  if (domain && !/^[a-z0-9.-]{4,190}$/i.test(domain)) throw new Error('that is not a domain name');
  let body;
  if (recipe === 'relay') {
    const caddy = `${domain || ':80'} {
  root * /usr/share/caddy
  file_server
  header {
    X-Content-Type-Options nosniff
    X-Frame-Options DENY
    Referrer-Policy no-referrer
    -Server
  }
}
`;
    const unit = `[Container]
Image=docker.io/library/caddy:2
PublishPort=80:80
PublishPort=443:443
Volume=/srv/site:/usr/share/caddy:ro
Volume=/etc/factory/Caddyfile:/etc/caddy/Caddyfile:ro
Volume=caddy-data:/data
NoNewPrivileges=true
[Service]
Restart=always
[Install]
WantedBy=multi-user.target
`;
    body = `${BASE(myIp)}
ufw allow 80/tcp; ufw allow 443/tcp; ufw allow 51820/udp; ufw --force enable
say "private tunnel"
umask 077; mkdir -p /etc/wireguard; wg genkey > /etc/wireguard/server.key; wg pubkey < /etc/wireguard/server.key > /var/lib/factory/wg.pub
printf '[Interface]\\nAddress=10.66.0.1/24\\nListenPort=51820\\nPrivateKey=%s\\n[Peer]\\nPublicKey=${wgClientPublic}\\nAllowedIPs=10.66.0.2/32\\n' "$(cat /etc/wireguard/server.key)" > /etc/wireguard/wg0.conf
systemctl enable --now wg-quick@wg0
umask 022
say "web server"
mkdir -p /srv/site /etc/factory /etc/containers/systemd
echo '<!doctype html><title>Beryl</title><p>Ready.</p>' > /srv/site/index.html
echo ${b64(caddy)} | base64 -d > /etc/factory/Caddyfile
echo ${b64(unit)} | base64 -d > /etc/containers/systemd/caddy.container
podman pull -q docker.io/library/caddy:2
systemctl daemon-reload && systemctl start caddy
say "ready"`;
  } else if (recipe === 'claw') {
    body = `${BASE(myIp)}
ufw --force enable
mkdir -p /opt/claw && cd /opt/claw
echo ${b64(files.containerfile || '')} | base64 -d > Containerfile
echo ${b64(files.config || '')} | base64 -d > openclaw.json
say "building the claw"
podman build -q -t kizzy-claw .
podman volume create claw-state >/dev/null; podman volume create claw-work >/dev/null
say "waiting for your key"
until [ -s /root/claw.env ]; do sleep 5; done
podman run --rm -i --network none --entrypoint sh -v claw-state:/home/node/state kizzy-claw -c 'cat > /home/node/state/openclaw.json' < openclaw.json
podman run -d --name kizzy-claw --restart=always -p 127.0.0.1:18789:18789 --cap-drop=ALL --security-opt=no-new-privileges \\
  --read-only --tmpfs /tmp --tmpfs /home/node/.cache --tmpfs /home/node/.npm --tmpfs /home/node/.cli-hub:mode=1777 -v claw-state:/home/node/state -v claw-work:/home/node/work --env-file /root/claw.env kizzy-claw gateway run
systemctl enable podman-restart
say "ready"`;
  } else throw new Error('no such recipe');
  return `#!/bin/bash\nexec >> /var/log/factory.log 2>&1\n${body}\n`;
}

export function safeToPush(folder) {
  const real = fs.realpathSync(folder);
  if (!fs.existsSync(path.join(real, 'index.html'))) throw new Error('that folder has no index.html');
  const bad = fs.readdirSync(real, { recursive: true }).find((f) => /(^|\/)(\.env|\.git|settings\.json|.*\.(key|pem))(\/|$)/i.test(String(f)));
  if (bad) throw new Error(`refusing to publish ${bad}: it looks private`);
  return real;
}

export function factory({ root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), home = os.homedir(), fetchImpl = fetch, keyOf = () => byo.keyOf('vultr'),
  exec = (c, a, o = {}) => execFileSync(c, a, { encoding: 'utf8', ...o }), myIp } = {}) {
  const dir = path.join(home, '.config', 'kizzy', 'factory');
  const sshKey = path.join(home, '.config', 'kizzy', 'ssh', 'vultr_ed25519');
  const stateFile = path.join(dir, 'state.json');
  const state = () => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { return {}; } };
  const save = (s) => { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); fs.writeFileSync(stateFile, JSON.stringify(s, null, 2), { mode: 0o600 }); };
  const api = async (method, route, body, missingOk = false) => {
    const key = keyOf();
    if (!key) throw new Error('no Vultr key saved');
    const r = await fetchImpl(API + route, { method, signal: AbortSignal.timeout(30000), headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    if (missingOk && r.status === 404) return null;
    const text = await r.text();
    if (!r.ok) throw new Error(`Vultr ${r.status}: ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : {};
  };
  const recipeOf = (n) => { if (!RECIPES[n]) throw new Error(`recipes: ${Object.keys(RECIPES).join(', ')}`); return RECIPES[n]; };
  const mine = (name) => { const s = state()[name]; if (!s) throw new Error(`no ${name} server. Run: factory up ${name}`); return s; };
  const sshArgs = (s) => ['-i', sshKey, '-o', 'StrictHostKeyChecking=accept-new', '-o', `UserKnownHostsFile=${path.join(dir, 'known_' + s.id)}`, '-o', 'ConnectTimeout=10', '-o', 'BatchMode=yes'];
  const clawFiles = () => {
    const cf = path.join(home, 'openclaw-private');
    return { containerfile: fs.readFileSync(path.join(cf, 'build', 'Containerfile'), 'utf8'), config: fs.readFileSync(path.join(cf, 'openclaw.locked.json'), 'utf8') };
  };

  const plan = (name) => {
    const r = recipeOf(name);
    return { name, what: r.what, plan: r.plan, monthly: r.monthly, confirm: `factory up ${name} --confirm ${r.monthly}`, note: `About $${r.monthly} a month while it exists. "factory down ${name}" stops the billing.` };
  };

  async function up(name, { confirm, domain } = {}) {
    const r = recipeOf(name);
    if (Number(confirm) !== r.monthly) throw new Error(`type the price to confirm: --confirm ${r.monthly}`);
    if (state()[name]) throw new Error(`${name} already exists; run factory down ${name} first`);
    const tag = `factory-${name}`;
    if (((await api('GET', `/instances?tag=${tag}`)).instances || []).length) throw new Error(`a ${tag} server already exists on Vultr`);
    const ip = myIp ? await myIp() : (await (await fetchImpl('https://api.ipify.org', { signal: AbortSignal.timeout(10000) })).text()).trim();
    fs.mkdirSync(path.dirname(sshKey), { recursive: true, mode: 0o700 });
    if (!fs.existsSync(sshKey)) exec('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'kizzy-vultr', '-f', sshKey]);
    const pub = fs.readFileSync(sshKey + '.pub', 'utf8').trim();
    const have = ((await api('GET', '/ssh-keys?per_page=500')).ssh_keys || []).find((k) => k.ssh_key.split(/\s+/)[1] === pub.split(/\s+/)[1]);
    const keyId = have ? have.id : (await api('POST', '/ssh-keys', { name: 'kizzy-vultr', ssh_key: pub })).ssh_key.id;
    let client = null;
    if (name === 'relay') client = wgKeys();
    const userData = cloudInit(name, { myIp: ip, domain, wgClientPublic: client?.public, files: name === 'claw' ? clawFiles() : {} });
    let region = null;
    for (const reg of ['ord', 'atl', 'dfw', 'ewr']) if (((await api('GET', `/regions/${reg}/availability`)).available_plans || []).includes(r.plan)) { region = reg; break; }
    if (!region) throw new Error(`${r.plan} is out of stock`);
    const made = await api('POST', '/instances', { region, plan: r.plan, os_id: UBUNTU_24, label: tag, tags: [tag], sshkey_id: [keyId], backups: 'disabled', user_data: b64(userData) });
    const all = state();
    all[name] = { id: made.instance.id, region, domain: domain || '', since: Date.now(), monthly: r.monthly, wg: client };
    save(all);
    return { id: made.instance.id, region };
  }

  async function status(name) {
    const out = [];
    for (const [n, s] of Object.entries(state()).filter(([n]) => !name || n === name)) {
      const i = (await api('GET', `/instances/${s.id}`, null, true))?.instance;
      let phase = 'gone';
      if (i) {
        phase = 'booting';
        if (i.main_ip && i.main_ip !== '0.0.0.0') try { phase = String(exec('ssh', [...sshArgs(s), `root@${i.main_ip}`, 'cat /var/lib/factory/phase 2>/dev/null || echo starting'])).trim(); } catch { phase = 'waiting for SSH'; }
      }
      if (n === 'relay' && phase === 'ready' && s.wg) {
        const serverPub = String(exec('ssh', [...sshArgs(s), `root@${i.main_ip}`, 'cat /var/lib/factory/wg.pub'])).trim();
        fs.writeFileSync(path.join(dir, 'wg-relay.conf'), `[Interface]\nAddress=10.66.0.2/32\nPrivateKey=${s.wg.private}\n[Peer]\nPublicKey=${serverPub}\nEndpoint=${i.main_ip}:51820\nAllowedIPs=10.66.0.1/32\nPersistentKeepalive=25\n`, { mode: 0o600 });
      }
      out.push({ name: n, phase, ip: i?.main_ip || '', region: s.region, monthly: s.monthly });
    }
    return out;
  }

  const hostOf = async (name) => { const s = mine(name); const i = (await api('GET', `/instances/${s.id}`)).instance; return { s, ip: i.main_ip }; };

  async function key(name) {
    if (name !== 'claw') throw new Error('only the claw needs a key');
    const src = path.join(home, 'openclaw-private');
    const read = (f) => fs.readFileSync(path.join(src, f), 'utf8');
    const { s, ip } = await hostOf(name);
    exec('ssh', [...sshArgs(s), `root@${ip}`, 'umask 077; cat > /root/claw.env'], { input: read('gateway.env') + read('model.env') });
    return 'sent';
  }

  async function push(name, folder) {
    if (name !== 'relay') throw new Error('only the relay serves a website');
    const real = safeToPush(folder);
    const { s, ip } = await hostOf(name);
    exec('rsync', ['-a', '--delete', '--no-owner', '--no-group', '--chmod=Du=rwx,Dgo=rx,Fu=rw,Fgo=r', '-e', `ssh ${sshArgs(s).join(' ')}`, `${real}/`, `root@${ip}:/srv/site/`]);
    return `published ${real} to ${s.domain || ip}`;
  }

  async function down(name) {
    const s = mine(name);
    for (let i = 0; i < 6; i++) {
      await api('DELETE', `/instances/${s.id}`, null, true);
      if (!(await api('GET', `/instances/${s.id}`, null, true))) { const all = state(); delete all[name]; save(all); fs.rmSync(path.join(dir, `wg-${name}.conf`), { force: true }); return 'destroyed'; }
      await new Promise((ok) => setTimeout(ok, 3000));
    }
    throw new Error('Vultr still shows it. Check console.vultr.com');
  }

  const tunnelArgs = async (name) => { const { s, ip } = await hostOf(name); return [...sshArgs(s), '-N', '-o', 'ExitOnForwardFailure=yes', '-L', '127.0.0.1:18790:127.0.0.1:18789', `root@${ip}`]; };
  return { plan, up, status, key, push, down, tunnelArgs };
}

if (process.argv[1] === import.meta.filename) {
  const [cmd, name, ...rest] = process.argv.slice(2);
  const flag = (n) => { const i = rest.indexOf(n); return i < 0 ? undefined : rest[i + 1]; };
  const f = factory();
  try {
    if (cmd === 'plan') console.log(name ? f.plan(name) : Object.keys(RECIPES).map((n) => f.plan(n)));
    else if (cmd === 'up') { await f.up(name, { confirm: flag('--confirm'), domain: flag('--domain') }); console.log(`Created. Watch it with: factory status ${name}   (first setup takes a few minutes)`); }
    else if (cmd === 'status') { const s = await f.status(name); console.log(s.length ? s : 'Nothing is running.'); }
    else if (cmd === 'key') console.log(await f.key(name));
    else if (cmd === 'push') console.log(await f.push(name, rest[0]));
    else if (cmd === 'down') console.log(await f.down(name));
    else if (cmd === 'tunnel') { console.log('Tunnel open on 127.0.0.1:18790. Ctrl+C closes it.'); spawn('ssh', await f.tunnelArgs(name), { stdio: 'inherit' }); }
    else console.log('use: factory plan|up|status|key|tunnel|push|down <relay|claw>');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
