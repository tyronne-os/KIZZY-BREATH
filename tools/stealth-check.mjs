#!/usr/bin/env node
/* KIZZY STEALTH check: read only. Run: node tools/stealth-check.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as byo from '../server/providers.mjs';

const root = path.resolve(import.meta.dirname, '..');
const run = (cmd, args) => { try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return ''; } };
const out = (ok, label, detail = '') => console.log(`${ok === true ? 'OK  ' : ok === false ? 'FIX ' : '??  '}${label}${detail ? ': ' + detail : ''}`);

out(run('systemctl', ['is-active', 'ufw']).trim() === 'active', 'firewall (ufw) is on');
const open = run('ss', ['-tlnpH']).split('\n').map((l) => l.split(/\s+/)).filter((c) => c[3] && !/^(127\.|\[::1\]|\[::ffff:127)/.test(c[3]))
  .map((c) => `${c[3]} ${/"([^"]+)"/.exec(c.slice(5).join(' '))?.[1] || ''}`.trim());
out(!open.length, 'no program listens beyond this laptop', open.join(', '));
const ports = run('podman', ['ps', '--format', '{{.Names}} {{.Ports}}']).trim().split('\n').filter(Boolean);
out(ports.every((l) => !/0\.0\.0\.0|\[::\]/.test(l)), 'containers publish on loopback only', ports.join('; ') || 'none running');
const loose = ['data/settings.json', 'data/secrets/huggingface.json', 'data/secrets/opencode.json'].filter((f) => { try { return fs.statSync(path.join(root, f)).mode & 0o077; } catch { return false; } });
out(!loose.length, 'key files are private to you', loose.join(', '));
const tracked = run('git', ['-C', root, 'grep', '-lIE', 'hf_[A-Za-z0-9]{30,}|nvapi-[A-Za-z0-9_-]{40,}|ghp_[A-Za-z0-9]{36}|KGAT_[a-f0-9]{20,}']).trim();
out(!tracked, 'no keys in files Git tracks now', tracked.replace(/\n/g, ', '));
const personal = run('git', ['-C', root, 'ls-files', 'data/chats', 'data/neocortex.json', 'data/voices-gallery']).trim().split('\n').filter(Boolean);
out(!personal.length, 'chats and memory are kept out of Git', personal.length ? `${personal.length} personal files are on GitHub` : '');
const key = byo.keyOf('vultr');
if (!key) out(null, 'Vultr', 'no key saved');
else for (const [route, name, label] of [['instances', 'instances', 'servers'], ['bare-metals', 'bare_metals', 'bare metal'], ['snapshots', 'snapshots', 'snapshots'], ['blocks', 'blocks', 'block volumes']]) {
  try {
    const r = await fetch(`https://api.vultr.com/v2/${route}?per_page=100`, { headers: { authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error('answered ' + r.status);
    const n = ((await r.json())[name] || []).length;
    out(!n, `Vultr ${label}`, n ? `${n} still billing` : 'none');
  } catch (e) { out(null, `Vultr ${label}`, e.message); }
}
