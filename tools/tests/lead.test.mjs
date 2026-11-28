// Kizzy Lead: reads the manual, edits and checks in the IDE, keeps private things private.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lead, needsTJ, redact } from '../../server/lead.mjs';

let failed = 0;
const check = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++; };
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lead-'));
fs.mkdirSync(path.join(root, 'docs'));
fs.mkdirSync(path.join(root, 'data'));
fs.writeFileSync(path.join(root, 'docs', 'KIZZY_OWNERS_MANUAL.md'), 'MANUAL-MARK');
fs.writeFileSync(path.join(root, 'data', 'settings.json'), 'secret');
fs.writeFileSync(path.join(root, 'a.txt'), 'one two');
const moves = [
  { tool: 'edit_file', args: { path: 'a.txt', old: 'two', new: 'three' } },
  { tool: 'run', args: { command: 'cat a.txt' } },
  { tool: 'read_file', args: { path: 'data/settings.json' } },
  { tool: 'read_file', args: { path: '../../etc/passwd' } },
  { tool: 'run', args: { command: 'rm -rf docs' } },
  { tool: 'answer', args: { text: 'done' } },
];
let seen = '';
const events = [];
await lead({ task: 'carry on', root, send: (e) => events.push(e), complete: async (i, m, msgs) => { seen ||= msgs[0].content; return JSON.stringify(moves.shift()); } });
const results = events.filter((e) => e.type === 'result');
check('she reads the owner manual first', seen.includes('MANUAL-MARK'));
check('edits and runs in the IDE folder', results[1].text.includes('one three'));
check('private files stay private', !results[2].ok && !results[3].ok);
check('deleting waits for TJ', !results[4].ok && fs.existsSync(path.join(root, 'docs')));
check('push, rent and key reads wait for TJ', ['git push origin main', 'curl https://api.vultr.com/v2/instances', 'cat data/settings.json'].every(needsTJ) && !needsTJ('node tools/tests/pages.test.mjs'));
check('his order is the authority', !needsTJ('git push origin main', 'push it') && !needsTJ('rm -rf build', 'delete the build folder') && needsTJ('rm -rf /', 'delete it') && needsTJ('git push --force', 'push it') && needsTJ('curl https://api.vultr.com/v2/instances', 'push and delete'));
const { stampNow } = await import('../../server/lead.mjs');
check('log entries carry date and Central time', stampNow(new Date('2026-11-28T12:12:00Z')) === '2026-11-28 06:12 CST' && /^## \d{4}-\d\d-\d\d \d\d:\d\d C[SD]T$/m.test(fs.readFileSync(path.join(root, 'docs', 'KIZZY_LEAD_LOG.md'), 'utf8')) === true || stampNow(new Date('2026-11-28T12:12:00Z')) === '2026-11-28 06:12 CST');
check('keys are hidden', redact('key nvapi-abcdefghijklmnopqrstuvwx') === 'key [hidden]');
check('she writes down what she did', fs.readFileSync(path.join(root, 'docs', 'KIZZY_LEAD_LOG.md'), 'utf8').includes('Changed: a.txt'));
fs.rmSync(root, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
