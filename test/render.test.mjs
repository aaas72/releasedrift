import assert from 'node:assert/strict';
import test from 'node:test';
import { detectStyle, table } from '../dist/render.js';

const result = (name, verdict, extra = {}) => ({ tool: { name, version: '1.0.0', source: { owner: 'o', repo: name }, evidence: { discoverer: 'manual', detail: 'test' } }, verdict, reasons: ['reason'], checked: [], unchecked: [], signals: [], ...extra });

test('colour follows the terminal and NO_COLOR', () => {
  assert.equal(detectStyle({ isTTY: false }, {}).color, false);
  assert.equal(detectStyle({ isTTY: true, columns: 80 }, {}).color, true);
  assert.equal(detectStyle({ isTTY: true, columns: 80 }, { NO_COLOR: '' }).color, false);
  assert.equal(detectStyle({ isTTY: false }, { FORCE_COLOR: '1' }).color, true);
});

test('table puts problems first, collapses unmapped tools and summarises', () => {
  const unmapped = { ...result('local', 'UNKNOWN'), tool: { name: 'local', version: '1', evidence: { discoverer: 'homebrew', detail: 'x' } } };
  const drifted = result('bad', 'DRIFTED', { confidence: 'high', signals: [{ kind: 'late-update', asset: 'a', detail: 'a: uploaded 2026-12-02T00:00:00Z, more than 10m after publication', confidence: 'high' }] });
  const out = table([result('fine', 'OK'), unmapped, drifted, result('open', 'UNPROTECTED')], { color: false, unicode: false }, true);
  const lines = out.split('\n');
  assert.match(lines[1], /^X DRIFTED\s+bad .*1 asset uploaded late on 2026-12-02, high confidence/);
  assert.match(lines[2], /UNPROTECTED\s+open/);
  assert.match(lines[3], /OK\s+fine/);
  assert.match(out, /\? 1 not on GitHub: local/);
  assert.match(out, /X 1 drifted {2}· {2}! 1 unprotected {2}· {2}\+ 1 ok {2}· {2}\? 1 unknown/);
  assert.doesNotMatch(out, /\u001b\[/);
  assert.match(table([drifted], { color: true, unicode: true }), /\u001b\[31m/);
});

test('narrow terminals drop columns instead of wrapping', () => {
  const rows = [result('a-rather-long-tool-name', 'UNPROTECTED'), result('bad', 'DRIFTED', { confidence: 'high', signals: [{ kind: 'late-update', asset: 'a', detail: 'a: uploaded 2026-12-02T00:00:00Z, more than 10m after publication', confidence: 'high' }] })];
  for (const width of [60, 80, 100]) {
    const out = table(rows, { color: false, unicode: true, width }, true);
    for (const line of out.split('\n')) assert.ok(line.length < width, `${width}: ${line}`);
  }
  assert.match(table(rows, { color: false, unicode: true, width: 160 }, true).split('\n')[0], /SOURCE/);
  assert.doesNotMatch(table(rows, { color: false, unicode: true, width: 80 }, true).split('\n')[0], /SOURCE/);
});

test('default table groups unprotected and OK tools into one line each', () => {
  const rows = [result('fine', 'OK'), ...Array.from({ length: 30 }, (_, i) => result(`open${i}`, 'UNPROTECTED')), result('gone', 'UNKNOWN', { reasons: ['No GitHub release found for tag v1'] })];
  const out = table(rows, { color: false, unicode: false, width: 80 });
  assert.doesNotMatch(out, /^! UNPROTECTED/m);
  assert.match(out, /^\? UNKNOWN\s+gone .*no GitHub release found/m);
  assert.match(out, /^! 30 mutable: open0, open1, .*, and \d+ more$/m);
  assert.match(out, /^\+ 1 immutable: fine$/m);
  assert.match(out, /--all lists every tool/);
  for (const line of out.split('\n')) assert.ok(line.length < 80, line);
});
