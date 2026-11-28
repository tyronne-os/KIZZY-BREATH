/* One Bye Bebe (2026-11-28 CST): whichever button or word is used, every rented server is destroyed, and then Vultr
   itself is asked what is left. Servers are also swept by our tags, so one that no screen knows about still goes. */
import * as byo from './providers.mjs';

/* Our rented GPUs. Anything else on the account (a deployed relay, say) is reported, never destroyed. */
export const OUR_TAGS = ['storyville', 'loft-gpu', 'highclere-gpu', 'tj-cpu', 'tj-talk', 'holla-voice', 'beryl-gpu'];

export function vultrAccount({ key = () => byo.keyOf('vultr'), fetchImpl = fetch } = {}) {
  const call = async (method, route) => {
    if (!key()) throw new Error('no Vultr key is saved');
    const r = await fetchImpl(`https://api.vultr.com/v2${route}`, { method, headers: { authorization: `Bearer ${key()}` }, signal: AbortSignal.timeout(30000) });
    if (!r.ok && !(method === 'DELETE' && r.status === 404)) throw new Error(`Vultr answered ${r.status}`);
    return method === 'DELETE' ? {} : r.json();
  };
  return {
    list: async () => {
      const d = await call('GET', '/instances?per_page=500');
      if (!Array.isArray(d.instances)) throw new Error('Vultr did not list the servers');
      return d.instances;
    },
    destroy: (id) => call('DELETE', `/instances/${id}`),
  };
}

const ours = (i) => (i.tags || []).some((t) => OUR_TAGS.includes(t)) || OUR_TAGS.includes(i.tag);
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

/* guards: [{ name, G }] where G is a vultrLive. Returns what was destroyed and what Vultr still shows. */
export async function byeAll({ guards = [], account = vultrAccount(), pause = 3000, extras = [] } = {}) {
  const problems = [];
  const destroyed = new Set();
  await Promise.all(guards.map(async ({ name, G }) => {
    const was = G.status().up;
    try { await G.stop('Bye Bebe', { force: true }); if (was) destroyed.add(name); }
    catch (e) { problems.push(`${name}: ${String(e.message || e).slice(0, 160)}`); }
  }));
  for (const extra of extras) { try { await extra(); } catch (e) { problems.push(String(e.message || e).slice(0, 160)); } }
  let left = null, others = [];
  for (let round = 0; round < 5; round++) {
    try {
      const all = await account.list();
      left = all.filter(ours);
      others = all.filter((i) => !ours(i)).map((i) => i.label || i.id);
      if (!left.length) break;
      for (const i of left) { await account.destroy(i.id); destroyed.add(i.label || i.id); }
    } catch (e) { problems.push(`could not check Vultr: ${String(e.message || e).slice(0, 160)}`); left = null; }
    await wait(pause);
  }
  const remaining = left === null ? null : left.map((i) => i.label || i.id);
  const ok = Array.isArray(remaining) && remaining.length === 0;
  const say = ok
    ? `${destroyed.size ? `Destroyed: ${[...destroyed].join(', ')}.` : 'Nothing was running.'} Vultr shows no rented GPU of ours.${others.length ? ` Still on the account (not touched): ${others.join(', ')}.` : ''}`
    : remaining === null ? 'NOT CONFIRMED: I could not check Vultr. Look at console.vultr.com now.' : `STILL BILLING: ${remaining.join(', ')}. Press Bye Bebe again or destroy it at console.vultr.com.`;
  return { ok, say, destroyed: [...destroyed], remaining, others, problems };
}
