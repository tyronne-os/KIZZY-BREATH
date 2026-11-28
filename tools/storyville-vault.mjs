#!/usr/bin/env node
/* Storyville vault: renders move incoming -> approved -> published, and nothing is public without approval.
   Everything stays on this computer. See docs/STORYVILLE_SECURITY.md.

   add <files…>                       copy renders in (hash recorded)
   list [stage]                       what is where
   approve <id> --character "Name" --adult-invented --reviewed-by TJ
   publish <id>                       export a clean copy (home metadata removed, disclosure added)
   takedown <id> "reason"             pull a published copy, keep the record
   verify                             re-hash every file                                                 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

export const DISCLOSURE = 'Digital character, not a real person.';
const MEDIA = /\.(mp4|webm|png|jpe?g|webp)$/i;

export function vault(base = path.join(os.homedir(), 'vault', 'storyville')) {
  const stage = (s) => { const d = path.join(base, s); fs.mkdirSync(d, { recursive: true, mode: 0o700 }); return d; };
  const book = () => path.join(stage('.'), 'records.json');
  const read = () => { try { return JSON.parse(fs.readFileSync(book(), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return {}; throw new Error('records.json is damaged; restore it from a backup'); } };
  const write = (r) => { fs.writeFileSync(book() + '.tmp', JSON.stringify(r, null, 2), { mode: 0o600 }); fs.renameSync(book() + '.tmp', book()); };
  const hash = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  const note = (rec, what) => rec.history.push({ at: new Date().toISOString(), what });
  const get = (r, id) => { const rec = r[id]; if (!rec) throw new Error(`no item ${id}`); return rec; };

  function add(file) {
    if (!MEDIA.test(file)) throw new Error(`${path.basename(file)}: not a picture or video`);
    const sha = hash(file), id = sha.slice(0, 10), r = read();
    if (r[id]) return { id, already: true, stage: r[id].stage };
    const name = `${id}${path.extname(file).toLowerCase()}`;
    fs.copyFileSync(file, path.join(stage('incoming'), name));
    fs.chmodSync(path.join(base, 'incoming', name), 0o600);
    r[id] = { name, source: path.basename(file), sha256: sha, stage: 'incoming', history: [] };
    note(r[id], 'added');
    write(r);
    return { id, stage: 'incoming' };
  }

  function approve(id, { character, adultInvented, reviewedBy } = {}) {
    const r = read(), rec = get(r, id);
    if (rec.stage !== 'incoming') throw new Error(`${id} is ${rec.stage}, not waiting for review`);
    if (!character || !reviewedBy) throw new Error('name the character and who reviewed it');
    if (adultInvented !== true) throw new Error('confirm --adult-invented: an invented adult, not based on any real person');
    fs.renameSync(path.join(base, 'incoming', rec.name), path.join(stage('approved'), rec.name));
    Object.assign(rec, { stage: 'approved', character, reviewedBy, adultInvented: true });
    note(rec, `approved by ${reviewedBy}`);
    write(r);
    return rec;
  }

  function publish(id) {
    const r = read(), rec = get(r, id);
    if (rec.stage !== 'approved') throw new Error(`${id} must be approved before it is published`);
    const src = path.join(base, 'approved', rec.name);
    if (hash(src) !== rec.sha256) throw new Error(`${id} changed after approval; add it again`);
    const out = path.join(stage('published'), rec.name);
    /* Drop machine names, prompts and dates from the public copy, and say what it is. */
    const video = /\.(mp4|webm)$/i.test(rec.name);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-map_metadata', '-1', '-metadata', `comment=${DISCLOSURE}`, ...(video ? ['-c', 'copy'] : []), out]);
    Object.assign(rec, { stage: 'published', publicSha256: hash(out) });
    note(rec, 'published');
    write(r);
    return { id, file: out };
  }

  function takedown(id, reason) {
    const r = read(), rec = get(r, id);
    if (!reason) throw new Error('give a reason');
    fs.rmSync(path.join(base, 'published', rec.name), { force: true });
    rec.stage = 'taken-down';
    note(rec, `taken down: ${String(reason).slice(0, 300)}`);
    write(r);
    return rec;
  }

  const list = (only) => Object.entries(read()).filter(([, v]) => !only || v.stage === only).map(([id, v]) => ({ id, ...v }));

  function verify() {
    const bad = [];
    for (const rec of list()) {
      if (rec.stage === 'taken-down') continue;
      const dir = rec.stage === 'incoming' ? 'incoming' : 'approved';
      const f = path.join(base, dir, rec.name);
      if (!fs.existsSync(f)) bad.push(`${rec.id}: missing`);
      else if (hash(f) !== rec.sha256) bad.push(`${rec.id}: changed`);
      if (rec.stage === 'published') {
        const p = path.join(base, 'published', rec.name);
        if (!fs.existsSync(p) || hash(p) !== rec.publicSha256) bad.push(`${rec.id}: public copy missing or changed`);
      }
    }
    return bad;
  }
  return { add, approve, publish, takedown, list, verify };
}

if (process.argv[1] === import.meta.filename) {
  const [cmd, ...args] = process.argv.slice(2);
  const v = vault();
  const flag = (n) => { const i = args.indexOf(n); return i < 0 ? undefined : args[i + 1]; };
  try {
    if (cmd === 'add' && args.length) for (const f of args) { const x = v.add(f); console.log(`${x.id}  ${x.already ? 'already ' : ''}${x.stage}  ${path.basename(f)}`); }
    else if (cmd === 'list') for (const x of v.list(args[0])) console.log(`${x.id}  ${x.stage.padEnd(10)} ${x.character || '-'}  ${x.source}`);
    else if (cmd === 'approve') { v.approve(args[0], { character: flag('--character'), reviewedBy: flag('--reviewed-by'), adultInvented: args.includes('--adult-invented') }); console.log('approved'); }
    else if (cmd === 'publish') console.log(`published: ${v.publish(args[0]).file}`);
    else if (cmd === 'takedown') { v.takedown(args[0], args.slice(1).join(' ')); console.log('taken down'); }
    else if (cmd === 'verify') { const bad = v.verify(); console.log(bad.length ? bad.join('\n') : 'all files match their records'); process.exitCode = bad.length ? 1 : 0; }
    else console.log('use: add <files> | list [stage] | approve <id> --character N --adult-invented --reviewed-by N | publish <id> | takedown <id> reason | verify');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
