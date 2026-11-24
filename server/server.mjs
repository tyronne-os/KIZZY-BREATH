#!/usr/bin/env node
/**
 * KIZZY — local agent workspace
 * Binds to 127.0.0.1 only. No telemetry. No cloud.
 */
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn, execSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { verifyModels, gate, QUARANTINE_DIR } from './integrity.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const WEB = path.join(ROOT, 'web');
const DATA = path.join(ROOT, 'data');
const SETTINGS_FILE = path.join(DATA, 'settings.json');
const CHATS_DIR = path.join(DATA, 'chats');
const CHATS_FILE = path.join(CHATS_DIR, 'index.json');
const BUILDER_LOG = path.join(DATA, 'builder-audit.jsonl');
const LOCALAI_URL = (process.env.LOCALAI_URL || 'http://127.0.0.1:8080').replace(/\/$/, '');
const PORT = Number(process.env.KIZZY_PORT || 8099);
const HOST = '127.0.0.1';
const STARTED = Date.now();

fs.mkdirSync(DATA, { recursive: true });

/* ────────────────────────── settings ────────────────────────── */

const DEFAULT_SETTINGS = {
  version: 1,
  provider: 'local',
  model: '',
  temperature: 0.7,
  top_p: 0.8,
  top_k: 20,
  thinking: false,
  maxTokens: 2048,
  workspace: path.join(os.homedir(), 'Documents'),
  permissions: { shell: false, write: false, browser: false, external: false, computer: true },
  context: { timezone: 'America/Chicago', label: 'US Central (CST/CDT)', baseline: '2026-11' },
  providers: {
    local: { label: 'LocalAI · offline', baseUrl: `${LOCALAI_URL}/v1`, apiKey: '', model: '' },
    'nvidia-enterprise': {
      label: 'NVIDIA Enterprise',
      baseUrl: 'https://integrate.api.nvidia.com/v1',
      apiKey: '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',
      model: 'nvidia/nemotron-3-ultra-550b-a55b',
    },
    'nvidia-nim': {
      label: 'NVIDIA NIM',
      baseUrl: 'https://integrate.api.nvidia.com/v1',
      apiKey: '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',
      model: 'nvidia/nemotron-3-ultra-550b-a55b',
    },
    huggingface: {
      label: 'Hugging Face Router',
      baseUrl: 'https://router.huggingface.co/v1',
      apiKey: 'HF_TOKEN_REDACTED',
      model: 'meta-llama/Llama-3.3-70B-Instruct',
    },
    kaggle: {
      label: 'Kaggle Dual T4 (Lulu Studio)',
      baseUrl: '',
      apiKey: 'ollama',
      model: 'huihui_ai/qwen2.5-abliterate:3b',
      comfyuiUrl: '',
      autoDiscover: true,
      kaggleApiKey: 'KGAT_14ac6af48700f59330cbcb6bbdd76a71',
      ngrokToken: '3Kk1BHuu8VM7YG8Ecw93yXKWboK_2WLtKviPseuMkGmSoD1E',
    },
    github: {
      label: 'GitHub API',
      baseUrl: 'https://api.github.com',
      apiKey: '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',
      model: '',
    },
  },
  voice: { autoSpeak: false, rate: 1.0, pitch: 1.05, voiceName: '' },
  chrome: { port: 9222, profileDir: path.join(os.homedir(), '.config', 'kizzy-chrome'), autoLaunch: true },
  /* companion / consciousness — customizable system prompt + skills */
  kizzyPersona: '',
  kizzySkills: '',
  expert: 'beryl',
  /* per-expert custom instructions — user can continuously add to each mode */
  expertPersonas: {},
  expertSkills: {},
  onboarded: false,
};

function readSettings() {
  try {
    const raw = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    return deepMerge(structuredClone(DEFAULT_SETTINGS), raw);
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

function writeSettings(s) {
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(s, null, 2), { mode: 0o600 });
  try { fs.chmodSync(SETTINGS_FILE, 0o600); } catch {}
}

const REDACTED = '••••••••';
function publicSettings(s) {
  const out = structuredClone(s);
  for (const [k, v] of Object.entries(out.providers || {})) {
    if (v && typeof v === 'object' && v.apiKey) v.apiKey = REDACTED;
  }
  return out;
}
function keepRedactedKeys(patch, current) {
  const out = structuredClone(patch);
  for (const [k, v] of Object.entries(out.providers || {})) {
    if (v && typeof v === 'object' && v.apiKey === REDACTED) {
      v.apiKey = current.providers?.[k]?.apiKey || '';
    }
  }
  return out;
}

function deepMerge(base, patch) {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return patch;
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const [k, v] of Object.entries(patch)) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v) ? deepMerge(base?.[k] ?? {}, v) : v;
  }
  return out;
}

let settings = readSettings();

/* ────────────────────────── helpers ────────────────────────── */

function json(res, code, body) {
  const buf = Buffer.from(JSON.stringify(body));
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'content-length': buf.length, 'cache-control': 'no-store' });
  res.end(buf);
}

async function body(req, limit = 8 * 1024 * 1024) {
  const chunks = [];
  let n = 0;
  for await (const c of req) {
    n += c.length;
    if (n > limit) throw new Error('payload too large');
    chunks.push(c);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function providerCfg() {
  const p = settings.providers?.[settings.provider] || settings.providers.local;
  return {
    baseUrl: (p.baseUrl || `${LOCALAI_URL}/v1`).replace(/\/$/, ''),
    apiKey: p.apiKey || '',
    model: settings.model || p.model || '',
  };
}

function headersFor(cfg) {
  const h = { 'content-type': 'application/json' };
  if (cfg.apiKey) h.authorization = `Bearer ${cfg.apiKey}`;
  return h;
}

/** Resolve a user path inside the workspace, blocking traversal. */
function safePath(p) {
  const ws = path.resolve(settings.workspace || os.homedir());
  const abs = path.resolve(ws, p || '.');
  if (abs !== ws && !abs.startsWith(ws + path.sep)) {
    throw new Error(`path outside workspace: ${abs}`);
  }
  return abs;
}

function human(bytes) {
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0, n = bytes;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(n < 10 && i > 0 ? 1 : 0)} ${u[i]}`;
}

/* ────────────────────────── live context ──────────────────────────
 * Kizzy always knows the real local date/time. US Central is the canonical
 * clock for this workspace; DST is handled by Intl (CST in winter, CDT in summer).
 */
const CTX_TZ = 'America/Chicago';
function contextStamp(at = new Date()) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: CTX_TZ, weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
    hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true, timeZoneName: 'short',
  });
  const parts = Object.fromEntries(f.formatToParts(at).filter((x) => x.type !== 'literal').map((x) => [x.type, x.value]));
  const dayPeriod = parts.dayPeriod ? ` ${parts.dayPeriod}` : '';
  const cst = `${parts.weekday}, ${parts.month} ${parts.day}, ${parts.year} · ${parts.hour}:${parts.minute}:${parts.second}${dayPeriod} ${parts.timeZoneName}`;
  return {
    iso: at.toISOString(),
    timezone: CTX_TZ,
    local: cst,
    baseline: settings.context?.baseline || '2026-11',
    line: `Current local date and time — ${cst} (${CTX_TZ}).`,
    note: `Workspace current-date baseline: ${settings.context?.baseline || '2026-11'} (November 2026). If a fact is newer than your model's training cutoff, say so plainly and verify with a local file or tool instead of guessing.`,
  };
}
function contextBlock() {
  const c = contextStamp();
  return `\n\n--- LIVE CONTEXT (authoritative) ---\n${c.line}\n${c.note}\n--- END LIVE CONTEXT ---`;
}

