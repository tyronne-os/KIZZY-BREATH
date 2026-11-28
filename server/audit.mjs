/* Audit trail for Kizzy Krewe, staff and servers: who was asked to do what, when, and whether it worked.
   Only the action and a short subject are kept, never keys, files or replies. data/krewe-log.jsonl (private). */
import fs from 'node:fs';
import path from 'node:path';

const AREAS = { '/api/claw': 'Krewe', '/api/lead': 'Lead builder', '/api/team/plan': 'Team', '/api/crew': 'Builder', '/api/computer': 'Computer use', '/api/mission': 'Computer use', '/api/bye': 'Bye Bebe', '/api/staff': 'Staff',
  '/api/factory': 'Deployment', '/api/gpu/start': 'Voice GPU', '/api/gpu/stop': 'Voice GPU', '/api/render-gpu': 'Vanity GPU', '/api/loft-gpu': 'Loft GPU', '/api/holla/add': 'HOLLA', '/api/holla/update': 'HOLLA', '/api/tj-cpu': 'TJ CPU test', '/api/highclere-gpu': 'Highclere GPU', '/api/kv/run': 'Vanity render' };

export function auditLog({ dataDir }) {
  const file = path.join(dataDir, 'krewe-log.jsonl');
  const add = (row) => { try { fs.appendFileSync(file, JSON.stringify({ at: Date.now(), ...row }) + '\n', { mode: 0o600 }); } catch {} };
  /* Reads a copy of the request as it passes, then records the outcome when the reply is sent. */
  function watch(req, res, route) {
    const area = AREAS[route];
    if (!area) return;
    let raw = '';
    req.prependListener('data', (c) => { if (raw.length < 4000) raw += c; });
    res.on('finish', () => {
      let b = {};
      try { b = JSON.parse(raw); } catch {}
      const subject = String(b.task || b.design || b.prompt || b.duty || b.name || '').replace(/(hf_|nvapi-|sk-|ghp_)[\w-]+/g, '[key]').slice(0, 160);
      add({ area, action: String(b.action || route.split('/').pop()), subject, ok: res.statusCode < 400 });
    });
  }
  const recent = (n = 100) => { try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).slice(-n).reverse().map((l) => JSON.parse(l)); } catch { return []; } };
  return { add, watch, recent };
}
