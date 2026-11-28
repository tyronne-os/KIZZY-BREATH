// Vanity director against a fake studio: no network, no renders, nothing real touched.
import fs from 'node:fs';
import path from 'node:path';
import { vanity } from '../../server/vanity.mjs';
const dir = fs.mkdtempSync(path.join((await import('node:os')).tmpdir(), 'va-'));
const projects = [{ id: 'default', name: 'General' }];
const studio = {};
const calls = [];
const call = async (m, url, b) => {
  calls.push(`${m} ${url}`);
  if (url === '/api/chats') return { projects };
  if (url === '/api/studio') return { projects: studio };
  if (url.startsWith('/api/studio/project/')) { const id = url.split('/').pop(); studio[id] = { ...(studio[id] || {}), ...b }; return {}; }
  if (url === '/api/projects') { const p = { id: `p${projects.length}`, name: b.name }; projects.push(p); return { project: p }; }
  if (m === 'DELETE') { projects.splice(projects.findIndex((p) => url.endsWith(p.id)), 1); return {}; }
  if (url === '/api/diffusion/long') return { job: 'j1', segments: b.shots.length, where: '(fake)' };
  if (url === '/api/diffusion/long/j1') return { status: 'done', segments: [] };
  throw new Error('unexpected ' + url);
};
let reply = {};
const v = vanity({ dataDir: dir, outputs: dir, call, think: async () => JSON.stringify(reply) });
const check = (name, ok) => { console.log(ok ? 'PASS' : 'FAIL', name); if (!ok) process.exitCode = 1; };
const renders = () => calls.filter((c) => c === 'POST /api/diffusion/long').length;
const say = async (t) => (await v.hear(t));
reply = { for_studio: true, set: {}, do: 'new_project', name: 'private computer use', say: 'ok' };
await say('start private computer use'); check('a guess never creates a project', projects.length === 1);
reply = { for_studio: true, do: 'clear', say: 'ok' }; await say('shot: a boat'); await say('make it moodier'); check('a guess never clears the shot', (await v.state()).shot.prompt === 'a boat');
reply = { for_studio: true, set: { engine: 'flagship' }, do: 'render', say: 'ok' };
const r = await say('make that a flagship and shoot it'); check('model asking to render flagship still waits for confirm', r.waiting && renders() === 0 && /confirm/i.test(r.say) && !/\$/.test(r.say));
await say('no'); check('"no" means no render', renders() === 0);
await say('render'); await say('confirm'); check('confirm renders once', renders() === 1);
await say('delete project'); check('General cannot be deleted', projects.length === 1);
await say('new project Ocean'); await say('delete project'); check('delete waits', projects.length === 2);
await say('confirm'); check('confirm deletes', projects.length === 1);
reply = { for_studio: false }; check('small talk is left for chat', (await say('how was your day')).handled === false);
await say('clear the terminal'); check('terminal can be cleared', (await v.state()).log.length === 2);
process.exit(process.exitCode || 0);
