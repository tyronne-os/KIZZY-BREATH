/* The three Kaggle slots. Each is for a different real person's own account.
   Tokens live in ~/.config/kizzy/kaggle-slots.json (owner-only), never in the project and never sent to the browser. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const DIR = path.join(os.homedir(), '.config', 'kizzy');
const FILE = path.join(DIR, 'kaggle-slots.json');
const NOTEBOOK = 'lulu-studio-kaggle-backend';
const run = promisify(execFile);

export const SLOTS = [
  { n: 1, id: 'primary', label: 'TJ Kaggle', tag: 'a' },
  { n: 2, id: 'ross', label: 'ROSS · Kaggle 2', tag: 'b' },
  { n: 3, id: 'backup', label: 'BACK UP Kaggle', tag: 'c' },
];

const load = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; } };

/* Slot 1 falls back to the single-account settings that were here before. */
export function slots(legacy = {}) {
  const saved = load();
  return SLOTS.map((s) => {
    const own = saved[s.id] || {};
    const first = s.n === 1;
    const slug = own.username ? own.username + '/' + NOTEBOOK : first ? legacy.kernelSlug || '' : '';
    return { ...s, slug, username: slug.split('/')[0], key: own.key || (first ? legacy.kaggleApiKey || '' : '') };
  });
}

/* Reading the quota costs nothing and proves the token. */
export async function quota(key) {
  const r = await run(path.join(os.homedir(), '.local/bin/kaggle'), ['quota', '--format', 'json'], { env: { ...process.env, KAGGLE_API_TOKEN: key }, timeout: 40000 });
  const gpu = JSON.parse(r.stdout).find((x) => x.resource === 'GPU');
  if (!gpu) throw new Error('Kaggle did not report a GPU quota');
  return { used: parseFloat(gpu.used), remaining: parseFloat(gpu.remaining), total: parseFloat(gpu.total), refreshAt: gpu.refreshAt };
}

export async function save(n, { key, username }, legacy = {}) {
  const slot = slots(legacy).find((s) => s.n === Number(n));
  if (!slot) throw new Error('unknown Kaggle slot');
  const token = String(key || '').trim() || slot.key;
  const user = String(username || '').trim() || slot.username;
  if (!token || /\s/.test(token)) throw new Error('paste the Kaggle API token');
  if (!/^[A-Za-z0-9_-]{2,60}$/.test(user)) throw new Error('enter that account’s Kaggle username');
  const other = slots(legacy).find((s) => s.n !== slot.n && s.key && (s.key === token || s.username.toLowerCase() === user.toLowerCase()));
  if (other) throw new Error('that account is already in the ' + other.label + ' slot');
  let q;
  try { q = await quota(token); }
  catch { throw new Error('Kaggle did not accept that token'); }
  const all = load();
  all[slot.id] = { key: token, username: user };
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  fs.writeFileSync(FILE, JSON.stringify(all, null, 2), { mode: 0o600 });
  fs.chmodSync(FILE, 0o600);
  return { label: slot.label, quota: q };
}
