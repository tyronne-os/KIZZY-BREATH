/* HOLLA speech on our own GPU (Qwen3-TTS): design a voice, copy a kept voice, or use a ready-made speaker.
   Two rules are checked here, on this computer, before a word is sent:
   1. Never anything sexual with a child or childlike voice, in any way of speaking.
   2. A copied voice reads erotic text only if that voice is marked cleared for it. */
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import os from 'node:os';
import path from 'node:path';
import fsp from 'node:fs/promises';

const sh = promisify(execFile);
/* Female voices only for now (TJ, 2026-11-28); men's are added later. */
export const SPEAKERS = ['Serena', 'Vivian', 'Sohee', 'Ono_Anna'];
const SEXUAL = /\b(sex|sexy|sexier|sext\w*|sexual\w*|erotic\w*|nude|naked|nipples?|breasts?|boobs?|tits?|pussy|cock|dick|penis|vagina|clit\w*|genitals?|orgasm\w*|climax\w*|moan\w*|thrust\w*|aroused|arousal|horny|fuck\w*|lick\w*|suck\w*|undress\w*|panties|lingerie|porn\w*|nsfw|seduc\w*|intimate|make love|made love)\b/i;
const CHILD = /\b(child|children|childlike|child-like|childish|kid|kids|minor|underage|under-age|preteen|pre-teen|tween|teen|teens|teenage\w*|adolescent|schoolgirl|schoolboy|little (girl|boy)|young (girl|boy)|girlish|boyish|loli\w*|shota|infant|toddler|(1[0-7]|[1-9])[ -]?(year[ -]old|years old|yo)|aged? (1[0-7]|[1-9]))\b|萝莉|幼|儿童|少女/i;

export function allowed({ text, instruct = '', kind, voice }) {
  const asked = `${text}\n${instruct}`;
  const sexual = SEXUAL.test(asked);
  if (sexual && CHILD.test(`${asked}\n${voice?.vernacular || ''}`)) return 'Refused: nothing sexual involving a child or a childlike voice.';
  if (sexual && kind === 'clone' && !voice?.adult) return `"${voice?.name || 'This voice'}" is not cleared for erotic use. Tick its box only if that person has agreed.`;
  return '';
}

export function hollaVoice({ target, touch = () => {}, library, transcribe = async () => '', fetchImpl = fetch, run = sh }) {
  async function say({ kind, text, instruct = '', speaker, voiceId, language = 'English' }) {
    if (!['design', 'clone', 'ready'].includes(kind)) throw new Error('choose design, clone or ready-made');
    const words = String(text || '').trim();
    if (!words) throw new Error('write what it should say');
    if (words.length > 3000) throw new Error('up to 3000 characters at a time');
    if (kind === 'design' && !String(instruct).trim()) throw new Error('describe the voice you want');
    let voice = null;
    if (kind === 'clone') {
      voice = (await library.list()).voices.find((v) => v.id === voiceId);
      if (!voice) throw new Error('pick a kept voice to copy');
    }
    const no = allowed({ text: words, instruct, kind, voice });
    if (no) throw new Error(no);
    const up = target();
    if (!up) throw new Error('the voice server is not ready');
    const body = { kind, text: words, language, instruct: String(instruct).slice(0, 600), speaker: SPEAKERS.includes(speaker) ? speaker : SPEAKERS[0] };
    if (kind === 'design') body.instruct = `An adult woman's voice. ${body.instruct}`.slice(0, 600);
    if (voice) {
      const wav = await fsp.readFile(library.audio(voice.id));
      body.ref = wav.toString('base64');
      /* The words of the sample make a copy much closer; they are taken down on this computer. */
      const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'hv-'));
      try {
        await run('ffmpeg', ['-v', 'error', '-y', '-i', library.audio(voice.id), '-ac', '1', '-ar', '16000', path.join(dir, 'a.wav')]);
        body.ref_text = String(await transcribe(fs.readFileSync(path.join(dir, 'a.wav')))).slice(0, 600);
      } catch { body.ref_text = ''; } finally { await fsp.rm(dir, { recursive: true, force: true }); }
    }
    touch();
    const r = await fetchImpl(`${up.url}/say`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(600000) });
    if (!r.ok) throw new Error(`the voice server answered ${r.status}: ${(await r.text()).slice(0, 200)}`);
    touch();
    return Buffer.from(await r.arrayBuffer());
  }
  return { say };
}
