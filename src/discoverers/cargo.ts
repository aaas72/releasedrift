import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import type { Discoverer, InstalledTool, Source } from '../types.js';
import { githubSource } from './shared.js';

function parseRepository(toml: string): Source | undefined {
  const match = /^repository\s*=\s*["'](https:\/\/github\.com\/[^"']+)["']/m.exec(toml);
  return match ? githubSource(match[1]) : undefined;
}

async function cachedSource(crate: string, version: string, home: string): Promise<Source | undefined> {
  const root = join(home, 'registry', 'src');
  let indexes: string[];
  try { indexes = await readdir(root); } catch { return undefined; }
  for (const index of indexes) {
    try {
      const toml = await readFile(join(root, index, `${crate}-${version}`, 'Cargo.toml'), 'utf8');
      const source = parseRepository(toml);
      if (source) return source;
    } catch { /* No local crate metadata. */ }
  }
  return undefined;
}

export async function parseCargo(input: unknown, home: string): Promise<InstalledTool[]> {
  const installs = (input as { installs?: Record<string, unknown> }).installs ?? {};
  const found: InstalledTool[] = [];
  for (const key of Object.keys(installs)) {
    const match = /^(.+)\s+(\S+)\s+\((.+)\)$/.exec(key);
    if (!match) continue;
    const [, name, version, origin] = match;
    const source = origin.startsWith('git+') ? githubSource(origin.slice(4).split('#')[0]) : await cachedSource(name, version, home);
    found.push({ name, version, source, evidence: { discoverer: 'cargo', install: 'source', detail: source ? `Cargo install ${origin}` : `Cargo install ${origin}; GitHub repository not found in local metadata` } });
  }
  return found;
}

export const cargo: Discoverer = {
  name: 'cargo',
  async discover() {
    const home = process.env.CARGO_HOME || join(homedir(), '.cargo');
    try { return await parseCargo(JSON.parse(await readFile(join(home, '.crates2.json'), 'utf8')), home); }
    catch (error: any) { if (error?.code === 'ENOENT') return []; throw new Error(`Cargo discovery failed: ${error.message}`); }
  }
};
