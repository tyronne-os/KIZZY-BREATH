#!/usr/bin/env node
/**
 * KIZZY · model integrity CLI
 *
 *   node tools/model-verify.mjs                     verify everything in models/
 *   node tools/model-verify.mjs --pin <file> <sha256> [source-url]
 *   node tools/model-verify.mjs --pin-from-hf <file> <repo> <revision> <path-in-repo>
 *   node tools/model-verify.mjs --json              machine-readable output
 *
 * A model is trusted only if its bytes match a digest published by the
 * upstream publisher (Hugging Face LFS oid), not a digest we computed
 * ourselves after downloading — that would only prove the file is stable,
 * not that it is authentic.
 */
import fsp from 'node:fs/promises';
import path from 'node:path';
import { verifyModels, readManifest, writeManifest, sha256File, MODELS_DIR } from '../server/integrity.mjs';

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const after = (n) => argv[argv.indexOf(n) + 1];

async function hfPin(file, repo, revision, remotePath) {
  const url = `https://huggingface.co/api/models/${repo}/tree/${revision}?recursive=true`;
  const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`HF API ${r.status} for ${repo}`);
  const tree = await r.json();
  const hit = tree.find((f) => f.path === remotePath);
  if (!hit) throw new Error(`${remotePath} not found in ${repo}@${revision}`);
  const sha256 = hit.lfs?.oid;
  if (!sha256) throw new Error(`${remotePath} is not an LFS object — no publisher digest to pin against`);
  const abs = path.join(MODELS_DIR, file);
  const st = await fsp.stat(abs);
  const local = await sha256File(abs);
  const man = readManifest();
  man.models[file] = {
    sha256,
    size: hit.size,
    recorded: new Date().toISOString(),
    source: `https://huggingface.co/${repo}/resolve/${revision}/${remotePath}`,
    repo,
    revision,
    remotePath,
    localBytes: st.size,
    verifiedLocally: local === sha256,
  };
  writeManifest(man);
  console.log(`pinned ${file}`);
  console.log(`  publisher sha256 ${sha256}`);
  console.log(`  local    sha256 ${local}`);
  console.log(`  size ${st.size} (publisher ${hit.size})`);
  console.log(local === sha256 && st.size === hit.size ? '  MATCH — trusted' : '  MISMATCH — file quarantined by the gate on next verify');
  return local === sha256 && st.size === hit.size;
}

if (flag('--pin-from-hf')) {
  const [file, repo, revision, remotePath] = argv.slice(argv.indexOf('--pin-from-hf') + 1);
  if (!file || !repo || !revision || !remotePath) {
    console.error('usage: --pin-from-hf <file-in-models> <repo> <revision-sha> <path-in-repo>');
    process.exit(2);
  }
  const ok = await hfPin(file, repo, revision, remotePath);
  process.exit(ok ? 0 : 1);
}

if (flag('--pin')) {
  const [file, sha256, source] = argv.slice(argv.indexOf('--pin') + 1);
  if (!file || !sha256) {
    console.error('usage: --pin <file-in-models> <sha256> [source]');
    process.exit(2);
  }
  const abs = path.join(MODELS_DIR, file);
  const st = await fsp.stat(abs);
  const man = readManifest();
  man.models[file] = { sha256, size: st.size, recorded: new Date().toISOString(), source: source || 'manual' };
  writeManifest(man);
  console.log(`pinned ${file} → ${sha256}`);
  process.exit(0);
}

const res = await verifyModels();
if (flag('--json')) {
  console.log(JSON.stringify(res, null, 2));
} else {
  for (const m of res.models) {
    console.log(`${m.ok ? '  ✓' : '  ✗'} ${m.file}`);
    console.log(`      ${m.reason}${m.sha256 ? `\n      sha256 ${m.sha256}` : ''}`);
  }
  if (!res.models.length) console.log('  (no weight files in models/)');
  console.log(res.ok ? '\nINTEGRITY OK' : '\nINTEGRITY FAILED');
}
process.exit(res.ok ? 0 : 1);
