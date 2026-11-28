// Storyville vault in a temporary folder: nothing public without approval.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { vault } from '../storyville-vault.mjs';

const check = (n, ok) => { console.log(ok ? 'PASS' : 'FAIL', n); if (!ok) process.exitCode = 1; };
const refused = (fn) => { try { fn(); return ''; } catch (e) { return e.message; } };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sv-'));
const src = path.join(dir, 'render.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=teal:size=160x90:duration=1', '-metadata', 'comment=secret prompt from nola', '-pix_fmt', 'yuv420p', src]);
const v = vault(path.join(dir, 'vault'));
const { id } = v.add(src);
check('cannot publish before approval', /approved/.test(refused(() => v.publish(id))));
check('approval needs the adult, invented confirmation', /adult-invented/.test(refused(() => v.approve(id, { character: 'A', reviewedBy: 'TJ' }))));
v.approve(id, { character: 'A', reviewedBy: 'TJ', adultInvented: true });
const out = v.publish(id).file;
const meta = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format_tags', out]).toString();
check('public copy drops private metadata and carries the disclosure', !/secret prompt/.test(meta) && /not a real person/.test(meta));
check('everything verifies', v.verify().length === 0);
v.takedown(id, 'request received');
check('takedown removes the public copy and keeps the record', !fs.existsSync(out) && v.list('taken-down').length === 1);
