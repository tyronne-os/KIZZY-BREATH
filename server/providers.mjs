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
  anthropic: { label: 'Claude (Anthropic API)', aliases: 'claude anthropic opus sonnet haiku', hint: 'API key from platform.claude.com. Billed per use, separate from Claude Pro', editable: false },
};

const load = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; } };
function store(d) {
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  fs.writeFileSync(FILE, JSON.stringify(d, null, 2), { mode: 0o600 });
  fs.chmodSync(FILE, 0o600);
}

export function list() {
  const d = load();
  return Object.entries(PROVIDERS).map(([id, p]) => ({ id, label: p.label, aliases: p.aliases, hint: p.hint, editable: p.editable, connected: !!d[id], count: d[id]?.models?.length || 0 }));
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
  return (d.data || d.models || []).map((m) => m.id || m).filter((m) => typeof m === 'string' && !PROVIDERS[id].skip?.test(m)).sort();
}

/* Some providers show their model list to anyone, so ask for a one-word reply: a bad key is refused there. */
async function proveKey(id, key, base, models) {
  const preferred = models.find((m) => /llama-3\.[13]-8b|gemma-3-(4b|12b)|nemotron.*(nano|mini)|flash|free/i.test(m));
  for (const model of [preferred, ...models.slice(0, 4)].filter(Boolean)) {
    const r = await fetch(endpoints(id, base).chat, { method: 'POST', headers: { ...headers(key), 'content-type': 'application/json' }, body: JSON.stringify({ model, max_tokens: 1, messages: [{ role: 'user', content: 'hi' }] }), signal: AbortSignal.timeout(45000) });
    if (r.status === 401 || r.status === 403) throw new Error('that key was refused');
    if (r.ok || r.status === 429 || r.status === 402) return; // accepted, merely busy, or out of credit
  }
  throw new Error('could not confirm the key: no test model answered. Check the key and your plan.');
}

export async function connect(id, key, base) {
  if (!PROVIDERS[id]) throw new Error('unknown provider');
  key = String(key || '').trim();
  if (key.length < 8 || /\s/.test(key)) throw new Error('that does not look like a key');
  let models;
  try { models = await fetchModels(id, key, base); }
  catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('that key was refused');
    throw new Error(String(e.message || e).replaceAll(key, '…'));
  }
  if (!models.length) throw new Error('no chat models came back');
  if (id !== 'anthropic') await proveKey(id, key, base, models);
  const d = load();
  d[id] = { key, base: PROVIDERS[id].editable ? String(base || '').trim() : '', models };
  store(d);
  return { id, count: models.length };
}

export function disconnect(id) { const d = load(); delete d[id]; store(d); }

export function catalog() {
  const d = load();
  const groups = [];
  const models = [];
  for (const [id, saved] of Object.entries(d)) {
    if (!PROVIDERS[id]) continue;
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
