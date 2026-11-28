// Kizzy's eyes: only our own pages, private things blanked, the picture goes to the vision model.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { look, shotUrl, VISION } from '../../server/look.mjs';

let failed = 0;
const check = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++; };
check('only our own pages, always blanked', shotUrl('app') === 'http://127.0.0.1:8099/?shot=1' && shotUrl('studio').endsWith('/studio.html?shot=1'));
let threw = false;
try { shotUrl('https://example.com'); } catch { threw = true; }
check('any other address is refused', threw);
for (const f of ['web/index.html', 'web/studio.html']) {
  const s = fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
  check(`${f} blanks chat and pictures for a screenshot`, s.includes("classList.add('kz-shot')") && s.includes('html.kz-shot .messages') && s.includes('html.kz-shot img'));
}
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'look-'));
const png = path.join(d, 'a.png');
fs.writeFileSync(png, 'x');
let sent;
const out = await look({ page: 'app', take: async () => png, run: async (c, a) => fs.writeFileSync(a.at(-1), 'jpg'), complete: async (id, model, m) => { sent = { model, parts: m[0].content }; return 'two sirens'; } });
check('the screenshot goes to the vision model', sent.model === VISION && sent.parts[1].image_url.url.startsWith('data:image/jpeg;base64,') && out.includes('two sirens'));
fs.rmSync(d, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
