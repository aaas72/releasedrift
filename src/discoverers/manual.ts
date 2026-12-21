import { readFile } from 'node:fs/promises';
import { isAbsolute, relative } from 'node:path';
import type { InstalledTool } from '../types.js';

// Show map files inside the working directory by relative path, so output
// shared from a project does not include the user's home directory.
function displayPath(file: string): string {
  const rel = relative(process.cwd(), file);
  return rel && !rel.startsWith('..') && !isAbsolute(rel) ? rel : file;
}

export function parseMap(content: string, path: string): InstalledTool[] {
  const file = displayPath(path);
  const found: InstalledTool[] = [];
  for (const [index, raw] of content.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const match = /^([\w.-]+)\s*:\s*([\w.-]+)\/([\w.-]+)@([^\s#]+)(?:\s+#.*)?$/.exec(line);
    if (!match) throw new Error(`${file}:${index + 1}: expected name: owner/repo@version`);
    found.push({ name: match[1], version: match[4], source: { owner: match[2], repo: match[3] }, evidence: { discoverer: 'manual', install: 'binary', detail: `${file}:${index + 1}` } });
  }
  return found;
}

export async function manualMap(file: string, optional = false): Promise<InstalledTool[]> {
  try { return parseMap(await readFile(file, 'utf8'), file); }
  catch (error: any) { if (optional && error?.code === 'ENOENT') return []; throw error; }
}