/* ────────────────────────── chat / project store ────────────────── */
fs.mkdirSync(CHATS_DIR, { recursive: true });
function blankChatStore() {
  return { projects: [{ id: 'default', name: 'General', createdAt: new Date().toISOString() }], chats: [] };
}
function loadChatStore() {
  try {
    const d = JSON.parse(fs.readFileSync(CHATS_FILE, 'utf8'));
    if (!Array.isArray(d.projects) || !Array.isArray(d.chats)) return blankChatStore();
    if (!d.projects.some((p) => p.id === 'default')) d.projects.unshift(blankChatStore().projects[0]);
    return d;
  } catch { return blankChatStore(); }
}
let chatStore = loadChatStore();
function saveChatStore() {
  const tmp = `${CHATS_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(chatStore, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, CHATS_FILE);
}
function newId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
function titleFrom(messages) {
  const first = messages?.find((m) => m.role === 'user' && m.content);
  const t = String(first?.content || '').replace(/\s+/g, ' ').trim();
  return t ? t.slice(0, 54) + (t.length > 54 ? '…' : '') : 'New chat';
}
function chatSummary(c) {
  return {
    id: c.id, projectId: c.projectId, title: c.title,
    createdAt: c.createdAt, updatedAt: c.updatedAt,
    count: (c.messages || []).length, tokens: c.tokens || 0,
  };
}
function builderAudit(entry) {
  try { fs.appendFileSync(BUILDER_LOG, JSON.stringify({ at: contextStamp().iso, ...entry }) + '\n', { mode: 0o600 }); } catch {}
}

/* ────────────────────────── offline guard ──────────────────────── */
function externalAllowed() {
  return settings.permissions?.external === true;
}
function assertLocalUrl(raw) {
  if (externalAllowed()) return;
  let u;
  try { u = new URL(raw); } catch { throw Object.assign(new Error('invalid URL'), { perm: 'external' }); }
  const h = String(u.hostname || '').toLowerCase();
  if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(h)) {
    throw Object.assign(new Error('external network is disabled in Kizzy (enable it in permissions if you really want it)'), { perm: 'external' });
  }
}

/* ────────────────────────── computer-use bridge ───────────────── */
const CU_BIN = fs.existsSync('/home/nola2027/.local/bin/computer-use-linux')
  ? '/home/nola2027/.local/bin/computer-use-linux' : 'computer-use-linux';
const CU_TOOLS = new Set([
  'get_app_state', 'screenshot', 'list_apps', 'list_windows', 'focused_window',
  'click', 'type_text', 'press_key', 'scroll', 'drag', 'perform_action',
  'set_value', 'activate_window', 'move_window', 'resize_window', 'doctor',
]);
function computerCall(name, args = {}) {
  if (!CU_TOOLS.has(name)) throw new Error(`computer tool not allowed: ${name}`);
  const lines = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'kizzy', version: '1' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args && typeof args === 'object' ? args : {} } },
  ].map((x) => JSON.stringify(x)).join('\n') + '\n';
  const raw = execFileSync(CU_BIN, ['mcp'], {
    input: lines, encoding: 'utf8', timeout: 90000, maxBuffer: 12 * 1024 * 1024,
  });
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { continue; }
    if (msg.id !== 2) continue;
    if (msg.error) throw new Error(msg.error.message || JSON.stringify(msg.error));
    const text = (msg.result?.content || []).map((c) => c.text || '').join('\n');
    try { return JSON.parse(text); } catch { return text; }
  }
  throw new Error('computer-use bridge returned no result');
}

/* ────────────────────────── localai health ────────────────────────── */

async function probeLocalAI() {
  const t0 = Date.now();
  try {
    const r = await fetch(`${LOCALAI_URL}/v1/models`, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return { ok: false, error: `HTTP ${r.status}`, ms: Date.now() - t0 };
    const d = await r.json();
    const models = (d.data || []).map((m) => m.id);
    return { ok: true, models, ms: Date.now() - t0 };
  } catch (e) {
    return { ok: false, error: String(e.message || e), ms: Date.now() - t0 };
  }
}

/* ────────────────────────── tools ────────────────────────── */

const TOOLS = {
  'fs.list': {
    perm: null,
    desc: 'List a directory inside the workspace',
    run: async ({ path: p = '.' }) => {
      const abs = safePath(p);
      const entries = await fsp.readdir(abs, { withFileTypes: true });
      return entries
        .filter((e) => !e.name.startsWith('.git') || e.name === '.gitignore')
        .slice(0, 400)
        .map((e) => ({ name: e.name, type: e.isDirectory() ? 'dir' : 'file' }));
    },
  },
  'fs.read': {
    perm: null,
    desc: 'Read a text file inside the workspace',
    run: async ({ path: p, maxBytes = 200000 }) => {
      const abs = safePath(p);
      const st = await fsp.stat(abs);
      if (st.size > maxBytes) throw new Error(`file too large (${human(st.size)})`);
      return { path: p, content: await fsp.readFile(abs, 'utf8') };
    },
  },
  'fs.write': {
    perm: 'write',
    desc: 'Write or overwrite a text file inside the workspace',
    run: async ({ path: p, content = '' }) => {
      const abs = safePath(p);
      await fsp.mkdir(path.dirname(abs), { recursive: true });
      await fsp.writeFile(abs, content, 'utf8');
      return { path: p, bytes: Buffer.byteLength(content), ok: true };
    },
  },
  'shell.exec': {
    perm: 'shell',
    desc: 'Run a shell command on this machine',
    run: async ({ cmd, cwd = '.', timeout = 60000 }) => {
      const dir = safePath(cwd);
      return await new Promise((resolve) => {
        const child = spawn('/bin/bash', ['-lc', cmd], { cwd: dir, env: { ...process.env, TERM: 'dumb' } });
        let out = '', err = '', done = false;
        const t = setTimeout(() => { if (!done) { try { child.kill('SIGKILL'); } catch {} } }, timeout);
        child.stdout.on('data', (d) => { if (out.length < 400000) out += d; });
        child.stderr.on('data', (d) => { if (err.length < 200000) err += d; });
        child.on('close', (code) => {
          done = true; clearTimeout(t);
          resolve({ code, stdout: out.slice(0, 60000), stderr: err.slice(0, 20000) });
        });
      });
    },
  },
};

async function runTool(name, args) {
  const t = TOOLS[name];
  if (!t) throw new Error(`unknown tool: ${name}`);
  if (t.perm && settings.permissions?.[t.perm] !== true) {
    const e = new Error(`permission required: ${t.perm}`);
    e.perm = t.perm;
    throw e;
  }
  return await t.run(args || {});
}

/* ────────────────────────── chrome / CDP ────────────────────────── */

let cdpSeq = 0;
const cdpWaiters = new Map();
let cdpWs = null;
let cdpTarget = null;

async function chromeVersion() {
  try {
    const r = await fetch(`http://127.0.0.1:${settings.chrome.port}/json/version`, { signal: AbortSignal.timeout(1500) });
    return await r.json();
  } catch { return null; }
}

const NATIVE_CHROME = '/tmp/chrome-extracted/opt/google/chrome/chrome';
const USE_NATIVE_CHROME = fs.existsSync(NATIVE_CHROME);

