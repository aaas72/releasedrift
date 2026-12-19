import assert from 'node:assert/strict';
import { readFile, mkdtemp, writeFile, chmod } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { assess, audit } from '../dist/audit.js';
import { GitHubClient } from '../dist/github.js';
import { compareLedger, readLedger, writeSnapshot } from '../dist/ledger.js';
import { parseHomebrew } from '../dist/discoverers/homebrew.js';
import { parseGoBuildInfo } from '../dist/discoverers/go.js';
import { parseCargo } from '../dist/discoverers/cargo.js';
import { parseMap } from '../dist/discoverers/manual.js';

const release = JSON.parse(await readFile(new URL('./fixtures/release.json', import.meta.url), 'utf8'));
const ovhStyle = JSON.parse(await readFile(new URL('./fixtures/ovh-style-release.json', import.meta.url), 'utf8'));
const goreleaserGrace = JSON.parse(await readFile(new URL('./fixtures/goreleaser-grace-release.json', import.meta.url), 'utf8'));
const tool = { name: 'tool', version: '1.2.3', source: { owner: 'acme', repo: 'tool' }, evidence: { discoverer: 'manual', detail: 'test' } };
const copy = () => structuredClone(release);

test('reports mutable releases and missing metadata honestly', () => {
  assert.equal(assess(tool, copy()).verdict, 'UNPROTECTED');
  const missing = copy();
  delete missing.published_at;
  delete missing.assets[0].digest;
  assert.equal(assess(tool, missing).verdict, 'UNPROTECTED');
  assert.match(assess(tool, missing).unchecked.join(' '), /published_at missing/);
  assert.match(assess(tool, missing).unchecked.join(' '), /digest unavailable/);
});

test('detects late updates and a different uploader', () => {
  const late = copy();
  late.assets[0].updated_at = '2026-10-19T10:11:01Z';
  assert.equal(assess(tool, late).verdict, 'DRIFTED');
  assert.equal(assess(tool, late).confidence, 'medium');
  assert.equal(assess(tool, late, 12).verdict, 'UNPROTECTED');
  const uploader = copy();
  uploader.assets[0].uploader.login = 'stranger';
  const uploaderOnly = assess(tool, uploader);
  assert.equal(uploaderOnly.verdict, 'UNPROTECTED');
  assert.equal(uploaderOnly.signals[0].kind, 'different-uploader');
  assert.equal(uploaderOnly.signals[0].confidence, 'low');
  assert.match(uploaderOnly.reasons.join(' '), /uploaded by stranger/);
  const lateBot = copy();
  lateBot.assets[0].updated_at = '2026-10-19T10:11:01Z';
  lateBot.assets[0].uploader.login = 'github-actions[bot]';
  assert.equal(assess(tool, lateBot).verdict, 'DRIFTED');
  assert.equal(assess(tool, lateBot).confidence, 'medium');
  const lateHuman = copy();
  lateHuman.assets[0].updated_at = '2026-10-19T10:11:01Z';
  lateHuman.assets[0].uploader.login = 'stranger';
  assert.equal(assess(tool, lateHuman).confidence, 'high');
});

test('OVH-style replacement weeks after publish is high confidence DRIFTED', () => {
  const result = assess({ ...tool, version: 'v0.15.0' }, ovhStyle);
  assert.equal(result.verdict, 'DRIFTED');
  assert.equal(result.confidence, 'high');
  assert.deepEqual(result.signals.map(signal => signal.kind), ['late-update', 'different-uploader']);
  assert.equal(result.signals[0].confidence, 'high');
});

test('re-upload inside the grace window has no drift signal', () => {
  const result = assess(tool, goreleaserGrace);
  assert.equal(result.verdict, 'OK');
  assert.equal(result.signals.length, 0);
});

test('compares Homebrew hash only with the matching asset URL', () => {
  const brew = { ...tool, evidence: { discoverer: 'homebrew', detail: 'test', assetUrl: release.assets[0].browser_download_url, sha256: 'b'.repeat(64) } };
  assert.equal(assess(brew, copy()).verdict, 'MISMATCH');
  brew.evidence.assetUrl = 'https://github.com/acme/tool/archive/v1.2.3.tar.gz';
  assert.equal(assess(brew, copy()).verdict, 'UNPROTECTED');
  const archive = copy();
  archive.assets[0].browser_download_url = brew.evidence.assetUrl;
  assert.equal(assess(brew, archive).verdict, 'UNPROTECTED');
});

test('reports immutable metadata without claiming byte verification', () => {
  const immutable = copy();
  immutable.immutable = true;
  const result = assess(tool, immutable);
  assert.equal(result.verdict, 'OK');
  assert.match(result.unchecked.join(' '), /installed binary bytes not hashed/);
});

