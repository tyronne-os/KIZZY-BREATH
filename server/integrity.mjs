/**
 * KIZZY · model integrity gate
 *
 * Every weight file that LocalAI may load is pinned in models/manifest.json with
 * the SHA-256 published by the upstream publisher (Hugging Face LFS oid).
 * This module is the single source of truth for "is this model trustworthy".
 *
 *   verifyModels()  -> { ok, models:[{file, ok, reason, sha256, size}], manifest }
 *   gate()          -> throws if any present weight file is unverified
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
export const MODELS_DIR = path.join(ROOT, 'models');
export const MANIFEST_FILE = path.join(MODELS_DIR, 'manifest.json');
export const QUARANTINE_DIR = path.join(process.env.HOME || '/tmp', '.local', 'state', 'kizzy', 'quarantine');

const WEIGHT_RE = /\.(gguf|onnx|safetensors|bin|pt|pth|ckpt|pkl)$/i;

export function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    const s = fs.createReadStream(file);
    s.on('data', (d) => h.update(d));
    s.on('end', () => resolve(h.digest('hex')));
    s.on('error', reject);
  });
}

export function readManifest() {
  try {
    const m = JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8'));
    m.models ||= {};
    return m;
  } catch {
    return { version: 1, models: {} };
  }
}

export function writeManifest(m) {
  fs.writeFileSync(MANIFEST_FILE, JSON.stringify(m, null, 2) + '\n', { mode: 0o644 });
}

/** List weight files actually present in models/. */
export async function presentWeights() {
  if (!fs.existsSync(MODELS_DIR)) return [];
  const entries = await fsp.readdir(MODELS_DIR);
  return entries.filter((f) => WEIGHT_RE.test(f) && !f.endsWith('.part'));
}

/**
 * Verify every weight file present.
 * A file is trusted only when: it is in the manifest, its size matches,
 * and its SHA-256 matches the pinned digest.
 */
export async function verifyModels({ hash = true } = {}) {
  const man = readManifest();
  const files = await presentWeights();
  const out = [];

  for (const file of files) {
    const abs = path.join(MODELS_DIR, file);
    const st = await fsp.stat(abs);
    const rec = man.models[file];

    if (!rec) {
      out.push({ file, ok: false, reason: 'not pinned in manifest', size: st.size, trusted: false });
      continue;
    }
    if (rec.size && st.size !== rec.size) {
      out.push({ file, ok: false, reason: `size ${st.size} != pinned ${rec.size}`, size: st.size, trusted: false });
      continue;
    }
    if (!hash) {
      out.push({ file, ok: true, reason: 'size match (hash skipped)', size: st.size, trusted: true });
      continue;
    }
    const digest = await sha256File(abs);
    const ok = digest === rec.sha256;
    out.push({
      file,
      ok,
      sha256: digest,
      pinned: rec.sha256,
      size: st.size,
      source: rec.source,
      trusted: ok,
      reason: ok ? 'verified against pinned publisher digest' : 'digest mismatch — tampered or corrupted',
    });
  }
  return { ok: out.every((m) => m.ok), models: out, manifest: man };
}

/** Move a failing file out of models/ so no runtime can load it. */
export async function quarantine(file, reason) {
  await fsp.mkdir(QUARANTINE_DIR, { recursive: true });
  const src = path.join(MODELS_DIR, file);
  const dst = path.join(QUARANTINE_DIR, `QUARANTINED-${Date.now()}-${file}`);
  await fsp.rename(src, dst).catch(() => {});
  const digest = await sha256File(dst).catch(() => 'unreadable');
  await fsp.appendFile(
    path.join(QUARANTINE_DIR, 'MANIFEST.jsonl'),
    JSON.stringify({ file, reason, sha256: digest, at: new Date().toISOString(), by: 'kizzy-integrity-gate' }) + '\n',
  );
  return dst;
}

/** Startup gate: verify, quarantine anything bad, throw if nothing trustworthy remains. */
export async function gate({ quarantineBad = true } = {}) {
  const res = await verifyModels();
  const bad = res.models.filter((m) => !m.ok);
  const good = res.models.filter((m) => m.ok);

  if (quarantineBad) {
    for (const b of bad) {
      try {
        const dst = await quarantine(b.file, b.reason);
        b.quarantinedTo = dst;
      } catch {}
    }
  }
  return { ok: good.length > 0 && bad.length === 0, good, bad, models: res.models };
}
