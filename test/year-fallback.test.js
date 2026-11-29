'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const htmlPath = path.join(__dirname, '..', 'www', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');

// Extract all inline scripts (excluding external <script src=...>) and verify JS syntax
const scriptMatches = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
assert(scriptMatches.length > 0, 'Expected inline <script> in www/index.html');
const mainScript = scriptMatches[scriptMatches.length - 1][1];
new vm.Script(mainScript, { filename: 'www/index.html' });

// Extract helpers directly from www/index.html to test the real code (not a copy)
function extractFn(name) {
  const m = mainScript.match(new RegExp(`function ${name}\\([^)]*\\)\\{[\\s\\S]*?\\n  \\}`));
  assert(m, `Function ${name} not found in www/index.html`);
  return m[0];
}

const sandbox = {};
vm.runInNewContext(
  [
    extractFn('normCode'),
    extractFn('gvizCellStr'),
    extractFn('extractYearFromSpn'),
    extractFn('findGvizCol'),
  ].join('\n') + '\nthis.exports = { normCode, gvizCellStr, extractYearFromSpn, findGvizCol };',
  sandbox
);

const { normCode, gvizCellStr, extractYearFromSpn, findGvizCol } = sandbox.exports;

// 1. Year fallback extraction cases (including real sheet fixtures)
const maxYear = new Date().getFullYear() + 1;
assert.strictEqual(extractYearFromSpn('A01N-20200517'), '2020');
assert.strictEqual(extractYearFromSpn('C41/X001237323/RYX-6502'), ''); // 0121260200 -> no year, keep blank
assert.strictEqual(extractYearFromSpn('C34/X000449039/EYX-2042'), ''); // 0151180380 -> model number, not 2042
assert.strictEqual(extractYearFromSpn('C95/X000861129/UEYX-2098'), ''); // model number, not 2098
assert.strictEqual(extractYearFromSpn('A69/X000899477/UEYX-2026'), ''); // model number, not year
assert.strictEqual(extractYearFromSpn('YW309/BW/UWYX-2025'), '');      // model number, not year
assert.strictEqual(extractYearFromSpn('F11/X000817385/05E2030112'), ''); // future/serial > maxYear
assert.strictEqual(extractYearFromSpn('C5/X001018756/2024-081702'), '2024');
assert.strictEqual(extractYearFromSpn('QZ36/X000904514/2023-1027'), '2023');
assert.strictEqual(extractYearFromSpn('YW61/E10710/E2023100407-1'), '2023');
assert.strictEqual(extractYearFromSpn('YW32/X001055379/20241103-1'), '2024');
assert.strictEqual(extractYearFromSpn('A24/X000876487/PS2020-5152'), '2020');
assert.strictEqual(extractYearFromSpn('A27/E2026020600/JEYX-5289'), '2026');
assert.strictEqual(extractYearFromSpn('F8/X000895265/2019-31B'), '2019');
assert.strictEqual(extractYearFromSpn(`TEST-${maxYear + 1}0101`), '');
assert.strictEqual(extractYearFromSpn(''), '');
assert.strictEqual(extractYearFromSpn(null), '');

// 2. Column & cell helpers
assert.strictEqual(normCode('0121260200'), '121260200');
assert.strictEqual(gvizCellStr({ v: 2021.0, f: '2021' }), '2021');
assert.strictEqual(gvizCellStr(null), '');
assert.strictEqual(gvizCellStr(undefined), '');

const gvizCols = [
  { id: 'B', label: 'Packing List' },
  { id: 'C', label: 'Tahun' },
  { id: 'D', label: 'Supplier Part Number' },
  { id: 'E', label: 'Name' },
  { id: 'F', label: 'Item Name' },
];
assert.strictEqual(findGvizCol(gvizCols, 'D', ['supplier part number'], 3), 2);
assert.strictEqual(findGvizCol([], 'D', ['supplier part number'], 3), 3);

// 3. Version alignment between www/index.html and package.json
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
const verMatch = mainScript.match(/var APP_VERSION = '([^']+)';/);
assert(verMatch, 'APP_VERSION not found in www/index.html');
assert.strictEqual(verMatch[1], pkg.version, 'APP_VERSION must match package.json version');

console.log('year-fallback.test.js: all checks passed');
