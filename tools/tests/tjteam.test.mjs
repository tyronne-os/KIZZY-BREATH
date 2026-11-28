// TJ's Studio Krewe: runs only on her own server, plans then works in order, saves privately, TJ can edit the team.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { tjTeam, OWN, RULES, ROLES } from '../../server/tjteam.mjs';

let failed = 0;
const check = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++; };
const refused = async (fn) => { try { await fn(); return ''; } catch (e) { return e.message; } };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tjteam-'));
const calls = [];
let up = false, plan = '{"steps":[{"role":"seo","task":"keyword map"},{"role":"marketing","task":"launch plan"},{"role":"nobody","task":"x"}]}';
const team = tjTeam({ dataDir: dir, target: () => (up ? { baseUrl: OWN, model: 'kizzy-gemma' } : null),
  fetchImpl: async (url, o) => { const b = JSON.parse(o.body); calls.push({ url, ...b }); const planning = b.messages[0].content.includes('Reply with ONE JSON'); return { ok: true, json: async () => ({ choices: [{ message: { content: planning ? plan : `work ${calls.length}` } }] }) }; } });

check('nothing runs while her server is off', (await refused(() => team.run({ task: 'launch the studio' }))).includes('server is off') && calls.length === 0);
const elsewhere = tjTeam({ dataDir: dir, target: () => ({ baseUrl: 'https://example.com/v1', model: 'm' }), fetchImpl: async () => { throw new Error('sent'); } });
check('a hosted address is never used', (await refused(() => elsewhere.run({ task: 'x', who: 'seo' }))).includes('server is off'));
up = true;
const seen = [];
const r = await team.run({ task: 'launch the studio' }, (e) => seen.push(e.type));
check('the producer plans, then each specialist works', r.done.map((d) => d.role).join() === 'seo,marketing' && calls.length === 3);
check('every call goes to her own server with the house rules', calls.every((c) => c.url === `${OWN}/chat/completions` && c.messages[0].content.includes(RULES)));
check('later work sees earlier work', calls[2].messages[1].content.includes('work 2'));
check('the job is saved, with the time', team.work().length === 1 && /\d{4}-\d\d-\d\d \d\d:\d\d CST/.test(team.read(r.name)) && seen.at(-1) === 'saved');
const n = calls.length;
check('nothing sexual involving a child', (await refused(() => team.run({ task: 'an erotic story about a schoolgirl', who: 'writer' }))).startsWith('Refused') && calls.length === n);
check('not through the compliance lead either', (await refused(() => team.run({ task: 'an erotic story about a teen with age verification', who: 'compliance' }))).startsWith('Refused'));
await team.run({ task: 'age verification policy to keep minors off a porn site', who: 'compliance' });
check('compliance can still work on keeping children out', calls.length === n + 1);
check('ten members to start', team.roles().length === ROLES.length && ROLES.length === 10);
team.save([{ name: 'Night Editor', brief: 'Edit chapters.' }, { id: 'producer', name: 'Boss', brief: 'Plan.' }]);
check('TJ’s own team is kept, producer included', team.roles().map((x) => x.id).join() === 'night-editor,producer');
check('a member needs a name and a job', (await refused(async () => team.save([{ name: 'x', brief: '' }]))).includes('name and a job'));
check('reset brings the starting team back', team.reset().length === 10);
check('a file name cannot escape the work folder', (await refused(async () => team.read('../team.json'))).includes('ENOENT'));
const reply = await team.talk({ id: 'writer', message: 'What would you write first?' });
await team.talk({ id: 'writer', message: 'And after that?' });
check('one to one, on her server, remembering the talk', !!reply && calls.at(-1).url === `${OWN}/chat/completions` && calls.at(-1).messages.some((m) => m.content === 'What would you write first?') && team.memory('writer').length === 4);
check('the same rule one to one', (await refused(() => team.talk({ id: 'writer', message: 'a sexy story about a schoolgirl' }))).startsWith('Refused') && team.memory('writer').length === 4);
team.forget('writer');
check('a memory can be cleared', team.memory('writer').length === 0);
const png = Buffer.concat([Buffer.from([0x89]), Buffer.from('PNG\r\n\x1a\n0000000000')]).toString('base64');
check('a portrait is kept', team.setPortrait('writer', png).type === 'image/png' && !!team.portrait('writer'));
check('only pictures are kept', (await refused(async () => team.setPortrait('writer', Buffer.from('<svg onload=x>............').toString('base64')))).includes('PNG, JPEG or WebP'));
check('a portrait name cannot escape', team.portrait('../../team') === null);
fs.rmSync(dir, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
