#!/usr/bin/env node
/**
 * KIZZY — immutable snapshot backup system
 *
 * Creates a trailing 12-hour snapshot of the Kizzy workspace, with optional
 * USB redundancy. Snapshots are immutable: once written, never modified.
 *
 * Usage:
 *   node tools/kizzy-backup.mjs              # create a snapshot
 *   node tools/kizzy-backup.mjs restore <tag> # restore a snapshot
 *   node tools/kizzy-backup.mjs list          # list snapshots
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execSync } from 'node:child_process';
import crypto from 'node:crypto';

const HOME = process.env.HOME || '/tmp';
const ROOT = path.resolve(process.cwd());
const BACKUP_ROOT = path.join(HOME, '.local', 'state', 'kizzy', 'backups');
const USB_CANDIDATES = [
  path.join('/media', 'kizzy-memory'),
  path.join('/media', `${process.env.USER || 'nola2027'}`, 'KIZZY-MEMORY'),
  path.join('/media', `${process.env.USER || 'nola2027'}`, 'kizzy-memory'),
  path.join('/mnt', 'kizzy-memory'),
];
const USB_BACKUP_DIR = 'kizzy-backups';

/* files/dirs to include in a snapshot */
const INCLUDE = [
  'server',
  'web',
  'tools',
  'start.sh',
  'models/manifest.json',
  'models/qwen35-4b-uncensored.yaml',
  'models/qwen3-1.7b-abliterated.yaml',
  'data',
  'backends',
];

/* never include these (large, regenerable, or transient) */
const EXCLUDE = [
  'models/*.gguf',
  'logs',
  'pylibs',
  'cache',
  'voices',
  '.venv',
  'node_modules',
];

