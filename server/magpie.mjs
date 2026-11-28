/* NVIDIA Magpie Multilingual (hosted): Kizzy's quick voice for TASK mode. Only the words she is about to say are
   sent, with the saved NVIDIA Enterprise key. If it fails, the caller uses her own local voice. */
import * as byo from './providers.mjs';

const URL_ = 'https://877104f7-e885-42b9-8de8-f6e4c6303969.invocation.api.nvcf.nvidia.com/v1/audio/synthesize';
export const MAGPIE_DEFAULT = 'Magpie-Multilingual.EN-US.Mia';

/* Sentence-sized pieces keep each request short. */
export function pieces(text, max = 350) {
  const out = [];
  for (const s of String(text || '').replace(/\s+/g, ' ').trim().slice(0, 2000).split(/(?<=[.!?])\s+/)) {
    for (const part of s.match(new RegExp(`.{1,${max}}(\\s|$)|.{1,${max}}`, 'g')) || []) {
      const last = out.length - 1;
      if (last >= 0 && out[last].length + part.length < max) out[last] += ` ${part.trim()}`;
      else out.push(part.trim());
    }
  }
  return out.filter(Boolean);
}

/* Joins 16-bit WAV answers into one file. */
export function joinWav(list) {
  if (list.length === 1) return list[0];
  const dataAt = (b) => { for (let i = 12; i + 8 <= b.length;) { const n = b.readUInt32LE(i + 4); if (b.toString('ascii', i, i + 4) === 'data') return [i + 8, Math.min(b.length - i - 8, n)]; i += 8 + n + (n % 2); } throw new Error('not a WAV'); };
  const bodies = list.map((b) => { const [at, n] = dataAt(b); return b.subarray(at, at + n); });
  const head = Buffer.from(list[0].subarray(0, dataAt(list[0])[0]));
  const size = bodies.reduce((a, b) => a + b.length, 0);
  head.writeUInt32LE(head.length - 8 + size, 4);
  head.writeUInt32LE(size, head.length - 4);
  return Buffer.concat([head, ...bodies]);
}

export async function magpie(text, { voice, fetchImpl = fetch, key = byo.keyOf('nvidia-enterprise') } = {}) {
  if (!key) throw new Error('no NVIDIA Enterprise key saved');
  const name = /^Magpie-Multilingual\.[A-Za-z.-]{4,60}$/.test(voice || '') ? voice : MAGPIE_DEFAULT;
  const parts = pieces(text);
  if (!parts.length) throw new Error('text required');
  const audio = await Promise.all(parts.map(async (part) => {
    const form = new FormData();
    for (const [k, v] of Object.entries({ text: part, language: 'en-US', voice: name, encoding: 'LINEAR_PCM', sample_rate_hz: '44100' })) form.append(k, v);
    const r = await fetchImpl(URL_, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`Magpie answered ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  }));
  return joinWav(audio);
}
