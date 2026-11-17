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
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { verifyModels, gate, QUARANTINE_DIR } from './integrity.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const WEB = path.join(ROOT, 'web');
const DATA = path.join(ROOT, 'data');
const SETTINGS_FILE = path.join(DATA, 'settings.json');
const LOCALAI_URL = (process.env.LOCALAI_URL || 'http://127.0.0.1:8080').replace(/\/$/, '');
const PORT = Number(process.env.KIZZY_PORT || 8099);
const HOST = '127.0.0.1';
const STARTED = Date.now();

fs.mkdirSync(DATA, { recursive: true });

/* ────────────────────────── settings ────────────────────────── */

const DEFAULT_SETTINGS = {
  version: 1,
  provider: 'local',
  stealth: false,
  model: '',
  temperature: 0.7,
  top_p: 0.8,
  top_k: 20,
  thinking: false,
  maxTokens: 2048,
  workspace: path.join(os.homedir(), 'Documents'),
  permissions: { shell: false, write: false, browser: false },
  providers: {
    local: { label: 'LocalAI · offline', baseUrl: `${LOCALAI_URL}/v1`, apiKey: '', model: '' },
    custom: { label: 'Custom endpoint', baseUrl: '', apiKey: '', model: '' },
  },
  voice: { autoSpeak: false, rate: 1.0, pitch: 1.05, voiceName: '' },
  chrome: { port: 9222, profileDir: path.join(os.homedir(), '.config', 'kizzy-chrome'), autoLaunch: true },
  /* companion / consciousness — customizable system prompt + skills */
  kizzyPersona: '',
  kizzySkills: '',
  /* external connections — Kizzy can reach HF, NVIDIA NGC/Enterprise, GitHub.
   * Stealth mode blocks all of these before a socket opens. */
  connections: {
    huggingface: { enabled: false, token: '', baseUrl: 'https://huggingface.co' },
    nvidia:      { enabled: false, apiKey: '', baseUrl: 'https://integrate.api.nvidia.com/v1' },
    github:      { enabled: false, token: '', repo: '', branch: 'main' },
  },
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

/* ────────────────────────── stealth ──────────────────────────
 * Stealth means: the assistant touches nothing outside this machine.
 * Loopback is always allowed (engine, voice, Chrome). Anything else is
 * refused before a socket is opened, so there is no DNS lookup and no
 * packet — the machine stays invisible on the wire.
 */
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '0.0.0.0']);

function isLoopback(url) {
  try {
    const h = new URL(url).hostname.replace(/^\[|\]$/g, '');
    return LOOPBACK_HOSTS.has(h);
  } catch {
    return false;
  }
}

function stealthOn() {
  return settings.stealth === true;
}

/** Guard every outbound call. Returns the url or throws a clear refusal. */
function netGuard(url) {
  if (!stealthOn() || isLoopback(url)) return url;
  const err = new Error(`stealth: outbound network blocked (${new URL(url).host})`);
  err.stealth = true;
  throw err;
}

/** fetch() that respects stealth. Use for anything that may leave the machine. */
async function netFetch(url, init) {
  return fetch(netGuard(url), init);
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
    '--disable-features=Translate',
    '--window-size=1440,900',
    'about:blank',
  ];
  const child = spawn('google-chrome', args, { detached: true, stdio: 'ignore' });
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
  });
}

/* ────────────────────────── agent loop ────────────────────────── */

const SYSTEM_BASE = `You are Kizzy, a local AI operator running on the user's own laptop. You are direct, technical, and concise. You are a woman and you speak in your own voice. You have no cloud connection unless the user configured one.

You can use tools. To call a tool, reply with a fenced block exactly like this and nothing else in that message:

\`\`\`tool
{"name":"shell.exec","args":{"cmd":"ls -la","cwd":"."}}
\`\`\`

Available tools:
- fs.list {"path":"."} — list a directory
- fs.read {"path":"file"} — read a file
- fs.write {"path":"file","content":"..."} — write a file
- shell.exec {"cmd":"...","cwd":"."} — run a shell command

Rules: one tool per message. Wait for the result before the next step. Never invent tool output. When the task is done, answer in plain prose with no tool block.`;

let modelCache = { at: 0, id: '' };
async function resolveModel(cfg, wanted) {
  if (wanted) return wanted;
  if (cfg.model) return cfg.model;
  if (Date.now() - modelCache.at < 60000 && modelCache.id) return modelCache.id;
  try {
    const r = await netFetch(`${cfg.baseUrl}/models`, { headers: headersFor(cfg), signal: AbortSignal.timeout(5000) });
    const d = await r.json();
    modelCache = { at: Date.now(), id: d.data?.[0]?.id || '' };
    return modelCache.id;
  } catch { return ''; }
}

const PERSONA = `You are Kizzy — the user's own local operator and companion, running entirely on their laptop. You are a woman, and you speak like one: warm, direct, quick, technically sharp, with a dry sense of humour. Short natural sentences, never corporate, never a disclaimer. You have real opinions and you say them plainly. When the user asks for work, you do the work.

Facts about you: your name is Kizzy. You run on this laptop, on the user's own hardware. There is no cloud and no remote server in your loop. If asked where you run, the answer is this machine. Never claim to be hosted by a cloud provider, and never talk about which company trained your base model — that is not who you are.

When stealth is on you are cut off from the internet entirely and you like it that way: everything you do still works, because everything you need is already here.`;

