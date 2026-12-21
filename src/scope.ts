import type { Result, Signal } from './types.js';

export interface Host { platform: string; arch: string }

const systems: [string, RegExp][] = [
  ['win32', /windows|win32|win64|(^|[^a-z])win([^a-z]|$)|\.exe$|\.msi$|\.msix$/],
  ['darwin', /darwin|macos|(^|[^a-z])mac([^a-z]|$)|osx|apple|\.dmg$|\.pkg$/],
  ['linux', /linux|\.deb$|\.rpm$|\.appimage$|musl/],
  ['freebsd', /freebsd/], ['openbsd', /openbsd/], ['netbsd', /netbsd/], ['android', /android/], ['sunos', /illumos|solaris/]
];
const machines: [string, RegExp][] = [
  ['x64', /x86_64|x86-64|amd64|x64|win64/],
  ['arm64', /arm64|aarch64/],
  ['ia32', /i[36]86|(^|[^a-z0-9_])386([^0-9]|$)|x86(?![_-]64)/],
  ['arm', /armv[5-7]|armhf|armel/],
  ['ppc64', /ppc64/], ['s390x', /s390x/], ['riscv64', /riscv64/], ['mips', /mips/], ['loong64', /loong/]
];

/**
 * True when an asset name says it is for another OS or CPU than this machine.
 * Names that say nothing about either (checksums, source archives) stay relevant.
 */
export function otherPlatform(name: string, host: Host): boolean {
  const lower = name.toLowerCase();
  const os = systems.filter(([, pattern]) => pattern.test(lower)).map(([id]) => id);
  if (os.length && !os.includes(host.platform)) return true;
  if (host.platform === 'darwin' && /universal/.test(lower)) return false;
  const cpu = machines.filter(([, pattern]) => pattern.test(lower)).map(([id]) => id);
  return cpu.length > 0 && !cpu.includes(host.arch);
}

const scoped = (signal: Signal) => signal.kind === 'snapshot-change' || signal.kind === 'late-update';

/** The file name the package manager says it downloaded, if it told us. */
function installedAsset(url?: string): string | undefined {
  if (!url) return undefined;
  try { return decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '') || undefined; } catch { return undefined; }
}

/**
 * Release changes only fail the check when they touch what was installed: a
 * binary from the release, for this OS and CPU. Changes to releases of tools
 * built from source, or to other platforms' files, become CHANGED warnings.
 * strict keeps the old behaviour: every change is drift.
 */
export function applyScope(results: Result[], strict = false, host: Host = { platform: process.platform, arch: process.arch }): Result[] {
  if (strict) return results;
  return results.map(result => {
    if (result.verdict !== 'DRIFTED') return result;
    const source = result.tool.evidence.install === 'source';
    // A map entry is often watched from a CI runner on another OS, for files
    // people download elsewhere, so every platform counts there.
    const anyPlatform = result.tool.evidence.discoverer === 'manual';
    // When the package manager names the exact file it downloaded, that file
    // is yours whatever its name or the install kind says, e.g. an Intel app
    // on an Apple Silicon Mac, or a tap formula that downloads a binary.
    const installed = installedAsset(result.tool.evidence.assetUrl);
    let demoted = 0;
    const signals = result.signals.map(signal => {
      if (signal.informational || !scoped(signal)) return signal;
      if (installed && signal.asset === installed) return signal;
      const scope: Signal['scope'] = source ? 'built-from-source' : !anyPlatform && signal.asset && otherPlatform(signal.asset, host) ? 'other-platform' : undefined;
      if (!scope) return signal;
      demoted++;
      return { ...signal, informational: true, scope };
    });
    if (!demoted) return result;
    const counted = signals.filter(signal => !signal.informational);
    if (counted.length) return { ...result, signals };
    const why = source
      ? 'Installed by building from source, so the changed release files were not what you installed; --strict counts them as drift'
      : 'Only files for other platforms changed; --strict counts them as drift';
    return { ...result, signals, verdict: 'CHANGED', confidence: undefined, reasons: [why, ...result.reasons] };
  });
}
