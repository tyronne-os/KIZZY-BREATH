/* Kizzy's tether to her private OpenClaw (a sealed rootless Podman container, ~/openclaw-private/claw.sh).
   Only this server holds the gateway token, which the claw treats as full operator access. It talks to
   127.0.0.1 only, sends only the task TJ approved, and treats the reply as text to show, never as commands. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const sh = promisify(execFile);
const URL_ = 'http://127.0.0.1:18789/v1/chat/completions';

export function claw({ home = path.join(os.homedir(), 'openclaw-private'), fetchImpl = fetch, run = (args) => sh(path.join(home, 'claw.sh'), args, { timeout: 120000 }),
  pod = (args) => sh('podman', args, { timeout: 120000 }), outDir = path.join(os.homedir(), 'vault', 'krewe-out') } = {}) {
  const installed = () => fs.existsSync(path.join(home, 'claw.sh'));
  const token = () => { try { return /^OPENCLAW_GATEWAY_TOKEN=(\S+)$/m.exec(fs.readFileSync(path.join(home, 'gateway.env'), 'utf8'))?.[1] || ''; } catch { return ''; } };
  const keySaved = () => fs.existsSync(path.join(home, 'model.env'));
  const need = () => { if (!installed()) throw new Error('the claw is not installed on this computer'); };

  async function status() {
    if (!installed()) return { ok: true, installed: false, up: false, keySaved: false };
    const out = String((await run(['status'])).stdout || '');
    return { ok: true, installed: true, up: /:\s*Up\b/.test(out), keySaved: keySaved() };
  }
  async function start() { need(); await run(['start']); return { ok: true, say: keySaved() ? 'The claw is starting. Give it half a minute.' : 'The claw is starting, but it has no model key yet. Run claw.sh key in a terminal.' }; }
  async function stop() { need(); await run(['stop']); return { ok: true, say: 'The claw is stopped.' }; }
  async function ask(task, { signal } = {}) {
    need();
    if (!keySaved()) throw new Error('the claw has no model key yet. Run claw.sh key in a terminal, then start the claw');
    if (!(await status()).up) throw new Error('the claw is not running. Say "start the claw"');
    const r = await fetchImpl(URL_, {
      method: 'POST', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(300000)]) : AbortSignal.timeout(300000),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token()}` },
      body: JSON.stringify({ model: 'openclaw', stream: false, user: 'kizzy', messages: [{ role: 'user', content: String(task).slice(0, 4000) }] }),
    });
    if (!r.ok) throw new Error(`the claw answered ${r.status}`);
    const text = (await r.json()).choices?.[0]?.message?.content || '';
    return { ok: true, text: String(text).slice(0, 8000) };
  }
  /* Bring a folder the Krewe built out of its box, so Kizzy can publish it. The Krewe never holds cloud keys. */
  async function bring(folder) {
    need();
    const name = String(folder || '').trim().toLowerCase().replace(/\s+/g, '-');
    if (!/^[a-z0-9][a-z0-9_-]{0,40}$/.test(name)) throw new Error('give one folder name, like site');
    const dest = path.join(outDir, name);
    fs.mkdirSync(outDir, { recursive: true, mode: 0o700 });
    fs.rmSync(dest, { recursive: true, force: true });
    try { await pod(['cp', `kizzy-claw:/home/node/work/${name}`, dest]); } catch { throw new Error(`the Krewe has no folder called ${name}`); }
    if (!fs.lstatSync(dest).isDirectory()) throw new Error(`${name} is not a folder`);
    return dest;
  }
  return { status, start, stop, ask, bring };
}