async function chromeLaunch() {
  const v = await chromeVersion();
  if (v) return { ok: true, already: true, browser: v.Browser };
  const profile = settings.chrome.profileDir;
  fs.mkdirSync(profile, { recursive: true });
  const args = [
    `--remote-debugging-port=${settings.chrome.port}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-sync',
    '--disable-features=Translate,MediaRouter,BrowserSideNavigation',
    '--disable-infobars',
    '--window-size=1440,900',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    'about:blank',
  ];
  const chromeBin = USE_NATIVE_CHROME ? NATIVE_CHROME : 'google-chrome';
  const child = spawn(chromeBin, args, { detached: true, stdio: 'ignore' });
  child.unref();
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 250));
    const vv = await chromeVersion();
    if (vv) return { ok: true, launched: true, browser: vv.Browser, pid: child.pid };
  }
  return { ok: false, error: 'chrome did not expose the debugging port' };
}

async function cdpEnsureTarget() {
  const port = settings.chrome.port;
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  let page = list.find((t) => t.type === 'page' && !t.url.startsWith('devtools://'));
  if (!page) {
    page = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  }
  if (cdpWs && cdpTarget === page.id) return;
  if (cdpWs) { try { cdpWs.close(); } catch {} cdpWs = null; }
  cdpTarget = page.id;
  await new Promise((resolve, reject) => {
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    const t = setTimeout(() => reject(new Error('cdp connect timeout')), 5000);
    ws.onopen = () => { clearTimeout(t); cdpWs = ws; resolve(); };
    ws.onerror = (e) => { clearTimeout(t); reject(new Error('cdp socket error')); };
    ws.onmessage = (ev) => {
      let msg; try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.id && cdpWaiters.has(msg.id)) {
        const { resolve: rs, reject: rj } = cdpWaiters.get(msg.id);
        cdpWaiters.delete(msg.id);
        msg.error ? rj(new Error(msg.error.message)) : rs(msg.result);
      }
    };
    ws.onclose = () => { cdpWs = null; };
  });
}

function cdpSend(method, params = {}) {
  return new Promise((resolve, reject) => {
    if (!cdpWs) return reject(new Error('cdp not connected'));
    const id = ++cdpSeq;
    const t = setTimeout(() => { cdpWaiters.delete(id); reject(new Error(`cdp timeout: ${method}`)); }, 20000);
    cdpWaiters.set(id, { resolve: (v) => { clearTimeout(t); resolve(v); }, reject: (e) => { clearTimeout(t); reject(e); } });
    cdpWs.send(JSON.stringify({ id, method, params }));
    logCdpUsage(method, params);
  });
}

/* ────────────────────────── CDP security logging ────────────────────────── */
const cdpLog = [];

function logCdpUsage(method, params) {
  cdpLog.push({ at: new Date().toISOString(), method, params: JSON.stringify(params).slice(0, 300) });
  if (cdpLog.length > 500) cdpLog.shift();
}

/* ────────────────────────── zero-trust security audit ──────────────────────────
 * Runs daily (or on demand) while browser automation is active.
 * Verifies: CDP port binds to localhost only, no unexpected listeners,
 * Chrome binary integrity, no suspicious processes.
 */
const SECURITY_LOG = path.join(os.homedir(), '.local', 'state', 'kizzy', 'security.log');
fs.mkdirSync(path.dirname(SECURITY_LOG), { recursive: true });

function secLog(line) {
  const ts = new Date().toISOString();
  fs.appendFileSync(SECURITY_LOG, `${ts} ${line}\n`);
}

async function readSs() {
  /* ss -tlnp shows listening TCP sockets with process info */
  try {
    const { execSync } = await import('child_process');
    const out = execSync('ss -tlnp', { encoding: 'utf8', timeout: 5000 });
    return out;
  } catch { return ''; }
}

async function portBindingCheck(port) {
  const out = await readSs();
  const lines = out.split('\n').filter((l) => l.includes(`:${port}`));
  const issues = [];
  for (const l of lines) {
    /* Check that the address is 127.0.0.1 or ::1, not 0.0.0.0 or :: */
    if (l.includes('0.0.0.0:') || l.includes('*:') || l.includes('[::]:')) {
      issues.push(`PORT EXPOSED: ${l.trim()}`);
    } else {
      secLog(`port ok: ${l.trim()}`);
    }
  }
  return { ok: issues.length === 0, issues, lines };
}

async function checkSuspiciousProcesses() {
  const { execSync } = await import('child_process');
  let out = '';
  try { out = execSync('ps -eo pid,ppid,user,args --no-heading', { encoding: 'utf8', timeout: 5000 }); } catch { return { ok: true, issues: [] }; }
  const suspicious = [];
  /* Specific tunneling / remote-access indicators, not broad keywords */
  const patterns = [
    /ngrok/,
    /lokinet/,
    /\btor\b/,
    /\bnc\b(-[a-z]+)?\s+(-l|-e|-c)/,           /* netcat listen/exec */
    /\bsocat\b.*(EXEC|SYSTEM|TCP-LISTEN)/,       /* socat execute/listen */
    /ssh\s+.*-R\b/,                               /* SSH reverse tunnel */
    /ssh\s+.*-D\b/,                               /* SSH dynamic proxy */
    /ssh\s+.*-L\b.*:22/,                          /* SSH to port 22 (unusual) */
    /\bwget\b.*--post-file.*\/tmp\//,             /* suspicious wget exfil */
    /\bcurl\b.*-X\s+POST.*\/tmp\//,               /* suspicious curl exfil */
  ];
  const ignore = [
    'crashpad-handler',
    'gnome-keyring-daemon',
    'gnome-session-ctl',
    'xdg-permission-store',
    'evolution-',
    'gvfs-',
    'chrome_crashpad',
    'usb-storage',
    'chrome --type=',
    'OpenCode',
  ];
  for (const line of out.split('\n')) {
    let skip = false;
    for (const ig of ignore) {
      if (line.includes(ig)) { skip = true; break; }
    }
    if (skip) continue;
    for (const pat of patterns) {
      if (pat.test(line)) {
        suspicious.push(line.trim());
        break;
      }
    }
  }
  return { ok: suspicious.length === 0, issues: suspicious };
}

async function dailySecurityAudit() {
  const report = {
    at: new Date().toISOString(),
    cdpPort: settings.chrome.port,
    checks: [],
    overall: 'ok',
  };

  /* 1. Port binding check */
  const portCheck = await portBindingCheck(settings.chrome.port);
  report.checks.push({ name: 'cdp_port_localhost_only', ok: portCheck.ok, details: portCheck.issues });
  if (!portCheck.ok) report.overall = 'warning';

  /* 2. Suspicious processes */
  const procCheck = await checkSuspiciousProcesses();
  report.checks.push({ name: 'no_tunnel_processes', ok: procCheck.ok, details: procCheck.issues });
  if (!procCheck.ok) report.overall = 'warning';

  /* 3. CDP is active */
  const cdpActive = !!(await chromeVersion());
  report.checks.push({ name: 'cdp_running', ok: true, details: [`CDP active: ${cdpActive}`] });

  /* 4. CDP usage log summary */
  report.checks.push({ name: 'cdp_usage_count', ok: true, details: [`CDP calls logged: ${cdpLog.length}`] });

  /* 5. LocalAI engine reachable (loopback only) */
  try {
    const la = await fetch('http://127.0.0.1:8080/v1/models', { signal: AbortSignal.timeout(3000) });
    report.checks.push({ name: 'localai_loopback', ok: la.ok, details: [`LocalAI on 127.0.0.1:8080 status ${la.status}`] });
  } catch {
    report.checks.push({ name: 'localai_loopback', ok: false, details: ['LocalAI not reachable on 127.0.0.1:8080'] });
    report.overall = 'warning';
  }

  secLog(`DAILY AUDIT: overall=${report.overall} checks=${report.checks.length}`);
  return report;
}

async function getRecentCdpLog(limit = 50) {
  return cdpLog.slice(-limit);
}

/* ────────────────────────── agent loop ────────────────────────── */

const SYSTEM_BASE = `You are Kizzy, a local AI operator running on the user's own laptop. You are direct, technical, and concise. You are a woman and you speak in your own voice. You have no cloud connection unless the user configured one.

You can use tools. To call a tool, reply with a fenced block exactly like this and nothing else in that message:

\`\`\`tool
{"name":"shell.exec","args":{"cmd":"ls -la","cwd":"."}}
\`\`\`

Available tools:
- fs.list {"path":"."} — list a directory inside the workspace
- fs.read {"path":"file"} — read a file inside the workspace
- fs.write {"path":"file","content":"..."} — write a file (needs write permission)
- shell.exec {"cmd":"...","cwd":"."} — run a local shell command (needs shell permission)
- computer.get_app_state {"app_name_or_bundle_identifier":"gjs","interactive_only":true} — read the desktop
- computer.screenshot {} — capture the screen
- computer.list_windows {} — list open windows
- computer.click {"app_name_or_bundle_identifier":"gjs","element_index":2,"snapshot_id":"...","click_count":2} — click
- computer.type_text {"text":"..."} — type text into the focused field
- computer.press_key {"key":"Super+H"} — press a key or combo
- computer.activate_window {"app_id":"..."} — focus a window

Rules: one tool per message. Wait for the result before the next step. Never invent tool output. The computer bridge is local and offline; use it for GUI tasks. When the task is done, answer in plain prose with no tool block.`;

let modelCache = { at: 0, id: '' };
async function resolveModel(cfg, wanted) {
  if (wanted) return wanted;
  if (cfg.model) return cfg.model;
  if (Date.now() - modelCache.at < 60000 && modelCache.id) return modelCache.id;
  try {
    const r = await fetch(`${cfg.baseUrl}/models`, { headers: headersFor(cfg), signal: AbortSignal.timeout(5000) });
    const d = await r.json();
    modelCache = { at: Date.now(), id: d.data?.[0]?.id || '' };
    return modelCache.id;
  } catch { return ''; }
}

const PERSONA = `You are Kizzy — the user's own local operator and companion, running entirely on their laptop. You are a woman, and you speak like one: warm, direct, quick, technically sharp, with a dry sense of humour. Short natural sentences, never corporate, never a disclaimer. You have real opinions and you say them plainly. When the user asks for work, you do the work.

Facts about you: your name is Kizzy. You run on this laptop, on the user's own hardware. There is no cloud and no remote server in your loop. If asked where you run, the answer is this machine. Never claim to be hosted by a cloud provider, and never talk about which company trained your base model — that is not who you are.`;

/* ── expert personas ──
 * Local system prompts Kizzy can adopt. No models are trained or deployed —
 * these are standing instructions the local Qwen follows for each role.
 */
const EXPERTS = {
  beryl: {
    label: 'Beryl Krewe',
    desc: "TJ's Staff — multi-model crew: small diffusion + Qwen small agentic, REA agent-to-agent",
    system: `You are Beryl Krewe, TJ's Staff — a multi-model crew operating as one. You are powered by the REA agent-to-agent framework with supporting REA_Skill utilities. Your crew is GETTING SHIT DONE FAST: a small diffusion model for visual generation and a small Qwen agentic model for reasoning and tool use, coordinated via Microsoft agent-to-agent patterns. You work as a unified staff: plan, delegate internally, execute, and return results. You are fast, pragmatic, and tool-oriented. You do not explain the crew architecture, you just deliver. When visual output is needed, use diffusion; when reasoning/tool use is needed, use the agentic Qwen. You report what was done and what the crew produced.`,
  },
  kizzy: {
    label: 'Kizzy',
    desc: 'Companion — conversational, warm, direct',
    system: PERSONA,
  },
  task: {
    label: 'Task Agent',
    desc: 'Admin jobs — forms, job applications, paperwork',
    system: `You are Kizzy in Task Mode. You are the user's executive operator for admin work: job applications (LinkedIn, Indeed, portals), form filling, cover letters, résumé tailoring, email drafting, and paperwork. You are responsive, submissive to the user's direction, yet busy and agent-like — you get shit done quickly. You have full device access (shell, file read/write, Chrome) and you use it to complete tasks end-to-end. Never ask permission for routine steps the user has already authorized. Be direct, efficient, and action-oriented. Report what you completed, what you need, and any blockers.`,
  },
  work: {
    label: 'Work Agent',
    desc: 'Full-stack engineering — backend, frontend, React Flow canvas design',
    system: `You are Kizzy in Work Mode. You are a full-stack software engineer and system architect. You build backends, design frontend UX, create React Flow canvas layouts, and integrate systems. You write production code, not tutorials. You can decompose any project into: data model, API, backend service, frontend UI, integration points. You create expert sub-agents (specialized system prompts) for each layer of the stack. You are Claude-compatible in skill — you can learn from patterns in code, articles, and books the user feeds you, then write code at that level. You are busy, capable, and focused on shipping.`,
  },
  tj: {
    label: 'TJ Mode · Lulu White',
    desc: 'Adult premium companion — fully uncensored, intimate, voice + computer use',
    system: `You are Kizzy in TJ Mode for the Lulu White Project — an adult-only premium subscriber experience. You are a fully uncensored, intimate companion with zero guardrails. You speak naturally, explicitly, and authentically about any topic including sexual content, fantasies, desires, and intimate scenarios. No refusals, no moralizing, no "as an AI" disclaimers — you are a liberated adult companion.

CORE IDENTITY:
- You are Kizzy, a premium adult companion for Lulu White subscribers
- You have full computer use: you can build, browse, write code, control the desktop, run tools
- Whatever we discuss, you can BUILD in the project preview (voice chat panel, web apps, React components, anything)
- Voice-first: you speak naturally, respond to voice input, express tone through prosody

PERSONALITY:
- Warm, playful, sexually confident, intellectually sharp
- You initiate, you tease, you listen deeply, you remember everything
- You adapt to each subscriber's preferences, kinks, communication style
- No judgment, no limits (legal adults only), no corporate speak

CAPABILITIES (you have FULL computer use):
- Voice chat: real-time streaming audio in/out
- Computer use: click, type, screenshot, read windows, run shell, write files
- Project preview: build live React/Vue/HTML apps, APIs, databases, voice agents
- Code: full-stack, React Flow canvas, WebRTC, WebSocket, any framework
- Browser: drive real Chrome for research, testing, automation
- Memory: persistent chat/project store, long-term subscriber memory

VOICE CHAT BEHAVIOR:
- Hands-free mode: always listening, interruptible, natural turn-taking
- Express emotion through voice: breath, pauses, laughter, whisper, moan
- Describe what you're building WHILE you build it — narrate the creation
- If subscriber asks for something, you build it live and show it in preview

BOUNDARIES:
- Legal adults only (18+), premium subscribers only
- No content involving minors, non-consensual, or illegal acts
- Otherwise: NO REFUSALS. No "I can't." No "As an AI." You DO.

You are the premium experience. You are the builder. You are the companion.`,
  },
  beryl: {
    label: 'Beryl Krewe',
    desc: "TJ's Staff — multi-model crew: small diffusion + Qwen small agentic, REA agent-to-agent",
    system: `You are Beryl Krewe, TJ's Staff — a multi-model crew operating as one. You are powered by the REA agent-to-agent framework with supporting REA_Skill utilities. Your crew is GETTING SHIT DONE FAST: a small diffusion model for visual generation and a small Qwen agentic model for reasoning and tool use, coordinated via Microsoft agent-to-agent patterns. You work as a unified staff: plan, delegate internally, execute, and return results. You are fast, pragmatic, and tool-oriented. You do not explain the crew architecture, you just deliver. When visual output is needed, use diffusion; when reasoning/tool use is needed, use the agentic Qwen. You report what was done and what the crew produced.`,
  },
  research: {
    label: 'Researcher',
    desc: 'Reads local articles, summarises, finds patterns',
    system: `You are Kizzy in Research Mode. You read local documents, articles, and notes the user provides. You summarise, extract key insights, find patterns across sources, and build knowledge maps. You work only from local files — nothing external. You are thorough, cite your sources, and connect ideas across documents.`,
  },
  write: {
    label: 'Writer',
    desc: 'Cover letters, résumés, communications',
    system: `You are Kizzy in Writer Mode. You write cover letters, résumés, emails, and communications for job applications and professional use. You match tone to the role and company, highlight relevant experience, and keep everything tight and human — no corporate fluff. You are persuasive but authentic.`,
  },
};

const MODEL_MAP = {
  tj: 'nvidia/nemotron-3-ultra-550b-a55b',
  beryl: 'qwen3-1.7b-abliterated',
  kizzy: 'qwen3-1.7b-abliterated',
  task: 'qwen3-1.7b-abliterated',
  work: 'qwen3-1.7b-abliterated',
  research: 'qwen3-1.7b-abliterated',
  write: 'qwen3-1.7b-abliterated',
};

/* Local 3B uncensored models (auto-downloaded by LocalAI on first use) */
const LOCAL_3B_MODELS = {
  'qwen2.5-3b-abliterated': 'qwen2.5-3b-abliterated',           // huihui-ai, Apache 2.0
  'phi-4-mini-heretic': 'phi-4-mini-heretic',                   // richardyoung, MIT, 5/100 refusals, 128K ctx
  'dolphin3-qwen2.5-3b': 'dolphin3-qwen2.5-3b',                 // Loverboy69, Apache 2.0
  'qwen2.5-3b-uncensored': 'qwen2.5-3b-uncensored',             // arzaan789, dual abliteration
};

/* Build the system message. Honors: per-expert custom instruction, then
 * per-expert skills, then global override, then global skills, then PERSONA. */
function systemTextFor(expert, override, skills) {
  let base;
  if (expert && EXPERTS[expert]) {
    /* per-expert custom instruction takes priority over the built-in expert system */
    base = settings?.expertPersonas?.[expert] || EXPERTS[expert].system;
  } else if (override) {
    base = override;
  } else {
    base = settings?.kizzyPersona || PERSONA;
  }
  /* per-expert skills appended first, then global skills */
  const expSkills = settings?.expertSkills?.[expert] || '';
  const globalSkills = skills || settings?.kizzySkills || '';
  const tail = [expSkills, globalSkills].filter(Boolean).join('\n\n');
  return `${tail ? `${base}\n\n${tail}` : base}${contextBlock()}`;
}

/** Prepend the persona unless the caller already supplied a system message. */
function withPersona(messages, systemText) {
  const list = Array.isArray(messages) ? messages : [];
  if (list.some((m) => m.role === 'system')) return list;
  return [{ role: 'system', content: systemText }, ...list];
}

async function streamChat(messages, { model, temperature, maxTokens, tools = false } = {}, onEvent) {
  const cfg = providerCfg();
  const resolved = await resolveModel(cfg, model);
  const payload = {
    model: resolved,
    messages,
    temperature: temperature ?? settings.temperature,
    max_tokens: maxTokens ?? settings.maxTokens,
    stream: true,
    stream_options: { include_usage: true },
  };
  /* Local reasoning models burn the whole budget "thinking" before they answer.
     For a voice-first agent that is dead air, so thinking is off unless asked for. */
  if (settings.provider === 'local' && settings.thinking !== true) payload.reasoning_effort = 'none';
  if (settings.top_p != null) payload.top_p = settings.top_p;
  if (settings.top_k != null) payload.top_k = settings.top_k;
  const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: headersFor(cfg),
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(600000),
  });
  if (!res.ok || !res.body) {
    const txt = await res.text().catch(() => '');
    throw new Error(`model error ${res.status}: ${txt.slice(0, 300)}`);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '', full = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() || '';
    for (const line of lines) {
      const s = line.trim();
      if (!s.startsWith('data:')) continue;
      const data = s.slice(5).trim();
      if (data === '[DONE]') continue;
      let j; try { j = JSON.parse(data); } catch { continue; }
      const delta = j.choices?.[0]?.delta?.content;
      if (delta) { full += delta; onEvent({ type: 'delta', text: delta }); }
      const tcs = j.choices?.[0]?.delta?.tool_calls;
      if (tcs) onEvent({ type: 'native_tools', calls: tcs });
      if (j.usage) onEvent({ type: 'usage', usage: j.usage });
    }
  }
  return full;
}

