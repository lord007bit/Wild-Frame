// Bundle-size budget check.
//
// Runs after `npm run build` and fails if the single-file production bundle
// exceeds the documented budgets (see PERF.md). Keeps the payload honest as the
// codebase grows. Usage: node scripts/check-budget.mjs
import { readFileSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const file = join(__dirname, '..', 'dist', 'index.html');

// Budgets (bytes). Raw and gzipped size of the single-file build.
const RAW_BUDGET = 1_300 * 1024; // 1.3 MB
const GZIP_BUDGET = 350 * 1024;  // 350 kB

if (!existsSync(file)) {
  console.error('✗ dist/index.html not found — run `npm run build` first.');
  process.exit(1);
}

const raw = readFileSync(file);
const gz = gzipSync(raw);
const kb = (n) => (n / 1024).toFixed(1) + ' kB';

console.log('Bundle budget report');
console.log(`  raw:   ${kb(raw.length)} / ${kb(RAW_BUDGET)} budget`);
console.log(`  gzip:  ${kb(gz.length)} / ${kb(GZIP_BUDGET)} budget`);

let ok = true;
if (raw.length > RAW_BUDGET) {
  console.error(`✗ raw bundle exceeds budget by ${kb(raw.length - RAW_BUDGET)}`);
  ok = false;
}
if (gz.length > GZIP_BUDGET) {
  console.error(`✗ gzipped bundle exceeds budget by ${kb(gz.length - GZIP_BUDGET)}`);
  ok = false;
}

if (ok) console.log('✓ within budget');
process.exit(ok ? 0 : 1);
