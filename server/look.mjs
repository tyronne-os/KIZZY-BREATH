/* Kizzy's eyes: a screenshot of her own app from a separate, headless copy of Chrome (never TJ's browser or
   profile), read by a vision model on NVIDIA. The page is opened with ?shot=1, which blanks chat words, pictures
   and videos first, so only the layout and controls are seen. */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as byo from './providers.mjs';

const sh = promisify(execFile);
export const PAGES = { app: '/', studio: '/studio.html' };
export const VISION = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
export const SHOTS = path.join(os.homedir(), 'vault', 'shots');

export const shotUrl = (page = 'app', port = 8099) => {
  const p = PAGES[String(page).toLowerCase()];
  if (!p) throw new Error(`I can look at: ${Object.keys(PAGES).join(', ')}`);
  return `http://127.0.0.1:${port}${p}?shot=1`;
};

export async function screenshot(page, { port = 8099, width = 1280, height = 800, run = sh } = {}) {
  const url = shotUrl(page, port);
  fs.mkdirSync(SHOTS, { recursive: true, mode: 0o700 });
  const png = path.join(SHOTS, `${String(page).toLowerCase()}.png`);
  const profile = await fsp.mkdtemp(path.join(SHOTS, 'profile-'));
  try {
    await fsp.rm(png, { force: true });
    await run('flatpak', ['run', `--filesystem=${SHOTS}`, 'com.google.Chrome', '--headless=new', '--disable-gpu', '--no-first-run', '--mute-audio',
      `--user-data-dir=${profile}`, `--window-size=${width},${height}`, '--virtual-time-budget=7000', `--screenshot=${png}`, url], { timeout: 90000 });
  } catch (e) { if (!fs.existsSync(png)) throw new Error(`the screenshot failed: ${String(e.message || e).slice(0, 200)}`); }
  finally { await fsp.rm(profile, { recursive: true, force: true }).catch(() => {}); }
  if (!fs.existsSync(png)) throw new Error('the screenshot was not written');
  return png;
}

export async function look({ page = 'app', question, port, complete = byo.complete, take = screenshot, run = sh, signal } = {}) {
  const png = await take(page, { port });
  const jpg = png.replace(/\.png$/, '.jpg');
  await run('ffmpeg', ['-v', 'error', '-y', '-i', png, '-vf', 'scale=1280:-2', '-q:v', '5', jpg], { timeout: 60000 });
  const data = `data:image/jpeg;base64,${(await fsp.readFile(jpg)).toString('base64')}`;
  const ask = String(question || 'Describe this screen and list anything broken, doubled, cut off, overlapping or confusing.').slice(0, 1500);
  const seen = await complete('nvidia-enterprise', VISION, [{ role: 'user', content: [
    { type: 'text', text: `You are looking at a screenshot of our app. Chat words and pictures are blanked on purpose; do not report that. ${ask} Be specific about where each thing is and what its text says. Only report what is visible.` },
    { type: 'image_url', image_url: { url: data } },
  ] }], { maxTokens: 1500, signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(150000)]) : AbortSignal.timeout(150000) });
  return `Screenshot saved at ${png}\n${String(seen).replace(/<think>[\s\S]*?<\/think>/g, '').trim()}`;
}