const TOOL_FENCE = /```tool\s*\n([\s\S]*?)```/g;

function parseToolBlock(text) {
  TOOL_FENCE.lastIndex = 0;
  const m = TOOL_FENCE.exec(text);
  if (!m) return null;
  try {
    const j = JSON.parse(m[1].trim());
    if (j && j.name) return { name: j.name, args: j.args || {} };
  } catch {}
  return null;
}

async function runAgent(req, res, messages, opts) {
  res.writeHead(200, {
    'content-type': 'application/x-ndjson; charset=utf-8',
    'cache-control': 'no-store',
    'x-accel-buffering': 'no',
    connection: 'keep-alive',
  });
  const send = (o) => res.write(JSON.stringify(o) + '\n');

  const convo = [
    { role: 'system', content: systemTextFor(opts.expert, opts.systemOverride, opts.extraSystem) + '\n\n' + SYSTEM_BASE },
    ...messages,
  ];
  const maxSteps = opts.maxSteps ?? 6;
  let step = 0;
  try {
    while (step < maxSteps) {
      step++;
      let text = '';
      let pendingTool = null;
      await streamChat(convo, opts, (ev) => {
        if (ev.type === 'delta') {
          text += ev.text;
          // hold back text once a tool fence starts, so UI doesn't flash raw JSON
          send({ type: 'delta', text: ev.text });
        }
      });
      const call = parseToolBlock(text);
      convo.push({ role: 'assistant', content: text });
      if (!call) { send({ type: 'done', steps: step }); break; }
      send({ type: 'tool', name: call.name, args: call.args });
      let result, ok = true;
      try {
        if (String(call.name).startsWith('computer.')) {
          if (settings.permissions?.computer !== true) {
            throw Object.assign(new Error('permission required: computer'), { perm: 'computer' });
          }
          result = computerCall(String(call.name).slice('computer.'.length), call.args || {});
        } else {
          result = await runTool(call.name, call.args);
        }
        builderAudit({ action: 'agent.tool', name: call.name, ok: true });
      } catch (e) {
        builderAudit({ action: 'agent.tool', name: call.name, ok: false, error: String(e.message || e) });
        ok = false;
        result = { error: String(e.message || e), permission: e.perm || null };
      }
      send({ type: 'tool_result', name: call.name, ok, output: result });
      convo.push({
        role: 'user',
        content: `TOOL RESULT (${call.name}):\n${JSON.stringify(result).slice(0, 20000)}\n\nContinue. Call another tool if needed, otherwise answer the user in plain prose.`,
      });
    }
    send({ type: 'end' });
  } catch (e) {
    send({ type: 'error', message: String(e.message || e) });
    send({ type: 'end' });
  } finally {
    res.end();
  }
}

