/* Bring-your-own-key model providers, the way OpenCode does it: paste a key once, its models join the picker.
   Keys live in ~/.config/kizzy/providers.json (owner-only), never in the project, never sent back to the browser.
   Cloud models get a plain assistant prompt and only their own conversation: never Kizzy's memory or persona. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';

const DIR = path.join(os.homedir(), '.config', 'kizzy');
const FILE = path.join(DIR, 'providers.json');
const SESSION = crypto.randomUUID();

export const PROVIDERS = {
  huggingface: { label: 'Hugging Face', aliases: 'hf inference router', models: 'https://router.huggingface.co/v1/models', chat: 'https://router.huggingface.co/v1/chat/completions', hint: 'Token from huggingface.co/settings/tokens', editable: false },
  'nvidia-nim': { label: 'NVIDIA NGC NIM', aliases: 'nvidia developer ngc nim build', models: 'https://integrate.api.nvidia.com/v1/models', chat: 'https://integrate.api.nvidia.com/v1/chat/completions', hint: 'nvapi- key from build.nvidia.com', editable: true },
  'nvidia-enterprise': { label: 'NVIDIA Enterprise', aliases: 'nvidia ai enterprise exclusive', models: 'https://integrate.api.nvidia.com/v1/models', chat: 'https://integrate.api.nvidia.com/v1/chat/completions', hint: 'Your Enterprise key (and endpoint, if you were given one)', editable: true },
  'opencode-go': { label: 'OpenCode Go', aliases: 'opencode go subscription', models: 'https://opencode.ai/inference/go/v1/models', chat: 'https://opencode.ai/inference/go/openai/v1/chat/completions', hint: 'Key from your OpenCode console', editable: false },
  'opencode-zen': { label: 'OpenCode Zen', aliases: 'opencode zen console pay as you go', models: 'https://opencode.ai/inference/v1/models', chat: 'https://opencode.ai/inference/openai/v1/chat/completions', hint: 'Key from your OpenCode console', editable: false, skip: /^(claude|gpt|gemini|grok|muse|qwen3\.8-flash|qwen3\.6-plus|qwen3\.5-plus)/i },
  /* media: makes video and pictures, so it adds no chat models; the key is proved by reading the credit balance. */
  runway: { label: 'Runway', aliases: 'runway runwayml runway dev video veo', media: true, balance: 'https://api.dev.runwayml.com/v1/organization', hint: 'API key from dev.runwayml.com', editable: false },
  /* GPU rental: no chat models. The key only reads the account here; nothing is ever created or charged. */
  vultr: { label: 'Vultr GPU', aliases: 'vultr cloud gpu storyville server', media: true, money: true, balance: 'https://api.vultr.com/v2/account', hint: 'API key from console.vultr.com, Account, API. Allow this computer’s IP there', editable: false },
  anthropic: { label: 'Claude (Anthropic API)', aliases: 'claude anthropic opus sonnet haiku', hint: 'API key from platform.claude.com. Billed per use, separate from Claude Pro', editable: false },
};

const load = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; } };
function store(d) {
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  fs.writeFileSync(FILE, JSON.stringify(d, null, 2), { mode: 0o600 });
  fs.chmodSync(FILE, 0o600);
}

const COSTS = {
  huggingface: 'Monthly credits come with Pro; use beyond them is billed to your Hugging Face account',
  'nvidia-nim': 'Developer program access has usage limits; check build.nvidia.com',
  'nvidia-enterprise': 'Covered by your NVIDIA Enterprise agreement; check its terms',
  'opencode-go': 'Your OpenCode Go subscription, with usage limits',
  'opencode-zen': 'Pay per use',
  runway: 'Prepaid API credits at $0.01 each. Runway bans nudity and sexual content and can close accounts for it',
  anthropic: 'Pay per use, separate from Claude Pro (Opus 5.5: $4 in / $20 out per million tokens)',
  vultr: 'Billed by the hour while a server exists, even when stopped. Destroy it to stop charges',
};