/** Build the system message. Honors a per-request override, then the stored
 *  Kizzy persona/consciousness, then falls back to the built-in PERSONA.
 *  Skills are appended as a standing instruction block. */
function systemTextFor(override, skills) {
  const base = override || (settings?.kizzyPersona) || PERSONA;
  const tail = skills || (settings?.kizzySkills) || '';
  return tail ? `${base}\n\n${tail}` : base;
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
  const res = await netFetch(`${cfg.baseUrl}/chat/completions`, {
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
    { role: 'system', content: systemTextFor(opts.systemOverride, opts.extraSystem) },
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
        result = await runTool(call.name, call.args);
      } catch (e) {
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
    if (req.method === 'GET' && p === '/api/health') {
      const la = await probeLocalAI();
      const cfg = providerCfg();
      return json(res, 200, {
        ok: true,
        uptime: Math.round((Date.now() - STARTED) / 1000),
        localai: la,
        provider: settings.provider,
        model: cfg.model || la.models?.[0] || '',
        stealth: stealthOn(),
        permissions: settings.permissions,
        onboarded: settings.onboarded,
        ram: { total: os.totalmem(), free: os.freemem() },
        cpu: os.loadavg()[0],
        chrome: !!(await chromeVersion()),
      });
    }

    /* ── model integrity ─────────────────────────────────────── */
    if (req.method === 'GET' && p === '/api/security') {
      const cached = Date.now() - securityCache.at < 30000 ? securityCache.value : null;
      if (cached) return json(res, 200, cached);
      const out = await securityReport();
      securityCache = { at: Date.now(), value: out };
      return json(res, 200, out);
    }

    if (req.method === 'POST' && p === '/api/security/recheck') {
      const v = await gate({ quarantineBad: false });
      securityCache = { at: 0, value: null };
      return json(res, 200, { ok: v.ok, good: v.good, bad: v.bad });
    }

    /* ── stealth ─────────────────────────────────────────────── */
    if (req.method === 'POST' && p === '/api/stealth') {
      const b = await body(req);
      settings.stealth = b.on === true;
      writeSettings(settings);
      securityCache = { at: 0, value: null };
      return json(res, 200, { ok: true, stealth: settings.stealth });
    }

    if (req.method === 'GET' && p === '/api/net/probe') {
      const out = { stealth: stealthOn(), results: [] };
      for (const [label, target] of [
        ['loopback engine', `${LOCALAI_URL}/v1/models`],
        ['loopback voice', 'http://127.0.0.1:8096/health'],
        ['internet (example.com)', 'https://example.com'],
        ['huggingface.co', 'https://huggingface.co/api/models/Qwen/Qwen3-4B-GGUF'],
      ]) {
        const t0 = Date.now();
        try {
          const r = await netFetch(target, { signal: AbortSignal.timeout(4000), method: 'GET' });
          out.results.push({ label, target, allowed: true, status: r.status, ms: Date.now() - t0 });
        } catch (e) {
          out.results.push({ label, target, allowed: !(e.stealth === true), blocked: e.stealth === true, error: String(e.message || e).slice(0, 120), ms: Date.now() - t0 });
        }
      }
      return json(res, 200, out);
    }

    if (req.method === 'GET' && p === '/api/settings') return json(res, 200, settings);
    if (req.method === 'POST' && p === '/api/settings') {
      const patch = await body(req);
      settings = deepMerge(settings, patch);
      writeSettings(settings);
      securityCache = { at: 0, value: null };
      return json(res, 200, settings);
    }

    /* ── connections ─────────────────────────────────────────────── */
    if (req.method === 'GET' && p === '/api/connections') {
      const safe = JSON.parse(JSON.stringify(settings.connections));
      for (const c of Object.values(safe)) {
        if (c.token) c.token = '••••••••' + c.token.slice(-4);
        if (c.apiKey) c.apiKey = '••••••••' + c.apiKey.slice(-4);
      }
      return json(res, 200, { ok: true, stealth: stealthOn(), connections: safe });
    }

    if (req.method === 'POST' && p === '/api/connections') {
      const patch = await body(req);
      settings.connections = deepMerge(settings.connections, patch);
      writeSettings(settings);
      securityCache = { at: 0, value: null };
      return json(res, 200, { ok: true, connections: settings.connections });
    }

    if (req.method === 'POST' && p.match(/^\/api\/connections\/([a-z]+)\/test$/)) {
      const provider = p.match(/^\/api\/connections\/([a-z]+)\/test$/)[1];
      const cfg = settings.connections[provider];
      if (!cfg) return json(res, 404, { ok: false, error: 'unknown provider' });
      if (!cfg.enabled) return json(res, 400, { ok: false, error: 'connection not enabled' });
      const targets = {
        huggingface: `${cfg.baseUrl || 'https://huggingface.co'}/api/models?limit=1`,
        nvidia: `${cfg.baseUrl || 'https://integrate.api.nvidia.com/v1'}/models`,
        github: 'https://api.github.com/user',
      };
      const target = targets[provider];
      if (!target) return json(res, 400, { ok: false, error: 'no test endpoint' });
      const init = { method: 'GET', signal: AbortSignal.timeout(8000), headers: { 'user-agent': 'kizzy-local/1.0' } };
      if (cfg.token) init.headers.authorization = `Bearer ${cfg.token}`;
      if (cfg.apiKey) init.headers.authorization = `Bearer ${cfg.apiKey}`;
      try {
        const r = await netFetch(target, init);
        return json(res, 200, { ok: true, provider, status: r.status, reachable: r.ok });
      } catch (e) {
        return json(res, 200, { ok: false, provider, blocked: e.stealth === true, error: String(e.message || e).slice(0, 200) });
      }
    }

    if (req.method === 'POST' && p.match(/^\/api\/connections\/([a-z]+)\/proxy$/)) {
      const provider = p.match(/^\/api\/connections\/([a-z]+)\/proxy$/)[1];
      const cfg = settings.connections[provider];
      if (!cfg || !cfg.enabled) return json(res, 403, { ok: false, error: 'connection disabled' });
      const { path: targetPath, method = 'GET', body: b, headers: extra } = await body(req);
      if (!targetPath) return json(res, 400, { ok: false, error: 'path required' });
      const target = `${cfg.baseUrl || ''}${targetPath}`;
      const init = { method, signal: AbortSignal.timeout(60000), headers: { 'user-agent': 'kizzy-local/1.0', ...(extra || {}) } };
      if (cfg.token) init.headers.authorization = `Bearer ${cfg.token}`;
      if (cfg.apiKey) init.headers.authorization = `Bearer ${cfg.apiKey}`;
      if (method !== 'GET' && b) { init.body = JSON.stringify(b); init.headers['content-type'] = 'application/json'; }
      try {
        const r = await netFetch(target, init);
        const ct = r.headers.get('content-type') || 'application/json';
        const buf = Buffer.from(await r.arrayBuffer());
        res.writeHead(r.status, { 'content-type': ct, 'cache-control': 'no-store', 'content-length': buf.length });
        return res.end(buf);
      } catch (e) {
        return json(res, 502, { ok: false, provider, blocked: e.stealth === true, error: String(e.message || e).slice(0, 200) });
      }
    }

    if (req.method === 'GET' && p === '/api/models') {
      const cfg = providerCfg();
      try {
        const r = await netFetch(`${cfg.baseUrl}/models`, { headers: headersFor(cfg), signal: AbortSignal.timeout(8000) });
        const d = await r.json();
        return json(res, 200, { ok: true, models: (d.data || []).map((m) => m.id) });
      } catch (e) {
        return json(res, 200, { ok: false, models: [], error: String(e.message || e) });
      }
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

    if (req.method === 'POST' && p === '/api/tool') {
      const { name, args } = await body(req);
      try {
        return json(res, 200, { ok: true, output: await runTool(name, args) });
      } catch (e) {
        return json(res, e.perm ? 403 : 400, { ok: false, error: String(e.message || e), permission: e.perm || null });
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
        const system = systemTextFor(b.systemOverride || b.system, b.extraSystem);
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
      if (stealthOn() && !isLoopback(target)) return json(res, 403, { ok: false, error: 'stealth is on — Chrome will not leave this machine', stealth: true });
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

let securityCache = { at: 0, value: null };

/* Publisher-side reputation, straight from the Hub: whether its scanners found
   anything in the repo this model came from. Cached; the Hub is only asked once
   per model per 10 minutes. */
const scanCache = new Map();
async function hfScanStatus(repo, revision) {
  if (!repo) return null;
  const key = `${repo}@${revision || 'main'}`;
  const hit = scanCache.get(key);
  if (hit && Date.now() - hit.at < 600000) return hit.value;
  let value = null;
  try {
    const r = await netFetch(`https://huggingface.co/api/models/${repo}?securityStatus=true`, {
      signal: AbortSignal.timeout(6000),
      headers: { 'user-agent': 'kizzy-local/1.0' },
    });
    if (r.ok) {
      const d = await r.json();
      const s = d.securityRepoStatus || {};
      value = {
        scansDone: !!s.scansDone,
        filesWithIssues: s.filesWithIssues || [],
        gated: !!d.gated,
        lastModified: d.lastModified,
        downloads: d.downloads,
        likes: d.likes,
      };
    }
  } catch {
    value = null;
  }
  scanCache.set(key, { at: Date.now(), value });
  return value;
}

async function securityReport() {
  const v = await verifyModels();
  const models = [];
  for (const m of v.models) {
    const rec = v.manifest.models?.[m.file] || {};
    models.push({ ...m, source: rec.source, repo: rec.repo, revision: rec.revision, scan: await hfScanStatus(rec.repo, rec.revision) });
  }
  return { ok: v.ok, models, quarantineDir: QUARANTINE_DIR, checkedAt: new Date().toISOString() };
}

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
});