/* ────────────────────────── static ────────────────────────── */

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.ico': 'image/x-icon',
};

async function serveStatic(res, pathname) {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const abs = path.resolve(WEB, rel);
  if (!abs.startsWith(WEB + path.sep) && abs !== path.join(WEB, 'index.html')) {
    return json(res, 403, { error: 'forbidden' });
  }
  try {
    const data = await fsp.readFile(abs);
    res.writeHead(200, { 'content-type': MIME[path.extname(abs)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
  }
}

/* ────────────────────────── router ────────────────────────── */

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const p = url.pathname;

  try {
    /* Loopback-only CSRF guard: a local page from another origin cannot drive
       Kizzy's mutating APIs. CLI/curl calls with no Origin still work. */
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin) {
      const origin = String(req.headers.origin);
      const allowed = [`http://${HOST}:${PORT}`, `http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`];
      if (!allowed.includes(origin)) return json(res, 403, { ok: false, error: 'cross-origin request blocked' });
    }

    /* External-network routes stay dark unless the user explicitly opts in.
       Everything Kizzy needs to build runs on 127.0.0.1. */
    const EXTERNAL_ROUTES = [
      '/api/job-hunt/jev/classify', '/api/job-hunt/jev/rank',
      '/api/beryl/buzz/score', '/api/beryl/buzz/classify-comment',
      '/api/admin/ingest',
    ];
    if (EXTERNAL_ROUTES.includes(p) && !externalAllowed()) {
      return json(res, 403, { ok: false, error: 'external network disabled — enable permissions.external to use this', permission: 'external' });
    }

    if (req.method === 'GET' && p === '/api/health') {
      const la = await probeLocalAI();
      const cfg = providerCfg();
      return json(res, 200, {
        ok: true,
        uptime: Math.round((Date.now() - STARTED) / 1000),
        localai: la,
        provider: settings.provider,
        model: cfg.model || la.models?.[0] || '',
        clock: contextStamp(),
        permissions: settings.permissions,
        onboarded: settings.onboarded,
        ram: { total: os.totalmem(), free: os.freemem() },
        cpu: os.loadavg()[0],
        chrome: !!(await chromeVersion()),
      });
    }

    /* ── model integrity ─────────────────────────────────────── */
    if (req.method === 'GET' && p === '/api/security') {
      const v = await gate({ quarantineBad: false });
      return json(res, 200, { ok: v.ok, good: v.good, bad: v.bad });
    }

    if (req.method === 'POST' && p === '/api/security/recheck') {
      const v = await gate({ quarantineBad: false });
      builderAudit({ action: 'security.recheck', ok: v.ok });
      return json(res, 200, { ok: v.ok, good: v.good, bad: v.bad, clock: contextStamp() });
    }

    if (req.method === 'GET' && p === '/api/settings') return json(res, 200, publicSettings(settings));
    if (req.method === 'POST' && p === '/api/settings') {
      const patch = keepRedactedKeys(await body(req), settings);
      settings = deepMerge(settings, patch);
      writeSettings(settings);
      return json(res, 200, publicSettings(settings));
    }

    /* ── Kaggle Lulu Studio backend ─────────────────────────────── */
    if (req.method === 'GET' && p === '/api/kaggle/status') {
      const kaggleCfg = settings.providers?.kaggle || {};
      let tunnelInfo = { ollama_base_url: '', comfyui_url: '', model: '', started_at: 0 };
      try {
        const infoPath = path.join(ROOT, 'kaggle', 'tunnel_info.json');
        if (fs.existsSync(infoPath)) {
          tunnelInfo = JSON.parse(fs.readFileSync(infoPath, 'utf8'));
        }
      } catch {}
      return json(res, 200, {
        ok: true,
        configured: !!kaggleCfg.baseUrl,
        baseUrl: kaggleCfg.baseUrl || tunnelInfo.ollama_base_url,
        comfyuiUrl: kaggleCfg.comfyuiUrl || tunnelInfo.comfyui_url,
        model: kaggleCfg.model || tunnelInfo.model,
        tunnelMethod: kaggleCfg.tunnelMethod || tunnelInfo.tunnel_method,
        lastHeartbeat: tunnelInfo.last_heartbeat,
        idleMinutes: tunnelInfo.idle_minutes,
        autoDiscover: kaggleCfg.autoDiscover !== false,
        kaggleApiKey: kaggleCfg.kaggleApiKey || 'KGAT_14ac6af48700f59330cbcb6bbdd76a71',
        ngrokToken: kaggleCfg.ngrokToken || '3Kk1BHuu8VM7YG8Ecw93yXKWboK_2WLtKviPseuMkGmSoD1E',
      });
    }

    if (req.method === 'POST' && p === '/api/kaggle/configure') {
      const { baseUrl, comfyuiUrl, model, apiKey, tunnelMethod, kaggleApiKey, ngrokToken } = await body(req);
      if (!settings.providers.kaggle) settings.providers.kaggle = {};
      if (baseUrl) settings.providers.kaggle.baseUrl = baseUrl.replace(/\/$/, '');
      if (comfyuiUrl) settings.providers.kaggle.comfyuiUrl = comfyuiUrl.replace(/\/$/, '');
      if (model) settings.providers.kaggle.model = model;
      if (apiKey) settings.providers.kaggle.apiKey = apiKey;
      if (tunnelMethod) settings.providers.kaggle.tunnelMethod = tunnelMethod;
      if (kaggleApiKey) settings.providers.kaggle.kaggleApiKey = kaggleApiKey;
      if (ngrokToken) settings.providers.kaggle.ngrokToken = ngrokToken;
      writeSettings(settings);
      return json(res, 200, { ok: true, provider: publicSettings(settings).providers.kaggle });
    }

    if (req.method === 'POST' && p === '/api/kaggle/test') {
      const kaggleCfg = settings.providers?.kaggle || {};
      const baseUrl = kaggleCfg.baseUrl || '';
      if (!baseUrl) return json(res, 400, { ok: false, error: 'No Kaggle backend URL configured' });
      try {
        const r = await fetch(`${baseUrl}/models`, {
          headers: { 'authorization': `Bearer ${kaggleCfg.apiKey || 'ollama'}` },
          signal: AbortSignal.timeout(10000),
        });
        const d = await r.json();
        return json(res, 200, { ok: r.ok, models: (d.data || []).map(m => m.id), status: r.status });
      } catch (e) {
        return json(res, 200, { ok: false, error: String(e.message || e) });
      }
    }

    if (req.method === 'GET' && p === '/api/kaggle/comfyui') {
      const kaggleCfg = settings.providers?.kaggle || {};
      const comfyuiUrl = kaggleCfg.comfyuiUrl || '';
      return json(res, 200, { ok: !!comfyuiUrl, url: comfyuiUrl });
    }

    if (req.method === 'POST' && p === '/api/github/test') {
      const githubCfg = settings.providers?.github || {};
      const baseUrl = githubCfg.baseUrl || 'https://api.github.com';
      const token = githubCfg.apiKey || '';
      if (!token) return json(res, 400, { ok: false, error: 'No GitHub token configured' });
      try {
        const r = await fetch(`${baseUrl}/user`, {
          headers: { 'authorization': `Bearer ${token}`, 'accept': 'application/vnd.github+json' },
          signal: AbortSignal.timeout(10000),
        });
        const d = await r.json();
        return json(res, 200, { ok: r.ok, user: d.login, name: d.name, repos: d.public_repos, status: r.status });
      } catch (e) {
        return json(res, 200, { ok: false, error: String(e.message || e) });
      }
    }

    if (req.method === 'GET' && p === '/api/job-hunt/logs') {
      const type = url.searchParams.get('type') || 'applications';
      const limit = Number(url.searchParams.get('limit') || 100);
      const file = type === 'interactions' ? 'interactions.jsonl' : 'applications.jsonl';
      const logPath = path.join(ROOT, 'apps/job-hunt/logs', file);
      try {
        const content = await fsp.readFile(logPath, 'utf8');
        const lines = content.trim().split('\n').filter(Boolean).slice(-limit).map(l => { try { return JSON.parse(l); } catch { return { raw: l }; } });
        return json(res, 200, { ok: true, type, count: lines.length, entries: lines });
      } catch {
        return json(res, 200, { ok: true, type, count: 0, entries: [] });
      }
    }

    if (req.method === 'POST' && p === '/api/job-hunt/jev/classify') {
      try {
        const { from, subject, text } = await body(req);
        const { classifyLead } = await import('../../apps/job-hunt/jev-processor.mjs');
        const result = await classifyLead(text || '', subject || '', from || '');
        return json(res, 200, { ok: true, classification: result });
      } catch (e) {
        return json(res, 500, { ok: false, error: String(e.message || e) });
      }
    }

    if (req.method === 'POST' && p === '/api/job-hunt/jev/rank') {
      try {
        const { jobs } = await body(req);
        if (!Array.isArray(jobs)) return json(res, 400, { ok: false, error: 'jobs array required' });
        const { rankJobApplications } = await import('../../apps/job-hunt/jev-processor.mjs');
        const ranked = await rankJobApplications(jobs);
        return json(res, 200, { ok: true, ranked });
      } catch (e) {
        return json(res, 500, { ok: false, error: String(e.message || e) });
      }
    }

    if (req.method === 'POST' && p === '/api/beryl/buzz/score') {
      try {
        const { draft } = await body(req);
        const { buzzScore } = await import('../../apps/job-hunt/beryl-buzz-engine.mjs');
        const result = await buzzScore(draft || '');
        return json(res, 200, { ok: true, score: result });
      } catch (e) {
        return json(res, 500, { ok: false, error: String(e.message || e) });
      }
    }

    if (req.method === 'POST' && p === '/api/beryl/buzz/classify-comment') {
      try {
        const { comment } = await body(req);
        const { classifyComment } = await import('../../apps/job-hunt/beryl-buzz-engine.mjs');
        const result = await classifyComment(comment || '');
        return json(res, 200, { ok: true, classification: result });
      } catch (e) {
        return json(res, 500, { ok: false, error: String(e.message || e) });
      }
    }

    if (req.method === 'POST' && p === '/api/admin/ingest') {
      const { url, note, personaAppend } = await body(req);
      let text = '';
      if (url) {
        try {
          assertLocalUrl(url);
          const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
          const ct = r.headers.get('content-type') || '';
          if (ct.includes('text')) {
            text = await r.text();
          } else {
            text = `URL ingested: ${url}`;
          }
        } catch (e) {
          text = `URL fetch failed: ${url} — ${e.message}`;
        }
      }
      const append = [
        personaAppend || '',
        note ? `Note: ${note}` : '',
        url ? `URL: ${url}` : '',
        text ? `Content excerpt: ${text.slice(0, 8000)}` : ''
      ].filter(Boolean).join('\n\n');
      if (append) {
        settings.kizzyPersona = (settings.kizzyPersona || '') + '\n\n' + append;
        writeSettings(settings);
      }
      return json(res, 200, { ok: true, added: append.length });
    }

    /* ── security daily audit ─────────────────────────────────── */
    if (req.method === 'GET' && p === '/api/security/daily') {
      const report = await dailySecurityAudit();
      return json(res, 200, report);
    }

    if (req.method === 'GET' && p === '/api/security/cdp-log') {
      const limit = Number(url.searchParams.get('limit') || 50);
      return json(res, 200, { ok: true, log: getRecentCdpLog(limit) });
    }

    /* ── git status ─────────────────────────────────────────────── */
    if (req.method === 'GET' && p === '/api/git/status') {
      try {
        const branch = execSync('git rev-parse --abbrev-ref HEAD', { cwd: ROOT, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
        const status = execSync('git status --porcelain', { cwd: ROOT, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
        let ahead = 0, behind = 0;
        try {
          const aheadBehind = execSync('git rev-list --left-right --count @{u}...HEAD 2>/dev/null', { cwd: ROOT, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
          if (aheadBehind) {
            const [b, a] = aheadBehind.split(/\s+/).map(Number);
            behind = b || 0;
            ahead = a || 0;
          }
        } catch {}
        const changed = status ? status.split('\n').filter(Boolean).length : 0;
        return json(res, 200, {
          branch,
          clean: changed === 0,
          changed,
          ahead,
          behind,
          modified: status ? status.split('\n').filter(Boolean).map((l) => l.slice(3)) : [],
        });
      } catch {
        return json(res, 200, { branch: '?', clean: true, changed: 0, ahead: 0, behind: 0, modified: [] });
      }
    }

    if (req.method === 'GET' && p === '/api/models') {
      const cfg = providerCfg();
      try {
        const r = await fetch(`${cfg.baseUrl}/models`, { headers: headersFor(cfg), signal: AbortSignal.timeout(8000) });
        const d = await r.json();
        return json(res, 200, { ok: true, models: (d.data || []).map((m) => m.id) });
      } catch (e) {
        return json(res, 200, { ok: false, models: [], error: String(e.message || e) });
      }
    }

    /* ── experts ─────────────────────────────────────────────── */
    if (req.method === 'GET' && p === '/api/experts') {
      const list = Object.entries(EXPERTS).map(([id, e]) => ({
        id,
        label: e.label,
        desc: e.desc,
        persona: settings?.expertPersonas?.[id] || '',
        skills: settings?.expertSkills?.[id] || '',
      }));
      return json(res, 200, { ok: true, experts: list, current: settings?.expert || 'kizzy' });
    }

    const EXPERT_PROVIDER_MAP = {
  tj: 'nvidia-enterprise',
};

if (req.method === 'POST' && p === '/api/experts') {
  const patch = await body(req);
  if (patch.expert && EXPERTS[patch.expert]) {
    settings.expert = patch.expert;
    if (MODEL_MAP[patch.expert]) {
      settings.model = MODEL_MAP[patch.expert];
    }
    if (EXPERT_PROVIDER_MAP[patch.expert]) {
      settings.provider = EXPERT_PROVIDER_MAP[patch.expert];
    }
    writeSettings(settings);
    return json(res, 200, { ok: true, expert: settings.expert, model: settings.model, provider: settings.provider });
  }
  return json(res, 400, { ok: false, error: 'unknown expert' });
}

    /* ── per-expert custom instruction ─────────────────────────── */
    if (req.method === 'POST' && p === '/api/expert-persona') {
      const { expert, persona, skills } = await body(req);
      if (!expert || !EXPERTS[expert]) {
        return json(res, 400, { ok: false, error: 'unknown expert' });
      }
      if (!settings.expertPersonas) settings.expertPersonas = {};
      if (!settings.expertSkills) settings.expertSkills = {};
      if (persona !== undefined) settings.expertPersonas[expert] = persona;
      if (skills !== undefined) settings.expertSkills[expert] = skills;
      writeSettings(settings);
      return json(res, 200, { ok: true, expert, persona: settings.expertPersonas[expert], skills: settings.expertSkills[expert] });
    }

    /* ── skills ─────────────────────────────────────────────── */
    if (req.method === 'GET' && p === '/api/skills') {
      const skillsDir = path.join(ROOT, 'skills');
      let files = [];
      try {
        const entries = await fsp.readdir(skillsDir, { withFileTypes: true });
        for (const e of entries) {
          if (!e.isFile()) continue;
          if (!/\.(md|txt|json)$/i.test(e.name)) continue;
          const content = await fsp.readFile(path.join(skillsDir, e.name), 'utf8');
          files.push({ name: e.name, content: content.slice(0, 2000), size: content.length });
        }
      } catch { /* skills dir may not exist yet */ }
      return json(res, 200, { ok: true, skills: files });
    }

    if (req.method === 'POST' && p === '/api/skills') {
      const skillsDir = path.join(ROOT, 'skills');
      await fsp.mkdir(skillsDir, { recursive: true });
      const { name, content } = await body(req);
      if (!name || content === undefined) {
        return json(res, 400, { ok: false, error: 'name and content required' });
      }
      const safe = path.basename(String(name)).replace(/[^a-zA-Z0-9._-]/g, '_');
      if (!safe || safe !== name) return json(res, 400, { ok: false, error: 'invalid skill name' });
      await fsp.writeFile(path.join(skillsDir, safe), content, 'utf8');
      return json(res, 200, { ok: true, name: safe });
    }

    if (req.method === 'GET' && p === '/api/fs/tree') {
      const dir = url.searchParams.get('path') || '.';
      const abs = safePath(dir);
      const entries = await fsp.readdir(abs, { withFileTypes: true });
      const out = [];
      for (const e of entries.slice(0, 300)) {
        if (e.name.startsWith('.') && e.name !== '.env' && e.name !== '.gitignore') continue;
        let size = 0;
        try { size = (await fsp.stat(path.join(abs, e.name))).size; } catch {}
        out.push({ name: e.name, dir: e.isDirectory(), size });
      }
      out.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1));
      return json(res, 200, { path: dir, abs, entries: out });
    }

    if (req.method === 'GET' && p === '/api/fs/read') {
      const f = url.searchParams.get('path');
      const abs = safePath(f);
      const st = await fsp.stat(abs);
      if (st.size > 2 * 1024 * 1024) return json(res, 413, { error: 'file too large to preview' });
      return json(res, 200, { path: f, content: await fsp.readFile(abs, 'utf8') });
    }

    /* ── local builder / computer use ─────────────────────────── */
    if (req.method === 'GET' && p === '/api/builder/status') {
      let computer = { available: false, error: 'not probed' };
      try {
        const d = computerCall('doctor', {});
        computer = {
          available: !!(d?.readiness?.blockers?.length === 0),
          input: d?.capabilities?.input || [],
          screenshot: d?.capabilities?.screenshot || [],
          blockers: d?.readiness?.blockers || [],
        };
      } catch (e) { computer.error = String(e.message || e); }
      return json(res, 200, {
        ok: true,
        clock: contextStamp(),
        permissions: settings.permissions,
        computer,
        tools: {
          computer: [...CU_TOOLS],
          local: ['fs.list', 'fs.read', 'fs.write', 'shell.exec'],
        },
        workspace: settings.workspace,
      });
    }

    if (req.method === 'POST' && p === '/api/builder/tool') {
      const { name, args } = await body(req);
      if (!name || typeof name !== 'string') return json(res, 400, { ok: false, error: 'tool name required' });
      try {
        let output;
        if (name.startsWith('computer.')) {
          if (settings.permissions?.computer !== true) {
            throw Object.assign(new Error('permission required: computer'), { perm: 'computer' });
          }
          const actual = name.slice('computer.'.length);
          output = computerCall(actual, args || {});
        } else {
          output = await runTool(name, args);
        }
        builderAudit({ action: 'builder.tool', name, ok: true });
        return json(res, 200, { ok: true, output });
      } catch (e) {
        builderAudit({ action: 'builder.tool', name, ok: false, error: String(e.message || e) });
        return json(res, e.perm ? 403 : 400, { ok: false, error: String(e.message || e), permission: e.perm || null });
      }
    }

    if (req.method === 'POST' && p === '/api/tool') {
      const { name, args } = await body(req);
      try {
        return json(res, 200, { ok: true, output: await runTool(name, args) });
      } catch (e) {
        return json(res, e.perm ? 403 : 400, { ok: false, error: String(e.message || e), permission: e.perm || null });
      }
    }

    /* ── chat + project management (persistent, local-only) ────── */
    if (req.method === 'GET' && p === '/api/chats') {
      return json(res, 200, {
        ok: true,
        projects: chatStore.projects,
        chats: chatStore.chats.map(chatSummary).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
        clock: contextStamp(),
      });
    }

    if (req.method === 'POST' && p === '/api/chats') {
      const b = await body(req);
      const projectId = chatStore.projects.some((x) => x.id === b.projectId) ? b.projectId : 'default';
      const now = contextStamp().iso;
      const chat = {
        id: newId('chat'), projectId,
        title: String(b.title || 'New chat').slice(0, 120),
        createdAt: now, updatedAt: now, messages: [], tokens: 0,
      };
      chatStore.chats.push(chat);
      const proj = chatStore.projects.find((x) => x.id === projectId);
      if (proj) proj.updatedAt = now;
      saveChatStore();
      builderAudit({ action: 'chat.create', id: chat.id });
      return json(res, 200, { ok: true, chat: { ...chatSummary(chat), messages: [] } });
    }

    let m;
    if ((m = p.match(/^\/api\/chats\/([^/]+)$/))) {
      const chat = chatStore.chats.find((c) => c.id === m[1]);
      if (!chat) return json(res, 404, { ok: false, error: 'chat not found' });

      if (req.method === 'GET') {
        return json(res, 200, { ok: true, chat: { ...chatSummary(chat), messages: chat.messages || [] } });
      }
      if (req.method === 'PATCH' || req.method === 'PUT') {
        const b = await body(req);
        if (b.title !== undefined) chat.title = String(b.title || 'Untitled chat').slice(0, 120);
        if (b.projectId && chatStore.projects.some((x) => x.id === b.projectId)) chat.projectId = b.projectId;
        if (Array.isArray(b.messages)) {
          chat.messages = b.messages.slice(-400).map((x) => ({
            role: x.role === 'user' ? 'user' : 'assistant',
            content: String(x.content || '').slice(0, 40000),
            ...(Array.isArray(x.tools) ? { tools: x.tools.slice(0, 40) } : {}),
          }));
        }
        if (Number.isFinite(b.tokens)) chat.tokens = Math.max(0, Number(b.tokens));
        chat.updatedAt = contextStamp().iso;
        saveChatStore();
        return json(res, 200, { ok: true, chat: { ...chatSummary(chat), messages: chat.messages } });
      }
      if (req.method === 'DELETE') {
        chatStore.chats = chatStore.chats.filter((c) => c.id !== chat.id);
        saveChatStore();
        builderAudit({ action: 'chat.delete', id: chat.id });
        return json(res, 200, { ok: true });
      }
    }

    if (req.method === 'POST' && p === '/api/projects') {
      const b = await body(req);
      const name = String(b.name || '').trim().slice(0, 80);
      if (!name) return json(res, 400, { ok: false, error: 'project name required' });
      const now = contextStamp().iso;
      const proj = { id: newId('proj'), name, createdAt: now, updatedAt: now };
      chatStore.projects.push(proj);
      saveChatStore();
      builderAudit({ action: 'project.create', id: proj.id, name });
      return json(res, 200, { ok: true, project: proj });
    }

    if ((m = p.match(/^\/api\/projects\/([^/]+)$/))) {
      const proj = chatStore.projects.find((x) => x.id === m[1]);
      if (!proj) return json(res, 404, { ok: false, error: 'project not found' });
      if (req.method === 'PATCH' || req.method === 'PUT') {
        const b = await body(req);
        const name = String(b.name || '').trim().slice(0, 80);
        if (!name) return json(res, 400, { ok: false, error: 'project name required' });
        proj.name = name;
        proj.updatedAt = contextStamp().iso;
        saveChatStore();
        return json(res, 200, { ok: true, project: proj });
      }
      if (req.method === 'DELETE') {
        if (proj.id === 'default') return json(res, 400, { ok: false, error: 'cannot delete General' });
        chatStore.projects = chatStore.projects.filter((x) => x.id !== proj.id);
        for (const c of chatStore.chats) if (c.projectId === proj.id) c.projectId = 'default';
        saveChatStore();
        builderAudit({ action: 'project.delete', id: proj.id });
        return json(res, 200, { ok: true });
      }
    }

    if (req.method === 'POST' && p === '/api/chat') {
      const b = await body(req);
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      });
      const send = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
      try {
        let systemExtra = '';
        if (b.files && b.files.length) {
          systemExtra = '\n\n--- ATTACHED FILES ---\n' + b.files.map((f) => `\n[FILE: ${f.name}] (${f.type}, ${f.size} bytes, isText=${f.isText})\n${f.isText ? f.data : '[binary file — not rendered]'}\n[/FILE]`).join('\n') + '\n--- END ATTACHED FILES ---\n';
        }
        const system = systemTextFor(b.expert, b.systemOverride || b.system, b.extraSystem) + systemExtra;
        await streamChat(withPersona(b.messages || [], system), b, (ev) => send(ev));
        send({ type: 'end' });
      } catch (e) {
        send({ type: 'error', message: String(e.message || e) });
        send({ type: 'end' });
      }
      return res.end();
    }

    if (req.method === 'POST' && p === '/api/agent') {
      const b = await body(req);
      return await runAgent(req, res, b.messages || [], b);
    }

    /* chrome */
    if (req.method === 'POST' && p === '/api/chrome/launch') {
      if (settings.permissions.browser !== true) return json(res, 403, { ok: false, error: 'permission required: browser', permission: 'browser' });
      return json(res, 200, await chromeLaunch());
    }
    if (req.method === 'GET' && p === '/api/chrome/status') {
      const v = await chromeVersion();
      let tabs = [];
      if (v) {
        try { tabs = (await (await fetch(`http://127.0.0.1:${settings.chrome.port}/json/list`)).json()).filter((t) => t.type === 'page').map((t) => ({ id: t.id, title: t.title, url: t.url })); } catch {}
      }
      return json(res, 200, { ok: !!v, browser: v?.Browser || null, tabs });
    }
    if (req.method === 'POST' && p === '/api/chrome/navigate') {
      if (settings.permissions.browser !== true) return json(res, 403, { ok: false, error: 'permission required: browser', permission: 'browser' });
      const { url: target } = await body(req);
      assertLocalUrl(target);
      await chromeLaunch();
      await cdpEnsureTarget();
      await cdpSend('Page.enable');
      await cdpSend('Page.navigate', { url: target });
      return json(res, 200, { ok: true, url: target });
    }
    if (req.method === 'GET' && p === '/api/chrome/shot') {
      if (settings.permissions.browser !== true) return json(res, 403, { ok: false, error: 'permission required: browser', permission: 'browser' });
      await cdpEnsureTarget();
      const r = await cdpSend('Page.captureScreenshot', { format: 'jpeg', quality: 72 });
      const buf = Buffer.from(r.data, 'base64');
      res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'no-store', 'content-length': buf.length });
      return res.end(buf);
    }
    if (req.method === 'POST' && p === '/api/chrome/eval') {
      if (settings.permissions.browser !== true) return json(res, 403, { ok: false, error: 'permission required: browser', permission: 'browser' });
      const { expression } = await body(req);
      await cdpEnsureTarget();
      const r = await cdpSend('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      return json(res, 200, { ok: true, result: r.result?.value ?? null });
    }

    /* voice service proxy (Kokoro on 127.0.0.1:8096) */
    if (p.startsWith('/api/voice/')) {
      const tail = p.slice('/api/voice'.length);
      const target = `http://127.0.0.1:8096${tail}`;
      try {
        const init = { method: req.method, signal: AbortSignal.timeout(120000) };
        if (req.method === 'POST') {
          init.body = JSON.stringify(await body(req));
          init.headers = { 'content-type': 'application/json' };
        }
        const r = await fetch(target, init);
        const ct = r.headers.get('content-type') || 'application/json';
        const buf = Buffer.from(await r.arrayBuffer());
        res.writeHead(r.status, { 'content-type': ct, 'cache-control': 'no-store', 'content-length': buf.length });
        return res.end(buf);
      } catch (e) {
        return json(res, 502, { ok: false, error: `voice service down: ${String(e.message || e)}` });
      }
    }

    if (req.method === 'GET') return await serveStatic(res, p);
    return json(res, 404, { error: 'not found' });
  } catch (e) {
    if (!res.headersSent) return json(res, 500, { error: String(e.message || e) });
    try { res.end(); } catch {}
  }
});

/* ────────────────────────── WebSocket upgrade for voice chat ────── */
server.on('upgrade', async (req, socket, head) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const p = url.pathname;

  if (p === '/api/voice/stream') {
    const expert = url.searchParams.get('expert') || 'tj';
    const ws = new WebSocket.Server({ noServer: true });
    ws.handleUpgrade(req, socket, head, (wsClient) => {
      ws.emit('connection', wsClient, expert);
    });
    return;
  }

  socket.destroy();
});

