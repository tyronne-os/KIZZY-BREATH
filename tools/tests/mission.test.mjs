// Kizzy leads the Krewe: one order at a time, screen checked before done, screen-tainted orders wait for TJ.
import { mission, unseen, MAX_ORDERS } from '../../server/mission.mjs';
import { needsTJ } from '../../server/lead.mjs';
import { see, computer, openCheck } from '../../server/computer.mjs';

let failed = 0;
const check = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) failed++; };
async function play(moves, { answer = true, fail = [] } = {}) {
  const used = [], asked = [], events = [], seen = [];
  let i = 0;
  const crew = Object.fromEntries(['operator', 'checker', 'builder', 'thinker'].map((m) => [m, async (order) => { used.push(m); return { ok: !fail.includes(m), text: `${m} did ${order}` }; }]));
  const r = await mission({ goal: 'tidy the page', send: (e) => events.push(e), crew, confirm: async ({ what }) => { asked.push(what); return answer; },
    complete: async (id, model, messages) => { seen.push({ id, messages: [...messages] }); return JSON.stringify(moves[Math.min(i++, moves.length - 1)]); } });
  return { r, used, asked, events, seen };
}
const o = (member, order = 'x') => ({ member, order });

let t = await play([o('builder'), o('done', 'all set')]);
check('an order, a report, then done', t.r.ok && t.used.join() === 'builder' && !t.asked.length && t.seen[1].messages.at(-1).content.includes('builder did x'));
check('the leader is on NVIDIA', t.seen.every((s) => s.id === 'nvidia-enterprise'));
t = await play([o('operator'), o('done', 'clicked it')]);
check('screen work is checked before done', t.used.join() === 'operator,checker' && t.r.ok);
t = await play([o('operator'), o('builder', 'run a command'), o('done')]);
check('after the screen is read, the builder waits for TJ', t.asked.length === 1 && t.asked[0].includes('run a command'));
t = await play([o('checker'), o('thinker', 'write it up')], { answer: false });
check('and TJ saying no stops it', !t.r.ok && t.used.join() === 'checker' && t.asked.length === 1);
t = await play([o('builder', 'same'), o('builder', 'same')], { fail: ['builder'] });
check('a failed order is not repeated', t.used.length === 1 && !t.r.ok);
t = await play([o('ask', 'which page?')]);
check('Kizzy can ask TJ', !t.r.ok && t.r.text === 'which page?' && !t.used.length);
t = await play(Array.from({ length: 30 }, (_, i) => o('thinker', `step ${i}`)));
check('it ends after a set number of orders', t.used.length === MAX_ORDERS && !t.r.ok);
t = await play([{ member: 'root', order: 'x' }]);
check('an unknown member is never run', !t.used.length && !t.r.ok);
check('the builder cannot grant itself a delete', needsTJ('rm -rf build', 'tidy the page') && !needsTJ('rm -rf build', 'delete the build folder'));
const ops = [];
const said = await see({ question: 'is it open?', handsImpl: { call: async (op) => { ops.push(op); return { jpeg: 'AA' }; } }, thinkImpl: async () => '<think>hm</think> Yes.' });
check('the checker only looks', said === 'Yes.' && ops.join() === 'start,shot');
async function screen(moves, task = 't', opened_ = new Set()) {
  const events = [], opened = [], did = [];
  let i = 0;
  await computer({ task, opened: opened_, send: (e) => events.push(e), signal: new AbortController().signal, pause: 1,
    handsImpl: { call: async (op) => { did.push(op); return { jpeg: 'AA' }; } }, openImpl: async (u) => opened.push(u),
    thinkImpl: async () => JSON.stringify(moves[Math.min(i++, moves.length - 1)]) });
  return { events, opened, did, end: events.at(-1) };
}
let c = await screen([{ action: 'open', url: 'http://127.0.0.1:8099/holla.html' }, { action: 'done', say: 'three voices' }]);
check('our own page opens in one step, no clicking', c.opened.length === 1 && !c.did.includes('click') && c.end.ok && !c.events.some((e) => e.type === 'approve'));
check('any other address waits for TJ', !!openCheck('https://example.com/?q=1').confirm && !!openCheck('http://127.0.0.1:8099/api/vultr').confirm && !!openCheck('http://127.0.0.1:3000/').confirm);
check('only web addresses open', !!openCheck('file:///etc/passwd').refuse && !!openCheck('javascript:alert(1)').refuse);
c = await screen([{ action: 'click', x: 1, y: 1, target: 'browser icon' }]);
check('a step that changes nothing is not repeated forever', c.did.filter((o) => o === 'click').length === 1 && !c.end.ok && c.end.text.includes('repeating'));
c = await screen([{ action: 'done', say: 'it is up' }], 'open http://127.0.0.1:8099/holla.html.');
check('an order to open an address opens it without asking the model how', c.opened[0] === 'http://127.0.0.1:8099/holla.html' && c.did.join() === 'start,shot' && c.end.ok);
const tabs = new Set();
await screen([{ action: 'done' }], 'open http://127.0.0.1:8099/holla.html', tabs);
c = await screen([{ action: 'open', url: 'http://127.0.0.1:8099/holla.html' }, { action: 'done' }], 'open http://127.0.0.1:8099/holla.html', tabs);
check('the same page is never opened twice in a mission', c.opened.length === 0);
t = await play([o('builder', 'same'), o('thinker', 'a'), o('builder', 'same'), o('thinker', 'b'), o('builder', 'same')]);
check('going in circles stops it', !t.r.ok && t.r.text.includes('circles') && t.used.length === 4);
check('a window that is not in front counts as not seen', unseen('NOT VISIBLE: a chat is in front') && unseen('**Not visible**') && !unseen('3 voice cards'));
process.exit(failed ? 1 : 0);
