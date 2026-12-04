import { canonicalClues, experimentWith, generateWith } from '../src/generator.mjs';
import { loadExact } from '../src/exact.mjs';
import { CONFIG, SIZES } from '../src/quality.mjs';
import { createHash } from 'node:crypto';
import { arch, cpus, platform, release } from 'node:os';

const size = Number(process.argv[2] ?? 12);
const count = Number(process.argv[3] ?? 100);
if (!SIZES.includes(size) || !Number.isInteger(count) || count < 1) throw new Error('Use npm run benchmark -- <size> <seed count>');
const stage = process.argv[4] ?? 'E';
const module = await loadExact();
const rows = [];
console.log(JSON.stringify({ size, count, stage, config: CONFIG, cpu: cpus()[0]?.model, platform: platform(), release: release(), arch: arch(),
  node: process.version, solver: 'cadical-wasm 0.1.2', warmModule: true }));
for (let i = 0; i < count; i++) {
  const seed = `bench-${i}`, start = performance.now();
  const { puzzle, stats } = stage === 'E' ? generateWith(module, size, seed) : experimentWith(module, size, seed, stage);
  const row = { seed, ms: Math.round(performance.now() - start), success: Boolean(puzzle), ...stats,
    difficulty: puzzle?.difficulty, quality: puzzle?.quality,
    hash: puzzle && createHash('sha256').update(JSON.stringify(canonicalClues(puzzle.clues))).digest('hex') };
  rows.push(row);
  console.log(JSON.stringify(row));
}
const success = rows.filter((row) => row.success);
const times = success.map(({ ms }) => ms).sort((a, b) => a - b);
const percentile = (p) => times[Math.ceil(times.length * p) - 1] ?? null;
console.log(JSON.stringify({ size, count, stage, passed: success.length, failed: count - success.length,
  p50: percentile(.5), p90: percentile(.9), p95: percentile(.95), max: percentile(1),
  failureMs: rows.filter((row) => !row.success).map(({ ms }) => ms),
  distinct: new Set(success.map(({ hash }) => hash)).size }));
