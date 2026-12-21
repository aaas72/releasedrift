import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import type { Discoverer, InstalledTool } from '../types.js';

const execFileAsync = promisify(execFile);

export function parseGoBuildInfo(name: string, stdout: string): InstalledTool | undefined {
  const lines = stdout.split(/\r?\n/);
  const moduleLine = lines.find(line => /^\s*mod\s+/.test(line));
  const pathLine = lines.find(line => /^\s*path\s+/.test(line));
  const parts = moduleLine?.trim().split(/\s+/);
  const path = parts?.[1] ?? pathLine?.trim().split(/\s+/)[1];
  const version = parts?.[2];
  if (!path || !version) return undefined;
  const match = /^github\.com\/([^/]+)\/([^/]+)/.exec(path);
  return { name, version, source: match ? { owner: match[1], repo: match[2] } : undefined,
    evidence: { discoverer: 'go', install: 'source', detail: `Go module ${path}; build info read with go version -m` } };
}

export const goBinaries: Discoverer = {
  name: 'go',
  async discover() {
    const dir = process.env.GOBIN || join(process.env.GOPATH?.split(process.platform === 'win32' ? ';' : ':')[0] || join(homedir(), 'go'), 'bin');
    let names: string[];
    try { names = await readdir(dir); } catch (error: any) { if (error?.code === 'ENOENT') return []; throw error; }
    const results: InstalledTool[] = [];
    for (const name of names) {
      try {
        // go version -m reads build metadata. It does not execute the target binary.
        const { stdout } = await execFileAsync('go', ['version', '-m', join(dir, name)], { timeout: 3000, maxBuffer: 1024 * 1024 });
        const tool = parseGoBuildInfo(name, stdout);
        if (tool) results.push(tool);
      } catch (error: any) {
        if (error?.code === 'ENOENT') {
          // Without go, build info cannot be read; say so rather than skip quietly.
          process.stderr.write(`Discovery: go is not installed, so ${names.length} file${names.length === 1 ? '' : 's'} in ${dir} could not be checked.\n`.replace(dir, dir.replace(homedir(), '~')));
          break;
        }
      }
    }
    return results;
  }
};
