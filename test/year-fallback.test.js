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
    extractFn('findGvizCol'),
    extractFn('gvizPlRangeRow'),
  ].join('\n') + '\nthis.exports = { normCode, gvizCellStr, findGvizCol, gvizPlRangeRow };',
  sandbox
);

const { normCode, gvizCellStr, findGvizCol, gvizPlRangeRow } = sandbox.exports;

// 1. Column & cell helpers
assert.strictEqual(normCode('0121260200'), '121260200');
assert.strictEqual(gvizCellStr({ v: 2021.0, f: '2021' }), '2021');
assert.strictEqual(gvizCellStr(null), '');
assert.strictEqual(gvizCellStr(undefined), '');

// The filtered response reports null C because the sheet merges C across this group.
const filteredFixture = { c: [{ v: 'XP - 11 AIR' }, null, { v: 'C41/X001237323/RYX-6502' }, { v: '0121260200' }, { v: 'XP CCN MT BARIS MTF PITA BJ LD MAS' }] };
assert.strictEqual(gvizCellStr(filteredFixture.c[1]), '');

// Confirmed public gviz range response for B63570:F63570 with headers=0.
// Range retrieval materializes the merged C value; it is the only source for Tahun.
const mergedRangeFixture = { c: [{ v: 'XP - 11 AIR' }, { v: '2026' }, { v: 'C41/X001237323/RYX-6502' }, { v: '0121260200' }, { v: 'XP CCN MT BARIS MTF PITA BJ LD MAS' }] };
assert.strictEqual(JSON.stringify(gvizPlRangeRow(mergedRangeFixture)), JSON.stringify(
  { kolian: 'XP - 11 AIR', tahun: '2026', spn: 'C41/X001237323/RYX-6502', kode: '0121260200', deskripsi: 'XP CCN MT BARIS MTF PITA BJ LD MAS' }
));
assert(mainScript.includes("range: 'E' + first + ':E' + middle"), 'Lookup must locate the physical row before reading merged cells');
assert(mainScript.includes("range: 'B' + sheetRow + ':F' + sheetRow"), 'Lookup must retrieve Tahun from the matched physical row range');
assert(mainScript.includes('headers: 0'), 'Range requests must not consume the matched row as a header');
assert(mainScript.includes('var tahun = gvizCellStr(c[idxC]);'), 'Direct lookup must read year from PACKING LIST column C');
assert(!mainScript.includes('extractYearFromSpn'), 'Direct lookup must not infer a year from Supplier Part Number');
assert(!mainScript.includes('function extractYearFromUrl('), 'Direct lookup must not derive a year from URLs or Item Name');
assert(!mainScript.includes('extractYearFromUrl(gvizCellStr(c[idxF]))'), 'Item Name must never be used as a year source');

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