/* Reads the balance, which costs nothing and refuses a bad key. */
async function runwayCredits(key) {
  const r = await fetch(PROVIDERS.runway.balance, { headers: { authorization: `Bearer ${key}`, 'x-runway-version': '2024-11-06' }, signal: AbortSignal.timeout(30000) });
  if (r.status === 401 || r.status === 403) throw new Error('that key was refused');
  if (!r.ok) throw new Error(`Runway answered ${r.status}`);
  const n = (await r.json()).creditBalance;
  if (!Number.isFinite(n)) throw new Error('Runway did not report a credit balance');
  return n;
}
const noCredits = (n) => (n > 0 ? '' : 'the account has no API credits, so nothing will generate');

/* Vultr reports a credit as a negative balance; charges not yet billed come out of it. */
async function vultrCredit(key) {
  const r = await fetch(PROVIDERS.vultr.balance, { headers: { authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(30000) });
  if (r.status === 401 || r.status === 403) throw new Error('Vultr refused the key. Check it, and that this computer’s IP is allowed under Account, API, Access Control');
  if (!r.ok) throw new Error('Vultr answered ' + r.status);
  const a = (await r.json()).account;
  const n = Math.round((-Number(a?.balance) - Number(a?.pending_charges)) * 100) / 100;
  if (!Number.isFinite(n)) throw new Error('Vultr did not report a balance');
  return n;
}
const readBalance = (id, key) => (id === 'vultr' ? vultrCredit(key) : runwayCredits(key));
const lowBalance = (id, n) => (id !== 'vultr' ? noCredits(n) : n > 0 ? '' : 'no credit left, so a server would be charged to your card');

/* A dated record of what happened to each key. It never holds the keys themselves. */
function note(d, id, event) { d._log = [...(d._log || []), { at: new Date().toISOString(), id, event }].slice(-60); }

/* For server code only. Never put the result in a response or a log. */
export const keyOf = (id) => load()[id]?.key || '';

export const history = () => (load()._log || []).slice().reverse();

/* NVIDIA lists models that are not chat models or are not on your account. Ask each for one word and drop the dead ones. */
async function usable(id, key, base, models) {
  if (!id.startsWith('nvidia')) return models;
  const keep = [];
  for (let i = 0; i < models.length; i += 6) {
    const batch = models.slice(i, i + 6);
    const alive = await Promise.all(batch.map(async (model) => {
      try {
        const r = await fetch(endpoints(id, base).chat, { method: 'POST', headers: { ...headers(key), 'content-type': 'application/json' }, body: JSON.stringify({ model, max_tokens: 1, messages: [{ role: 'user', content: 'hi' }] }), signal: AbortSignal.timeout(20000) });
        return ![400, 403, 404, 410, 422].includes(r.status);
      } catch { return true; /* slow is not the same as dead */ }
    }));
    keep.push(...batch.filter((_, n) => alive[n]));
  }
  return keep.length ? keep : models;
}

export async function check(id) {
  const saved = load()[id];
  if (!saved) throw new Error('no key saved for this provider');
  let ok = true;
  let error = '';
  let working = null;
  let warning = '';
  let credits = null;
  try {
    if (PROVIDERS[id]?.media) {
      credits = await readBalance(id, saved.key);
      warning = lowBalance(id, credits);
    } else {
      const models = await fetchModels(id, saved.key, saved.base);
      if (id !== 'anthropic') warning = (await proveKey(id, saved.key, saved.base, models)) || '';
      working = warning ? null : await usable(id, saved.key, saved.base, models);
    }
  } catch (e) { ok = false; error = String(e.message || e).replaceAll(saved.key, '…').slice(0, 200); }
  const d = load();
  if (d[id] && working) d[id].models = working;
  if (d[id] && credits !== null) d[id].credits = credits;
  if (d[id]) { d[id].health = { ok, at: new Date().toISOString(), error, warning }; note(d, id, ok ? 'health check passed' : 'health check failed'); store(d); }
  return { id, healthy: ok, error, warning };
}

export function setExpiry(id, date) {
  const d = load();
  if (!d[id]) throw new Error('save a key first');
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('use a date');
  d[id].expires = date || '';
  note(d, id, date ? `expiry set to ${date}` : 'expiry cleared');
  store(d);
}

export function list() {
  const d = load();
  return Object.entries(PROVIDERS).map(([id, p]) => ({ id, label: p.label, aliases: p.aliases, hint: p.hint, editable: p.editable, connected: !!d[id], count: d[id]?.models?.length || 0, media: !!p.media, money: !!p.money, credits: d[id]?.credits ?? null, cost: COSTS[id], addedAt: d[id]?.addedAt || '', expires: d[id]?.expires || '', health: d[id]?.health || null }));
}

function endpoints(id, base) {
  const p = PROVIDERS[id];
  if (!base || !p.editable) return { models: p.models, chat: p.chat };
  const u = new URL(base);
  if (u.protocol !== 'https:') throw new Error('the endpoint must start with https://');
  const root = u.href.replace(/\/+$/, '');
  return { models: `${root}/models`, chat: `${root}/chat/completions` };
}

const headers = (key) => ({ authorization: `Bearer ${key}`, 'user-agent': 'kizzy-builder/1.0', 'x-opencode-session': SESSION });

async function fetchModels(id, key, base) {
  if (id === 'anthropic') {
    const ids = [];
    for await (const m of new Anthropic({ apiKey: key }).models.list()) ids.push(m.id);
    const first = 'claude-opus-5-5';
    return ids.sort((a, b) => (a === first ? -1 : b === first ? 1 : 0));
  }
  const r = await fetch(endpoints(id, base).models, { headers: headers(key), signal: AbortSignal.timeout(30000) });
  if (r.status === 401 || r.status === 403) throw new Error('that key was refused');
  if (!r.ok) throw new Error(`the provider answered ${r.status}`);
  const d = await r.json();
  /* Safety filters, detectors and translators are not chat partners. */
  const notChat = /embed|rerank|guard|safety|detector|calibration|translate|reward|ocr|parse|whisper|tts/i;
  return (d.data || d.models || []).map((m) => m.id || m).filter((m) => typeof m === 'string' && !PROVIDERS[id].skip?.test(m) && !notChat.test(m)).sort();
}

/* Some providers show their model list to anyone, so ask for a one-word reply: a bad key is refused there. */
async function proveKey(id, key, base, models) {
  /* Try well-known chat models first; many listed models are not chat models, or are not on every account. */
  const known = ['meta/llama-3.1-8b-instruct', 'meta/llama-3.3-70b-instruct', 'nvidia/nemotron-3.5-lightning-30b-a3b', 'google/gemma-3-12b-it'].filter((m) => models.includes(m));
  const likely = models.filter((m) => /instruct|chat|nemotron|llama|qwen|gemma|mistral|deepseek|glm|kimi|flash|free/i.test(m) && !/embed|rerank|guard|reward|vision|parse|safety/i.test(m));
  const seen = [];
  for (const model of [...new Set([...known, ...likely, ...models])].slice(0, 12)) {
    let status = 0;
    let said = '';
    try {
      const res = await fetch(endpoints(id, base).chat, { method: 'POST', headers: { ...headers(key), 'content-type': 'application/json' }, body: JSON.stringify({ model, max_tokens: 1, messages: [{ role: 'user', content: 'hi' }] }), signal: AbortSignal.timeout(20000) });
      status = res.status;
      if (status >= 400) said = (await res.text()).replaceAll(key, '…');
    } catch { /* slow to answer: try the next one */ }
    if (status === 402 || /spending limit|insufficient (credit|balance|funds)|payment required|out of credit|billing/i.test(said)) {
      return /spending limit/i.test(said) ? 'the account has reached its monthly spending limit, so models will not answer' : 'the account has no credit, so paid models will not answer';
    }
    seen.push(status || 'timeout');
    console.log(`[providers] ${id} check with ${model}: ${status || 'timeout'}`);
    if (status === 401) throw new Error('that key was refused');
    if (status === 403 && seen.filter((x) => x === 403).length >= 4) throw new Error('that key was refused (403 on several models)');
    if (status === 200 || status === 429) return ''; // accepted, or merely busy
  }
  throw new Error(`could not confirm the key: the test models answered ${[...new Set(seen)].join(', ')}`);
}

export async function connect(id, key, base) {
  if (!PROVIDERS[id]) throw new Error('unknown provider');
  key = String(key || '').trim();
  if (key.length < 8 || /\s/.test(key)) throw new Error('that does not look like a key');
  if (PROVIDERS[id].media) {
    let credits;
    try { credits = await readBalance(id, key); }
    catch (e) { throw new Error(String(e.message || e).replaceAll(key, '…')); }
    const d = load();
    const now = new Date().toISOString();
    const warning = lowBalance(id, credits);
    d[id] = { key, base: '', models: [], credits, addedAt: now, expires: d[id]?.expires || '', health: { ok: true, at: now, error: '', warning } };
    note(d, id, 'key saved and passed its check');
    store(d);
    return { id, count: 0, credits, warning };
  }
  let models;
  try { models = await fetchModels(id, key, base); }
  catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('that key was refused');
    throw new Error(String(e.message || e).replaceAll(key, '…'));
  }
  if (!models.length) throw new Error('no chat models came back');
  let warning = '';
  if (id !== 'anthropic') { warning = (await proveKey(id, key, base, models)) || ''; if (!warning) models = await usable(id, key, base, models); }
  const d = load();
  const now = new Date().toISOString();
  d[id] = { key, base: PROVIDERS[id].editable ? String(base || '').trim() : '', models, addedAt: now, expires: d[id]?.expires || '', health: { ok: true, at: now, error: '', warning } };
  note(d, id, 'key saved and passed its check');
  store(d);
  return { id, count: models.length, warning };
}