test('GitHub client makes one tag request and shares duplicates', async () => {
  const paths = [];
  const request = async (url, init) => {
    const path = new URL(url).pathname;
    paths.push(path);
    assert.equal(init.headers.Authorization, 'Bearer test-token');
    return new Response(JSON.stringify(release), { status: 200 });
  };
  const client = new GitHubClient(request, 'test-token');
  const results = await audit([tool, tool], client);
  assert.equal(results[0].verdict, 'UNPROTECTED');
  assert.equal(paths.length, 1);
  assert.equal(paths[0], '/repos/acme/tool/releases/tags/1.2.3');
});

test('ETag cache sends conditional request and accepts 304', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'releasedrift-etag-'));
  const path = join(dir, 'cache.json');
  const requests = [];
  const request = async (_url, init) => {
    requests.push(init.headers);
    return requests.length === 1
      ? new Response(JSON.stringify(release), { status: 200, headers: { etag: '"abc"' } })
      : new Response(null, { status: 304 });
  };
  const first = new GitHubClient(request, 'test-token', path);
  assert.equal((await first.release(tool.source, 'v1.2.3')).tag_name, 'v1.2.3');
  await first.saveCache();
  const second = new GitHubClient(request, 'test-token', path);
  assert.equal((await second.release(tool.source, 'v1.2.3')).tag_name, 'v1.2.3');
  assert.equal(requests[1]['If-None-Match'], '"abc"');
});

test('rate limit error is explicit and marks the result incomplete', async () => {
  const request = async () => new Response(null, { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1790000000' } });
  const result = (await audit([tool], new GitHubClient(request, '')))[0];
  assert.equal(result.verdict, 'UNKNOWN');
  assert.equal(result.error, true);
  assert.match(result.reasons[0], /rate limit reached/);
  assert.match(result.reasons[0], /GITHUB_TOKEN/);
});

test('authentication prefers GITHUB_TOKEN and falls back to gh auth token', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'releasedrift-gh-'));
  const command = join(dir, 'gh');
  await writeFile(command, '#!/bin/sh\nprintf "fixture-token\\n"\n');
  await chmod(command, 0o755);
  const args = ['--input-type=module', '-e', 'import {authToken} from "./dist/github.js"; process.stdout.write(await authToken())'];
  const base = { ...process.env, PATH: dir };
  const fromEnv = spawnSync(process.execPath, args, { env: { ...base, GITHUB_TOKEN: 'env-token' }, encoding: 'utf8' });
  assert.equal(fromEnv.stdout, 'env-token');
  const fromGh = spawnSync(process.execPath, args, { env: { ...base, GITHUB_TOKEN: '' }, encoding: 'utf8' });
  assert.equal(fromGh.stdout, 'fixture-token');
});

test('audit limits concurrent GitHub requests', async () => {
  let active = 0;
  let peak = 0;
  const client = { release: async () => {
    active++;
    peak = Math.max(peak, active);
    await new Promise(resolve => setTimeout(resolve, 5));
    active--;
    return release;
  } };
  await audit(Array.from({ length: 20 }, (_, i) => ({ ...tool, name: `tool-${i}` })), client);
  assert.equal(peak, 4);
});

test('snapshot detects digest changes and removed assets', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'releasedrift-test-'));
  const path = join(dir, 'ledger.json');
  await writeSnapshot([assess(tool, copy())], path);
  const ledger = await readLedger(path);
  const changed = copy();
  changed.assets[0].digest = `sha256:${'b'.repeat(64)}`;
  assert.equal(compareLedger([assess(tool, changed)], ledger)[0].verdict, 'DRIFTED');
  const removed = copy();
  removed.assets = [];
  assert.equal(compareLedger([assess(tool, removed)], ledger)[0].verdict, 'DRIFTED');
});

test('discoverers parse local metadata without network', async () => {
  const url = release.assets[0].browser_download_url;
  const brew = parseHomebrew({ formulae: [{ name: 'tool', versions: { stable: '1.2.3' }, installed: [{ version: '1.2.3' }], urls: { stable: { url, checksum: 'a'.repeat(64) } } }], casks: [{ token: 'older', version: '2.0.0', installed: '1.0.0', url, sha256: 'b'.repeat(64) }] });
  assert.equal(brew[0].evidence.sha256, 'a'.repeat(64));
  assert.equal(brew[1].version, '1.0.0');
  assert.equal(brew[1].evidence.sha256, undefined);
  assert.equal(parseGoBuildInfo('tool', 'tool: go1.23\n\tpath\tgithub.com/acme/tool/cmd/tool\n\tmod\tgithub.com/acme/tool\tv1.2.3\n').source.repo, 'tool');
  const cargo = await parseCargo({ installs: { 'tool 1.2.3 (git+https://github.com/acme/tool#abc)': {} } }, tmpdir());
  assert.equal(cargo[0].source.owner, 'acme');
  assert.equal(parseMap('tool: acme/tool@v1.2.3\n', 'map.yml')[0].version, 'v1.2.3');
});