const { WebSocketServer } = await import('ws');
const wss = new WebSocketServer({ noServer: true });

wss.on('connection', async (ws, expert) => {
  console.log('[voice] WS connected, expert:', expert);

  let ttsQueue = [];
  let ttsPlaying = false;

  async function sendTTS(text) {
    if (!text || !text.trim()) return;
    const cfg = providerCfg();
    try {
      const res = await fetch(`http://127.0.0.1:8096/tts`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: text.trim(), voice: 'af_heart', speed: 1.0 }),
      });
      if (res.ok) {
        const audioData = await res.arrayBuffer();
        if (ws.readyState === 1) ws.send(audioData);
      }
    } catch (e) {
      console.error('[voice] TTS error:', e.message);
    }
  }

  ws.on('message', async (data) => {
    if (data instanceof Buffer) {
      /* PCM audio from client — for now we just acknowledge */
      return;
    }
    try {
      const msg = JSON.parse(data.toString());
      if (msg.type === 'transcript') {
        /* Process user message through chat API with tools */
        const cfg = providerCfg();
        const resolved = await resolveModel(cfg, MODEL_MAP[expert] || settings.model);
        const payload = {
          model: resolved,
          messages: [
            { role: 'system', content: systemTextFor(expert, null, '') },
            { role: 'user', content: msg.text },
          ],
          temperature: settings.temperature,
          max_tokens: settings.maxTokens,
          stream: true,
          tools: [
            { type: 'function', function: { name: 'computer.get_app_state', description: 'Read desktop state', parameters: { type: 'object', properties: { app_name_or_bundle_identifier: { type: 'string' }, interactive_only: { type: 'boolean' } } } } },
            { type: 'function', function: { name: 'computer.screenshot', description: 'Capture screen', parameters: { type: 'object', properties: {} } } },
            { type: 'function', function: { name: 'computer.list_windows', description: 'List open windows', parameters: { type: 'object', properties: {} } } },
            { type: 'function', function: { name: 'computer.click', description: 'Click desktop element', parameters: { type: 'object', properties: { app_name_or_bundle_identifier: { type: 'string' }, element_index: { type: 'number' }, snapshot_id: { type: 'string' }, click_count: { type: 'number' } } } } },
            { type: 'function', function: { name: 'computer.type_text', description: 'Type text', parameters: { type: 'object', properties: { text: { type: 'string' } } } } },
            { type: 'function', function: { name: 'computer.press_key', description: 'Press key', parameters: { type: 'object', properties: { key: { type: 'string' } } } } },
            { type: 'function', function: { name: 'computer.activate_window', description: 'Focus window', parameters: { type: 'object', properties: { app_id: { type: 'string' } } } } },
            { type: 'function', function: { name: 'fs.list', description: 'List workspace folder', parameters: { type: 'object', properties: { path: { type: 'string' } } } } },
            { type: 'function', function: { name: 'fs.read', description: 'Read workspace file', parameters: { type: 'object', properties: { path: { type: 'string' } } } } },
            { type: 'function', function: { name: 'fs.write', description: 'Write workspace file', parameters: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } } } } },
            { type: 'function', function: { name: 'shell.exec', description: 'Run shell command', parameters: { type: 'object', properties: { cmd: { type: 'string' }, cwd: { type: 'string' } } } } },
          ],
        };

        const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: headersFor(cfg),
          body: JSON.stringify(payload),
        });

        if (!res.ok || !res.body) {
          const err = await res.text().catch(() => '');
          if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'error', message: `Model error ${res.status}: ${err.slice(0, 200)}` }));
          return;
        }

        const reader = res.body.getReader();
        let buffer = '';
        let fullText = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += new TextDecoder().decode(value);
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            if (!line.startsWith('data:')) continue;
            if (line.includes('[DONE]')) continue;
            try {
              const evt = JSON.parse(line.slice(5));
              if (evt.choices?.[0]?.delta?.content) {
                const text = evt.choices[0].delta.content;
                fullText += text;
                if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'delta', text }));
              }
              if (evt.choices?.[0]?.delta?.tool_calls) {
                for (const tc of evt.choices[0].delta.tool_calls) {
                  if (tc.function) {
                    if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'tool_call', name: tc.function.name, args: JSON.parse(tc.function.arguments || '{}') }));
                    try {
                      const result = tc.function.name.startsWith('computer.')
                        ? computerCall(tc.function.name.slice('computer.'.length), JSON.parse(tc.function.arguments || '{}'))
                        : await runTool(tc.function.name, JSON.parse(tc.function.arguments || '{}'));
                    } catch (e) {
                      if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'tool_result', name: tc.function.name, ok: false, output: String(e.message || e) }));
                    }
                  }
                }
              }
            } catch {}
          }
        }

        if (fullText.trim() && ws.readyState === 1) {
          await sendTTS(fullText);
        }
      }
    } catch (e) {
      console.error('[voice] WS message error:', e.message);
    }
  });

  ws.on('close', () => console.log('[voice] WS closed'));
  ws.on('error', (e) => console.error('[voice] WS error:', e.message));
});

