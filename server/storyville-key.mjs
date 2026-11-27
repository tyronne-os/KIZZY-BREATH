/* The key for the Storyville gateway. A new one is made for every Kaggle run, kept in an owner-only file,
   written into that run's private notebook copy, and sent only to the current tunnel address. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const DIR = path.join(os.homedir(), '.config', 'kizzy');
const FILE = path.join(DIR, 'storyville.json');
export const PLACEHOLDER = '__STORYVILLE_KEY__';
export const HEADER = 'X-Storyville-Key';
const TUNNEL_HOST = /\.(trycloudflare\.com|ngrok-free\.dev|ngrok\.app)$/i;

export function currentKey() { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')).key || ''; } catch { return ''; } }

export function newKey() {
  const key = crypto.randomBytes(32).toString('hex');
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  fs.writeFileSync(FILE, JSON.stringify({ key, at: new Date().toISOString() }), { mode: 0o600 });
  fs.chmodSync(FILE, 0o600);
  return key;
}

export const originOf = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && TUNNEL_HOST.test(x.hostname) ? x.origin : ''; } catch { return ''; } };

/* Adds the key to requests for the current Storyville tunnel, and to nothing else. */
export function install(tunnelUrls) {
  const plain = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const origin = originOf(typeof input === 'string' || input instanceof URL ? String(input) : input?.url);
    const key = origin && tunnelUrls().some((u) => originOf(u) === origin) ? currentKey() : '';
    if (!key) return plain(input, init);
    const headers = new Headers(init?.headers || input?.headers || {});
    headers.set(HEADER, key);
    return plain(input, { ...init, headers, redirect: 'error' });
  };
}