function nowTag() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `kizzy-snap-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}

async function sha256File(file) {
  const buf = await fsp.readFile(file);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function collectFiles(dir, out = []) {
  const entries = await fsp.readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      await collectFiles(full, out);
    } else {
      out.push(full);
    }
  }
  return out;
}

function shouldInclude(rel) {
  /* check exclude patterns */
  for (const pat of EXCLUDE) {
    if (pat.includes('*')) {
      const prefix = pat.replace('*', '');
      if (rel.startsWith(prefix)) return false;
    } else if (rel === pat || rel.startsWith(pat + '/')) return false;
  }
  /* check include list */
  for (const inc of INCLUDE) {
    if (inc.includes('*')) {
      const prefix = inc.replace('*', '');
      if (rel.startsWith(prefix)) return true;
    } else if (rel === inc || rel.startsWith(inc + '/')) return true;
  }
  return false;
}

async function findUsbMount() {
  for (const candidate of USB_CANDIDATES) {
    try {
      const st = await fsp.stat(candidate);
      if (st.isDirectory()) return candidate;
    } catch { /* not mounted */ }
  }
  return null;
}

async function createSnapshot() {
  const tag = nowTag();
  const snapDir = path.join(BACKUP_ROOT, tag);
  await fsp.mkdir(snapDir, { recursive: true });

  console.log(`Creating snapshot: ${tag}`);

  const files = [];
  for (const inc of INCLUDE) {
    const abs = path.join(ROOT, inc.replace('*', ''));
    try {
      const st = await fsp.stat(abs);
      if (st.isDirectory()) {
        const collected = await collectFiles(abs);
        for (const f of collected) {
          const rel = path.relative(ROOT, f);
          if (shouldInclude(rel)) files.push(f);
        }
      } else {
        const rel = path.relative(ROOT, abs);
        if (shouldInclude(rel)) files.push(abs);
      }
    } catch { /* path doesn't exist, skip */ }
  }

  /* copy files into snapshot, preserving relative structure */
  const manifest = { files: {}, tag, createdAt: new Date().toISOString(), root: ROOT };
  for (const f of files) {
    const rel = path.relative(ROOT, f);
    const dest = path.join(snapDir, rel);
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    await fsp.copyFile(f, dest);
    manifest.files[rel] = { size: (await fsp.stat(f)).size, sha256: await sha256File(f) };
  }

  /* write manifest + snapshot.meta */
  await fsp.writeFile(path.join(snapDir, 'snapshot.manifest.json'), JSON.stringify(manifest, null, 2));
  await fsp.writeFile(
    path.join(snapDir, 'snapshot.meta'),
    `tag=${tag}\ncreatedAt=${manifest.createdAt}\nroot=${ROOT}\nfileCount=${files.length}\n`,
  );

  /* git tag if this is a git repo */
  let gitTagged = false;
  try {
    execSync('git rev-parse --is-inside-work-tree', { cwd: ROOT, stdio: 'pipe' });
    execSync(`git add -A`, { cwd: ROOT, stdio: 'pipe' });
    try { execSync(`git commit -m "snapshot ${tag}"`, { cwd: ROOT, stdio: 'pipe' }); } catch { /* nothing to commit */ }
    execSync(`git tag ${tag}`, { cwd: ROOT, stdio: 'pipe' });
    gitTagged = true;
    console.log(`  git tag: ${tag}`);
  } catch {
    console.log('  (not a git repo — skipping git tag)');
  }

  console.log(`  files: ${files.length}`);
  console.log(`  snapshot: ${snapDir}`);

  /* USB redundancy */
  const usb = await findUsbMount();
  if (usb) {
    const usbDir = path.join(usb, USB_BACKUP_DIR, tag);
    await fsp.mkdir(usbDir, { recursive: true });
    for (const f of files) {
      const rel = path.relative(ROOT, f);
      const dest = path.join(usbDir, rel);
      await fsp.mkdir(path.dirname(dest), { recursive: true });
      await fsp.copyFile(f, dest);
    }
    await fsp.writeFile(path.join(usbDir, 'snapshot.manifest.json'), JSON.stringify(manifest, null, 2));
    await fsp.writeFile(path.join(usbDir, 'snapshot.meta'), await fsp.readFile(path.join(snapDir, 'snapshot.meta')));
    await fsp.writeFile(path.join(usb, USB_BACKUP_DIR, 'LAST-USB-BACKUP'), new Date().toISOString());
    console.log(`  USB copy: ${usbDir}`);
  } else {
    console.log('  USB not found — local snapshot only (USB backup skipped)');
  }

  /* prune: keep last 12 hours, daily for 7 days, weekly for 4 weeks */
  await pruneSnapshots();

  return { tag, snapDir, fileCount: files.length, gitTagged, usb: !!usb };
}

async function pruneSnapshots() {
  const entries = await fsp.readdir(BACKUP_ROOT);
  const snaps = entries.filter((e) => e.startsWith('kizzy-snap-')).sort();

  const now = Date.now();
  const keep = new Set();

  /* keep all snapshots from last 12 hours */
  const twelveHoursAgo = now - 12 * 60 * 60 * 1000;
  for (const s of snaps) {
    const metaPath = path.join(BACKUP_ROOT, s, 'snapshot.meta');
    try {
      const meta = await fsp.readFile(metaPath, 'utf8');
      const m = meta.match(/createdAt=(\S+)/);
      if (m) {
        const t = new Date(m[1]).getTime();
        if (t >= twelveHoursAgo) keep.add(s);
      }
    } catch {}
  }

  /* keep one per day for last 7 days */
  for (let i = 0; i < 7; i++) {
    const d = new Date(now - i * 24 * 60 * 60 * 1000);
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    for (const s of snaps) {
      if (s.includes(day)) { keep.add(s); break; }
    }
  }

  /* keep one per week for last 4 weeks */
  for (let i = 0; i < 4; i++) {
    const d = new Date(now - i * 7 * 24 * 60 * 60 * 1000);
    const week = `${d.getFullYear()}-W${String(Math.ceil((d.getDate() + (new Date(d.getFullYear(), 0, 1).getDay() - 1 + 6) % 7) / 7)).padStart(2, '0')}`;
    for (const s of snaps) {
      if (keep.has(s)) continue;
      if (s.includes(week)) { keep.add(s); break; }
    }
  }

  for (const s of snaps) {
    if (!keep.has(s)) {
      await fsp.rm(path.join(BACKUP_ROOT, s), { recursive: true, force: true });
      console.log(`  pruned: ${s}`);
    }
  }
}

async function listSnapshots() {
  const entries = await fsp.readdir(BACKUP_ROOT);
  const snaps = entries.filter((e) => e.startsWith('kizzy-snap-')).sort();
  for (const s of snaps) {
    try {
      const meta = await fsp.readFile(path.join(BACKUP_ROOT, s, 'snapshot.meta'), 'utf8');
      console.log(`  ${s}\n    ${meta.replace(/\n/g, '\n    ')}`);
    } catch {
      console.log(`  ${s}`);
    }
  }
}

async function restore(tag) {
  const snapDir = path.join(BACKUP_ROOT, tag);
  try { await fsp.stat(snapDir); } catch { throw new Error(`snapshot not found: ${tag}`); }

  const manifest = JSON.parse(await fsp.readFile(path.join(snapDir, 'snapshot.manifest.json'), 'utf8'));

  console.log(`Restoring snapshot: ${tag}`);
  console.log(`  ${manifest.fileCount ? Object.keys(manifest.files).length : 'unknown'} files`);

  for (const [rel, info] of Object.entries(manifest.files)) {
    const src = path.join(snapDir, rel);
    const dest = path.join(ROOT, rel);
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    await fsp.copyFile(src, dest);
    /* verify hash */
    const actual = await sha256File(dest);
    if (actual !== info.sha256) {
      throw new Error(`hash mismatch on restore: ${rel}`);
    }
  }

  console.log(`  restore complete — verify with: ./start.sh status`);
}

const cmd = process.argv[2];
switch (cmd) {
  case 'create':
  case undefined:
    createSnapshot().catch((e) => { console.error(e); process.exit(1); });
    break;
  case 'list':
    listSnapshots();
    break;
  case 'restore':
    restore(process.argv[3]).catch((e) => { console.error(e); process.exit(1); });
    break;
  default:
    console.error(`unknown command: ${cmd}`);
    console.error('usage: node tools/kizzy-backup.mjs [create|list|restore <tag>]');
    process.exit(1);
}
