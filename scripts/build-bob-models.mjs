#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const bobDir = path.join(root, 'assets', 'bob');
const outDir = path.join(root, 'public', 'models');
const manifestPath = path.join(bobDir, 'manifest.json');

function findBob() {
  if (process.env.BOB) return process.env.BOB;
  const probe = spawnSync('which', ['bob'], { encoding: 'utf8' });
  if (probe.status === 0 && probe.stdout.trim()) return probe.stdout.trim();
  const homeLocal = path.join(os.homedir(), '.local', 'bin', 'bob');
  if (fs.existsSync(homeLocal)) return homeLocal;
  throw new Error('bob binary not found. Set BOB=/path/to/bob or install it to ~/.local/bin/bob.');
}

function readGlbStats(filePath) {
  const buf = fs.readFileSync(filePath);
  const chunkLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + chunkLen).toString('utf8'));
  let tris = 0;
  let verts = 0;
  for (const mesh of gltf.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      const posAcc = gltf.accessors?.[prim.attributes?.POSITION];
      if (posAcc) verts += posAcc.count;
      if (prim.indices !== undefined) {
        const idxAcc = gltf.accessors?.[prim.indices];
        if (idxAcc) tris += Math.floor(idxAcc.count / 3);
      } else if (posAcc) {
        tris += Math.floor(posAcc.count / 3);
      }
    }
  }
  return {
    kb: buf.length / 1024,
    tris,
    verts,
    meshes: (gltf.meshes ?? []).length,
    materials: (gltf.materials ?? []).length,
  };
}

const args = process.argv.slice(2);
const filterNames = new Set();
let renderDir = null;
let spp = 48;
let positionalOnly = false;

for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (positionalOnly) {
    filterNames.add(arg);
    continue;
  }
  if (arg === '--') {
    positionalOnly = true;
    continue;
  }
  if (arg === '--render-dir' || arg.startsWith('--render-dir=')) {
    const val = arg === '--render-dir' ? args[++i] : arg.slice('--render-dir='.length);
    if (!val || val.startsWith('--')) {
      console.error('Missing value for --render-dir');
      process.exit(1);
    }
    renderDir = path.resolve(val);
    continue;
  }
  if (arg === '--spp' || arg.startsWith('--spp=')) {
    const raw = arg === '--spp' ? args[++i] : arg.slice('--spp='.length);
    const parsed = Number(raw);
    if (!raw || raw.startsWith('--') || !Number.isFinite(parsed) || parsed <= 0) {
      console.error(`Invalid value for --spp: ${raw ?? ''}`);
      process.exit(1);
    }
    spp = parsed;
    continue;
  }
  if (arg.startsWith('--')) {
    console.error(`Unknown option: ${arg}`);
    process.exit(1);
  }
  filterNames.add(arg);
}

if (renderDir) fs.mkdirSync(renderDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

const bobBin = findBob();
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const targets = manifest.models.filter((m) => filterNames.size === 0 || filterNames.has(m.name));

if (targets.length === 0) {
  console.error('No matching models found in manifest.');
  process.exit(1);
}

let failed = false;
console.log(`Building ${targets.length} Bob model(s) via ${bobBin}\n`);
console.log(
  'Model'.padEnd(18),
  'Lyr',
  'Parts'.padStart(5),
  'Tris'.padStart(6),
  'KB'.padStart(7),
  'Mats'.padStart(5),
  'Status'
);
console.log('-'.repeat(66));

for (const m of targets) {
  const scriptPath = path.join(bobDir, m.script);
  const outPath = path.join(outDir, `${m.name}.glb`);
  const cmdArgs = ['eval', '--json', '--scene', '--out', outPath];
  if (m.sets) {
    for (const [k, v] of Object.entries(m.sets)) {
      cmdArgs.push('--set', `${k}=${v}`);
    }
  }
  if (renderDir) {
    cmdArgs.push('--render', path.join(renderDir, `${m.name}.png`), '--spp', String(spp));
  }
  cmdArgs.push(scriptPath);

  const res = spawnSync(bobBin, cmdArgs, { encoding: 'utf8', cwd: bobDir });
  let report = null;
  try {
    report = JSON.parse(res.stdout.trim());
  } catch {
    console.error(`FAIL ${m.name}: invalid JSON output\n${res.stdout}\n${res.stderr}`);
    failed = true;
    continue;
  }

  if (res.status !== 0 || !report.ok) {
    console.error(`FAIL ${m.name}: ${report.error ?? res.stderr}`);
    failed = true;
    continue;
  }

  const parts = Object.entries(report.parts ?? {});
  const leaky = parts.filter(([, p]) => !p.watertight).map(([n]) => n);
  const warnings = report.warnings ?? [];
  const stats = readGlbStats(outPath);

  const issues = [];
  if (leaky.length > 0) issues.push(`leaky=[${leaky.join(',')}]`);
  if (warnings.length > 0) issues.push(`warnings=${warnings.length}`);
  if (m.maxTris && stats.tris > m.maxTris) issues.push(`tris>${m.maxTris}`);
  if (m.maxKb && stats.kb > m.maxKb) issues.push(`kb>${m.maxKb}`);

  const ok = issues.length === 0;
  if (!ok) failed = true;

  console.log(
    m.name.padEnd(18),
    String(m.layer).padStart(3),
    String(parts.length).padStart(5),
    String(stats.tris).padStart(6),
    stats.kb.toFixed(1).padStart(7),
    String(stats.materials).padStart(5),
    ok ? 'OK' : `FAIL (${issues.join('; ')})`
  );
  if (warnings.length > 0) {
    for (const w of warnings) console.log(`  warn: ${w}`);
  }
}

console.log('');
process.exit(failed ? 1 : 0);