export function disconnect(id) { const d = load(); if (!d[id]) return; delete d[id]; note(d, id, 'key removed'); store(d); }

export function catalog() {
  const d = load();
  const groups = [];
  const models = [];
  for (const [id, saved] of Object.entries(d)) {
    if (!PROVIDERS[id] || PROVIDERS[id].media) continue;
    groups.push({ id: `prov-${id}`, label: PROVIDERS[id].label, provider: 'local' });
    for (const m of saved.models) models.push({ id: `prov/${id}/${m}`, label: m, group: `prov-${id}`, kind: 'chat', provider: 'byo', heavy: false });
  }
  return { groups, models };
}

/* Turns each provider has itself answered. Anything else in the chat (Kizzy's replies and what was said to her) stays here. */
const own = new Map();
const mark = (user, reply) => `${user}\u0000${reply.trim()}`;
export function ownTurns(id, history) {
  const seen = own.get(id) || new Set();
  const out = [];
  for (let i = 0; i + 1 < history.length; i++) {
    const [u, a] = [history[i], history[i + 1]];
    if (u.role === 'user' && a.role === 'assistant' && seen.has(mark(String(u.content), String(a.content)))) out.push({ role: 'user', content: String(u.content) }, { role: 'assistant', content: String(a.content) });
  }
  return out.slice(-16);
}