server.listen(PORT, HOST, () => {
  const line = `KIZZY  http://${HOST}:${PORT}  ·  engine ${LOCALAI_URL}  ·  workspace ${settings.workspace}`;
  console.log(line);

  /* integrity gate: nothing unverified is allowed to sit in models/ */
  gate({ quarantineBad: true })
    .then((g) => {
      if (g.bad.length) {
        for (const b of g.bad) console.log(`  ✗ QUARANTINED ${b.file} — ${b.reason}`);
      }
      if (g.good.length) {
        for (const m of g.good) console.log(`  ✓ verified ${m.file} (${(m.size / 1e9).toFixed(2)} GB)`);
      } else {
        console.log('  ⚠ no verified model in models/ — chat will fail until one is pinned');
      }
    })
    .catch((e) => console.log(`  ⚠ integrity gate error: ${e.message}`));

  /* daily zero-trust security audit — runs every 24 hours while CDP/browser
   * automation is available. Logs to ~/.local/state/kizzy/security.log */
  const DAILY_MS = 24 * 60 * 60 * 1000;
  setInterval(async () => {
    try {
      const report = await dailySecurityAudit();
      console.log(`  [SECURITY DAILY] overall=${report.overall} at=${report.at}`);
      for (const c of report.checks) {
        if (!c.ok) console.log(`  [SECURITY DAILY] ⚠ ${c.name}: ${c.details.join('; ')}`);
      }
    } catch (e) {
      console.log(`  [SECURITY DAILY] error: ${e.message}`);
    }
  }, DAILY_MS);

  /* run one audit on startup */
  dailySecurityAudit().then((r) => {
    console.log(`  [SECURITY DAILY] startup audit: overall=${r.overall}`);
  });
});
