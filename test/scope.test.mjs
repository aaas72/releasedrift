import assert from 'node:assert/strict';
import test from 'node:test';
import { applyScope, otherPlatform } from '../dist/scope.js';

const mac = { platform: 'darwin', arch: 'arm64' };
const linux = { platform: 'linux', arch: 'x64' };

test('asset names for another OS or CPU are recognised', () => {
  assert.equal(otherPlatform('tool_1.0_windows_amd64.zip', mac), true);
  assert.equal(otherPlatform('tool.exe', mac), true);
  assert.equal(otherPlatform('tool-x86_64-pc-windows-msvc.zip', linux), true);
  assert.equal(otherPlatform('tool_1.0_darwin_arm64.tar.gz', mac), false);
  assert.equal(otherPlatform('tool_1.0_darwin_amd64.tar.gz', mac), true);
  assert.equal(otherPlatform('tool-aarch64-apple-darwin.tar.gz', mac), false);
  assert.equal(otherPlatform('tool-x86_64-unknown-linux-musl.tar.gz', linux), false);
  assert.equal(otherPlatform('tool_linux_arm64.deb', linux), true);
  assert.equal(otherPlatform('tool-macos-universal.zip', mac), false);
  // Names that do not say, such as checksums and source archives, always count.
  assert.equal(otherPlatform('checksums.txt', mac), false);
  assert.equal(otherPlatform('tool-1.0.tar.gz', linux), false);
});

const change = asset => ({ kind: 'snapshot-change', asset, detail: `${asset}: replaced`, confidence: 'high', change: { asset, type: 'replaced', fields: ['digest'] } });
const result = (install, ...assets) => ({ tool: { name: 'tool', version: '1.0', source: { owner: 'acme', repo: 'tool' }, evidence: { discoverer: install === 'source' ? 'go' : 'scoop', detail: '', install } }, tag: 'v1.0', verdict: 'DRIFTED', confidence: 'high', reasons: assets.map(asset => `${asset}: replaced`), checked: [], unchecked: [], signals: assets.map(change) });

test('only files this machine could have installed fail the check', () => {
  const [foreign] = applyScope([result('binary', 'tool_windows_amd64.exe')], false, mac);
  assert.equal(foreign.verdict, 'CHANGED');
  assert.equal(foreign.signals[0].scope, 'other-platform');
  assert.equal(foreign.signals[0].informational, true);
  const [mixed] = applyScope([result('binary', 'tool_windows_amd64.exe', 'tool_darwin_arm64.tar.gz')], false, mac);
  assert.equal(mixed.verdict, 'DRIFTED');
  assert.equal(mixed.signals.filter(signal => !signal.informational).length, 1);
  const [checksums] = applyScope([result('binary', 'checksums.txt')], false, mac);
  assert.equal(checksums.verdict, 'DRIFTED');
});

test('map entries count every platform, since CI often watches files used elsewhere', () => {
  const mapped = result('binary', 'tool_windows_amd64.exe');
  mapped.tool.evidence.discoverer = 'manual';
  assert.equal(applyScope([mapped], false, linux)[0].verdict, 'DRIFTED');
});

test('tools built from source get a warning, and --strict keeps it drift', () => {
  const [source] = applyScope([result('source', 'tool_darwin_arm64.tar.gz')], false, mac);
  assert.equal(source.verdict, 'CHANGED');
  assert.equal(source.signals[0].scope, 'built-from-source');
  assert.match(source.reasons[0], /building from source/);
  const [strict] = applyScope([result('source', 'tool_darwin_arm64.tar.gz')], true, mac);
  assert.equal(strict.verdict, 'DRIFTED');
  const deleted = { ...result('source'), signals: [{ kind: 'release-deleted', detail: 'v1.0: release deleted since snapshot', confidence: 'high' }] };
  assert.equal(applyScope([deleted], false, mac)[0].verdict, 'DRIFTED');
});

test('the exact file a package manager downloaded always counts', () => {
  const withUrl = (install, discoverer, url, ...assets) => {
    const value = result(install, ...assets);
    value.tool.evidence = { ...value.tool.evidence, discoverer, assetUrl: url };
    return value;
  };
  // An Intel-only cask on an Apple Silicon Mac.
  const cask = withUrl('binary', 'homebrew', 'https://github.com/acme/app/releases/download/v2.0.0/App-2.0.0-x86_64.dmg', 'App-2.0.0-x86_64.dmg');
  assert.equal(applyScope([cask], false, mac)[0].verdict, 'DRIFTED');
  // Scoop installed the x64 build on Windows on ARM.
  const scoop = withUrl('binary', 'scoop', 'https://github.com/acme/tool/releases/download/v1.0/tool_windows_amd64.zip', 'tool_windows_amd64.zip');
  assert.equal(applyScope([scoop], false, { platform: 'win32', arch: 'arm64' })[0].verdict, 'DRIFTED');
  // A tap formula that downloads a ready-made binary from the release.
  const tap = withUrl('source', 'homebrew', 'https://github.com/acme/tool/releases/download/v1.0/tool_darwin_arm64.tar.gz', 'tool_darwin_arm64.tar.gz');
  assert.equal(applyScope([tap], false, mac)[0].verdict, 'DRIFTED');
  // Other files in the same release are still set aside.
  const other = withUrl('binary', 'homebrew', 'https://github.com/acme/app/releases/download/v2.0.0/App-2.0.0-x86_64.dmg', 'App-2.0.0-windows.exe');
  assert.equal(applyScope([other], false, mac)[0].verdict, 'CHANGED');
  const mixed = withUrl('source', 'homebrew', 'https://github.com/acme/tool/releases/download/v1.0/tool-1.0.tar.gz', 'tool-1.0.tar.gz', 'tool-1.0.tar.gz.sig');
  const [scoped] = applyScope([mixed], false, mac);
  assert.equal(scoped.verdict, 'DRIFTED');
  assert.equal(scoped.signals.filter(signal => !signal.informational).length, 1);
});