export const isProviderModel = (model) => String(model || '').startsWith('prov/');

/* Stream one reply. emit() receives the same {type:'delta'|'error'} events the chat screen already reads. */
export async function chat(model, history, emit, signal) {
  const [, id, ...rest] = String(model).split('/');
  const name = rest.join('/');
  const saved = load()[id];
  if (!saved) throw new Error(`${PROVIDERS[id]?.label || id} is not connected. Open Providers and add its key.`);
  const last = [...history].reverse().find((m) => m.role === 'user');
  if (!last) throw new Error('nothing to send');
  const user = String(last.content);
  const messages = [...ownTurns(id, history.slice(0, history.lastIndexOf(last))), { role: 'user', content: user }];
  const system = `You are a helpful, direct assistant inside Kizzy Builder, a local workspace. Help with coding, projects and questions. Today is ${new Date().toDateString()}.`;
  let reply = '';
  const out = (t) => { reply += t; emit({ type: 'delta', text: t }); };

  if (id === 'anthropic') {
    const client = new Anthropic({ apiKey: saved.key });
    const params = { model: name, max_tokens: 16000, system, messages };
    /* These models can decline a request; let the API retry on a fallback model in the same call. */
    const fallback = /^claude-(fable-5-[12]|opus-5(-5)?|sonnet-5-5)$/.test(name);
    try {
      const stream = fallback
        ? client.beta.messages.stream({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }, { signal })
        : client.messages.stream(params, { signal });
      stream.on('text', out);
      const final = await stream.finalMessage();
      if (final.stop_reason === 'refusal') out(`${reply ? '\n\n' : ''}Claude declined this request.`);
      else if (final.stop_reason === 'max_tokens') out('\n\n(Stopped at the length limit.)');
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) throw new Error('Claude refused the key. Reconnect it in Providers.');
      if (e instanceof Anthropic.RateLimitError) throw new Error('Claude rate limit reached. Wait a moment and try again.');
      if (e instanceof Anthropic.APIError) throw new Error(`Claude API error ${e.status}: ${e.message.slice(0, 200)}`);
      throw e;
    }
  } else {
    const r = await fetch(endpoints(id, saved.base).chat, {
      method: 'POST', signal,
      headers: { ...headers(saved.key), 'content-type': 'application/json' },
      body: JSON.stringify({ model: name, stream: true, max_tokens: 4096, messages: [{ role: 'system', content: system }, ...messages] }),
    });
    if (!r.ok || !r.body) throw new Error(`${PROVIDERS[id].label} answered ${r.status}: ${(await r.text().catch(() => '')).replaceAll(saved.key, '…').slice(0, 200)}`);
    const dec = new TextDecoder();
    let buf = '';
    for await (const chunk of r.body) {
      buf += dec.decode(chunk, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data:') || line.includes('[DONE]')) continue;
        try { const t = JSON.parse(line.slice(5)).choices?.[0]?.delta?.content; if (t) out(t); } catch {}
      }
    }
  }
  if (reply) { if (!own.has(id)) own.set(id, new Set()); own.get(id).add(mark(user, reply)); }
}

/* One non-streaming reply from a connected provider, for agents that need a whole JSON step.
   The caller decides what goes in: work text only, never Kizzy's memory or persona. */
/* The usage ledger listens here: one entry per hosted call, with the tokens the provider reported. */
export const hooks = { onCall: null };
export async function complete(id, model, messages, { signal, maxTokens = 4000, temperature = 0.2 } = {}) {
  const saved = load()[id];
  if (!saved?.key) throw new Error(`${PROVIDERS[id]?.label || id} is not connected`);
  const r = await fetch(endpoints(id, saved.base).chat, {
    method: 'POST', signal,
    headers: { ...headers(saved.key), 'content-type': 'application/json' },
    body: JSON.stringify({ model, stream: false, max_tokens: maxTokens, temperature, messages }),
  });
  if (!r.ok) throw new Error(`${PROVIDERS[id].label} answered ${r.status}: ${(await r.text().catch(() => '')).replaceAll(saved.key, '…').slice(0, 200)}`);
  const d = await r.json();
  try { hooks.onCall?.({ id, label: PROVIDERS[id]?.label || id, model, usage: d.usage }); } catch {}
  return d.choices?.[0]?.message?.content || '';
}
