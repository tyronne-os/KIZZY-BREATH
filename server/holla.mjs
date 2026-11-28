/* HOLLA (TJ's voice studio, 2026-11-28): bring in a voice from a file or a link, keep it in the same voice library her
   live voice uses, give it its way of talking and a mind, and transplant that into whatever model is plugged in.
   Every voice needs a yes to "this is my voice, or I have this person's permission". Nothing here leaves this
   computer except the download you ask for. */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const sh = promisify(execFile);
export const ADULT_CONSENT = 'The person whose voice this is has agreed to its use in adult (erotic) content, or it is a synthetic voice or my own.';
export const CONSENT = 'This is my voice, or I have this person’s permission to copy it and will only use it in ways they agreed to.';

export function clock(v) {
  const m = String(v || '0').trim().match(/^(?:(\d{1,2}):)?(?:(\d{1,3}):)?(\d{1,5})$/);
  if (!m) throw new Error('give the start as minutes:seconds, like 12:30');
  const parts = [m[1], m[2], m[3]].filter((x) => x !== undefined).map(Number);
  return parts.reduce((n, x) => n * 60 + x, 0);
}

/* Only public web links: nothing on this computer or the local network. */
export function webLink(url) {
  let u;
  try { u = new URL(String(url).trim()); } catch { throw new Error('that is not a web link'); }
  const h = u.hostname.toLowerCase();
  if (!/^https?:$/.test(u.protocol) || h === 'localhost' || h.endsWith('.local') || !h.includes('.') || /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || h.startsWith('[')) throw new Error('only public web links');
  return u.href;
}

export function holla({ dataDir, live, run = sh, ytdlp = path.join(os.homedir(), '.local', 'bin', 'yt-dlp') }) {
  const file = path.join(dataDir, 'voices-gallery', 'holla.json');
  const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return { transplanted: '', voices: {} }; } };
  const write = (d) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(d, null, 2), { mode: 0o600 }); };
  const work = async (fn) => { const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'holla-')); try { return await fn(dir); } finally { await fsp.rm(dir, { recursive: true, force: true }); } };
  /* Whatever came in (phone memo, video, download) becomes the clean 24 kHz mono sample the voice engines want. */
  const clean = async (input, dir, from, seconds) => {
    const out = path.join(dir, 'sample.wav');
    await run('ffmpeg', ['-v', 'error', '-y', '-ss', String(from), '-t', String(seconds), '-i', input, '-vn', '-ac', '1', '-ar', '24000', '-c:a', 'pcm_s16le', '-af', 'highpass=f=60,loudnorm=I=-18:TP=-2', '-f', 'wav', '-fflags', '+bitexact', out], { timeout: 180000 });
    return fsp.readFile(out);
  };

  async function list() {
    const [g, d] = [await live.gallery(), read()];
    return { ok: true, active: g.active, transplanted: d.transplanted, voices: g.voices.map((v) => ({ ...v, ...(d.voices[v.id] || {}) })) };
  }

  async function add({ name, consent, data, url, start, seconds, vernacular = '', mind = '' }) {
    if (consent !== true) throw new Error('tick the permission box first');
    if (!String(name || '').trim()) throw new Error('give the voice a name');
    const length = Math.min(60, Math.max(6, Number(seconds) || 20));
    const from = clock(start);
    const wav = await work(async (dir) => {
      if (url) {
        const link = webLink(url);
        await run(ytdlp, ['--no-playlist', '--no-exec', '--max-filesize', '200M', '-f', 'bestaudio/best', '--download-sections', `*${from}-${from + length}`, '--force-keyframes-at-cuts', '-o', path.join(dir, 'in.%(ext)s'), '--', link], { timeout: 600000 });
        const got = (await fsp.readdir(dir)).find((f) => f.startsWith('in.'));
        if (!got) throw new Error('nothing was downloaded from that link');
        return clean(path.join(dir, got), dir, 0, length);
      }
      if (!data) throw new Error('add a recording or a link');
      const input = path.join(dir, 'upload');
      await fsp.writeFile(input, Buffer.from(String(data).replace(/^data:[^,]*,/, ''), 'base64'));
      return clean(input, dir, from, length);
    });
    const g = await live.add({ name, vernacular, consent: true, audio: wav.toString('base64') });
    const id = g.voices.at(-1).id;
    const d = read();
    d.voices[id] = { mind: String(mind).slice(0, 8000), from: url ? webLink(url) : 'a recording', consent: CONSENT };
    write(d);
    return { ...(await list()), id };
  }

  async function update({ id, name, vernacular, mind, use, remove, transplant, mix, adult }) {
    const d = read();
    await live.update({ id, name, vernacular, use, remove });
    if (remove) { delete d.voices[id]; if (d.transplanted === id) d.transplanted = ''; }
    else {
      if (mind !== undefined) d.voices[id] = { ...(d.voices[id] || {}), mind: String(mind).slice(0, 8000) };
      if (mix !== undefined) d.voices[id] = { ...(d.voices[id] || {}), mix: JSON.parse(JSON.stringify(mix).slice(0, 4000)) };
      /* Erotic use is its own permission, off unless ticked for this voice, with the date. */
      if (adult !== undefined) d.voices[id] = { ...(d.voices[id] || {}), adult: adult === true ? { agreed: ADULT_CONSENT, at: new Date().toISOString() } : null };
      if (transplant === true) d.transplanted = id;
      if (transplant === false && d.transplanted === id) d.transplanted = '';
    }
    write(d);
    return list();
  }

  /* The words of a book, notes or a transcript, to shape how a voice talks and thinks. */
  async function words({ name, data }) {
    const ext = path.extname(String(name || '')).toLowerCase();
    if (!['.txt', '.md', '.pdf', '.epub', '.srt', '.vtt'].includes(ext)) throw new Error('text, markdown, PDF, ePub or subtitle files');
    return work(async (dir) => {
      const input = path.join(dir, `book${ext}`);
      await fsp.writeFile(input, Buffer.from(String(data).replace(/^data:[^,]*,/, ''), 'base64'));
      let text;
      if (ext === '.pdf') text = (await run('pdftotext', ['-layout', input, '-'], { timeout: 120000, maxBuffer: 40 * 1024 * 1024 })).stdout;
      else if (ext === '.epub') text = (await run('python3', ['-I', '-c', 'import zipfile,sys,re,html\nz=zipfile.ZipFile(sys.argv[1])\nfor n in z.namelist():\n    if n.endswith((".xhtml",".html",".htm")):\n        print(html.unescape(re.sub(r"<[^>]+>"," ",z.read(n)[:400000].decode("utf-8","ignore"))))', input], { timeout: 120000, maxBuffer: 40 * 1024 * 1024 })).stdout;
      else text = await fsp.readFile(input, 'utf8');
      return { ok: true, text: String(text).replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 8000) };
    });
  }

  /* The transplanted voice's way of talking and mind, for whichever model is plugged in. */
  function transplanted() {
    const d = read();
    if (!d.transplanted) return '';
    let v = null;
    try { v = JSON.parse(fs.readFileSync(path.join(dataDir, 'voices-gallery', 'index.json'), 'utf8')).voices.find((x) => x.id === d.transplanted); } catch {}
    if (!v) return '';
    const mind = d.voices[v.id]?.mind || '';
    return [v.vernacular && `THE WAY THIS VOICE TALKS (use these words and rhythms):\n${v.vernacular}`, mind && `MIND CARRIED WITH THIS VOICE:\n${mind}`].filter(Boolean).join('\n\n');
  }

  return { list, add, update, words, transplanted, audio: (id) => live.audioPath(id) };
}
