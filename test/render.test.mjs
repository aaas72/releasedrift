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
  const out = table([result('fine', 'OK'), unmapped, drifted, result('open', 'UNPROTECTED')], { color: false, unicode: false });
  const lines = out.split('\n');
  assert.match(lines[1], /^X DRIFTED\s+bad .*1 asset uploaded after publication on 2026-12-02 \(high confidence\)/);
  assert.match(lines[2], /UNPROTECTED\s+open/);
  assert.match(lines[3], /OK\s+fine/);
  assert.match(out, /1 tool not mapped to a GitHub repository: local/);
  assert.match(out, /X 1 drifted {2}· {2}! 1 unprotected {2}· {2}\+ 1 ok {2}· {2}\? 1 unknown/);
  assert.doesNotMatch(out, /\u001b\[/);
  assert.match(table([drifted], { color: true, unicode: true }), /\u001b\[31m/);
});
