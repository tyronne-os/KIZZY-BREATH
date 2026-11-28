// Hands-free screen test (2026-11-28 CST): `node tools/screen-test.mjs`
// A real mission (real leader and screen models on NVIDIA) in a hidden Chrome of Kizzy's own, so nobody has to approve
// a box, move a window or press anything. The hidden browser can only read this app (every other request, and anything
// that would change something, is refused), and Kizzy's chat panel is hidden. The page itself says if she was right.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import { mission } from '../server/mission.mjs';
import { computer, see } from '../server/computer.mjs';

const APP = 'http://127.0.0.1:8099', DEBUG = 9333, W = 1280, H = 800;
const SHOTS = path.join(os.homedir(), 'vault', 'shots');
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

fs.mkdirSync(SHOTS, { recursive: true, mode: 0o700 });
const profile = await fsp.mkdtemp(path.join(SHOTS, 'profile-'));
const chrome = spawn('flatpak', ['run', `--filesystem=${SHOTS}`, 'com.google.Chrome', '--headless=new', '--disable-gpu', '--no-first-run', '--mute-audio',
  `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${profile}`, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore', detached: true });
const close = async () => { try { process.kill(-chrome.pid, 'SIGKILL'); } catch {} await fsp.rm(profile, { recursive: true, force: true }).catch(() => {}); };

let failed = 0;
try {
  let target;
  for (let i = 0; i < 60 && !target; i++) {
    await wait(500);
    target = await fetch(`http://127.0.0.1:${DEBUG}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => null);
  }
  if (!target) throw new Error('the hidden browser did not start');
  const ws = new WebSocket(target.webSocketDebuggerUrl, { maxPayload: 64 * 1024 * 1024 });
  await new Promise((ok, no) => { ws.once('open', ok); ws.once('error', no); });
  let n = 0;
  const pending = new Map();
  const cdp = (method, params = {}) => new Promise((ok, no) => { const id = ++n; pending.set(id, { ok, no }); ws.send(JSON.stringify({ id, method, params })); });
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p?.no(new Error(m.error.message)) : p?.ok(m.result); return; }
    if (m.method === 'Fetch.requestPaused') {
      const { requestId, request } = m.params;
      const reading = request.method === 'GET' && (request.url.startsWith(`${APP}/`) || /^(data|blob):/.test(request.url));
      cdp(reading ? 'Fetch.continueRequest' : 'Fetch.failRequest', reading ? { requestId } : { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
    }
    if (m.method === 'Page.javascriptDialogOpening') cdp('Page.handleJavaScriptDialog', { accept: false }).catch(() => {});
  });
  await cdp('Page.enable');
  await cdp('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await cdp('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: 'addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent="#kzf{display:none!important}html{scroll-behavior:auto!important}";document.head.append(s)})' });
  const inPage = async (js) => (await cdp('Runtime.evaluate', { expression: js, returnByValue: true })).result.value;

  const at = (x, y) => ({ x: Math.round((x / 1000) * (W - 1)), y: Math.round((y / 1000) * (H - 1)) });
  const KEYS = { enter: ['Enter', 13], tab: ['Tab', 9], escape: ['Escape', 27], pagedown: ['PageDown', 34], pageup: ['PageUp', 33], end: ['End', 35], home: ['Home', 36] };
  const hands = { call: async (op, a = {}) => {
    if (op === 'shot') return { jpeg: (await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 75 })).data };
    if (op === 'click') for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, ...at(a.x, a.y), button: a.button || 'left', clickCount: a.count || 1 });
    if (op === 'scroll') await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', ...at(a.x, a.y), deltaX: 0, deltaY: (a.steps || 3) * 120 });
    if (op === 'type') await cdp('Input.insertText', { text: a.text });
    if (op === 'key') for (const k of a.keys || []) { const key = KEYS[String(k).toLowerCase()]; if (key) for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: key[0], windowsVirtualKeyCode: key[1] }); }
    return {};
  } };
  const openImpl = async (url) => { await cdp('Page.navigate', { url }); await wait(2000); };

  async function trial(name, goal, judge) {
    const stop = new AbortController(), opened = new Set(), events = [];
    const send = (e) => { events.push(e); if (['order', 'report', 'answer', 'seen', 'step'].includes(e.type)) console.log('  ', e.type, e.member || e.action || '', String(e.text || e.order || e.target || '').slice(0, 170)); };
    const crew = {
      operator: async (order) => {
        let end = { ok: false, text: 'no result' };
        await computer({ task: order, signal: stop.signal, handsImpl: hands, openImpl, opened, send: (e) => (e.type === 'answer' ? (end = { ok: !!e.ok, text: e.text }) : send(e)) });
        return end;
      },
      checker: async (order) => { const text = await see({ question: order, handsImpl: hands, signal: stop.signal }); return { ok: !/^\W*NOT VISIBLE/i.test(text), text }; },
      builder: async () => ({ ok: false, text: 'not part of this test' }),
      thinker: async () => ({ ok: false, text: 'not part of this test' }),
    };
    console.log(`\n${name}`);
    const began = Date.now();
    const r = await mission({ goal, send, crew, signal: stop.signal, confirm: async () => false });
    const verdict = await judge(r);
    fs.writeFileSync(path.join(SHOTS, `screen-test-${name.split(' ')[0].toLowerCase()}.jpg`), Buffer.from((await hands.call('shot')).jpeg, 'base64'), { mode: 0o600 });
    console.log(`${verdict.ok ? 'PASS' : 'FAIL'} ${name}: ${verdict.why} (${Math.round((Date.now() - began) / 1000)} s)`);
    if (!verdict.ok) failed++;
  }

  const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  await trial('Reading test', `Open ${APP}/holla.html#library with the operator, then have the checker count the voice cards shown under "Library of Vices" and tell me the number. Click nothing. Use only the operator and the checker.`, async (r) => {
    const real = await inPage('document.querySelectorAll(".vcard").length');
    const said = r.done.filter((d) => d.member === 'checker').map((d) => d.text).join(' ');
    const right = real > 0 && new RegExp(`\\b(${real}${WORDS[real] ? `|${WORDS[real]}` : ''})\\b`, 'i').test(said);
    return { ok: r.ok && right, why: `the page has ${real} voice cards; she said "${said.slice(0, 120)}"` };
  });
  await trial('Clicking test', `Open ${APP}/holla.html#play with the operator, then have the operator click the small round button labelled "Base" next to "VoiceDesign" (scroll first if it is not visible). Click only that button. Then have the checker say which of those three buttons is highlighted. Use only the operator and the checker.`, async () => {
    const on = await inPage('document.querySelector("#models .chip.on")?.textContent');
    return { ok: on === 'Base', why: `the highlighted button is "${on}"` };
  });
  ws.close();
} catch (e) {
  console.log('FAIL the test could not run:', e.message);
  failed++;
} finally {
  await close();
}
process.exit(failed ? 1 : 0);
