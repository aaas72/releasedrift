import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import type { Asset, Result } from './types.js';

export interface LedgerAsset { name: string; id?: number; digest?: string | null; created_at?: string | null; updated_at?: string | null }
export interface LedgerRelease { captured_at: string; assets: LedgerAsset[] }
export interface Ledger { version: 1; releases: Record<string, LedgerRelease> }

export const defaultLedgerPath = () => join(process.env.RELEASEDRIFT_HOME || join(homedir(), '.releasedrift'), 'ledger.json');
export const releaseKey = (result: Result) => `${result.tool.source!.owner}/${result.tool.source!.repo}@${result.tag}`;

export async function readLedger(path = defaultLedgerPath()): Promise<Ledger | undefined> {
  try {
    const data = JSON.parse(await readFile(path, 'utf8'));
    if (data.version !== 1 || typeof data.releases !== 'object' || !data.releases) throw new Error('Unsupported ledger format');
    return data;
  } catch (error: any) {
    if (error?.code === 'ENOENT') return undefined;
    throw new Error(`Could not read ledger ${path}: ${error.message}`);
  }
}

export async function writeSnapshot(results: Result[], path = defaultLedgerPath()): Promise<number> {
  const ledger = await readLedger(path) ?? { version: 1 as const, releases: {} };
  let count = 0;
  for (const result of results) {
    if (!result.release || !result.tool.source || !result.tag || !Array.isArray(result.release.assets)) continue;
    ledger.releases[releaseKey(result)] = {
      captured_at: new Date().toISOString(),
      assets: result.release.assets.map(({ name, id, digest, created_at, updated_at }) => ({ name, id, digest, created_at, updated_at }))
    };
    count++;
  }
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify(ledger, null, 2) + '\n', { mode: 0o600 });
  await rename(temporary, path);
  return count;
}

function changes(oldAssets: LedgerAsset[], liveAssets: Asset[]): string[] {
  const old = new Map(oldAssets.map(asset => [asset.name, asset]));
  const live = new Map(liveAssets.map(asset => [asset.name, asset]));
  const found: string[] = [];
  for (const [name, before] of old) {
    const now = live.get(name);
    if (!now) { found.push(`${name}: asset removed since snapshot`); continue; }
    for (const field of ['digest', 'created_at', 'updated_at', 'id'] as const) {
      if (before[field] != null && before[field] !== now[field]) found.push(`${name}: ${field} changed or became unavailable since snapshot`);
    }
  }
  for (const name of live.keys()) if (!old.has(name)) found.push(`${name}: asset added since snapshot`);
  return found;
}

export function compareLedger(results: Result[], ledger?: Ledger): Result[] {
  return results.map(result => {
    if (!ledger) return { ...result, unchecked: [...result.unchecked, 'no local snapshot; run releasedrift snapshot to establish a baseline'] };
    if (!result.release || !result.tag || !result.tool.source) return result;
    const before = ledger.releases[releaseKey(result)];
    if (!before) return { ...result, unchecked: [...result.unchecked, 'no local snapshot for this release'] };
    const differences = changes(before.assets, result.release.assets ?? []);
    if (!differences.length) return { ...result, checked: [...result.checked, 'local snapshot asset names, IDs, digests and timestamps'] };
    return { ...result, verdict: 'DRIFTED', confidence: 'high', signals: [...differences.map(detail => ({ kind: 'snapshot-change' as const, detail, confidence: 'high' as const })), ...result.signals], reasons: [...differences, ...result.reasons], checked: [...result.checked, 'local snapshot asset names, IDs, digests and timestamps'] };
  });
}
