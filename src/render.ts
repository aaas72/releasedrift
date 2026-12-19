import type { Result, Signal, Verdict } from './types.js';

export interface Style { color: boolean; unicode: boolean; width?: number }

/** Colour only for a terminal, never when NO_COLOR is set; FORCE_COLOR overrides. */
export function detectStyle(stream: NodeJS.WriteStream, env: NodeJS.ProcessEnv = process.env): Style {
  const forced = env.FORCE_COLOR !== undefined && env.FORCE_COLOR !== '0';
  const color = forced || (!!stream.isTTY && env.NO_COLOR === undefined && env.TERM !== 'dumb');
  return { color, unicode: env.TERM !== 'dumb' && process.platform !== 'win32' || !!env.WT_SESSION, width: stream.isTTY ? stream.columns : undefined };
}

const codes = { bold: [1, 22], dim: [2, 22], red: [31, 39], green: [32, 39], yellow: [33, 39], cyan: [36, 39] } as const;
type Paint = (text: string, ...names: (keyof typeof codes)[]) => string;
const painter = (style: Style): Paint => (text, ...names) =>
  style.color && text ? names.reduce((value, name) => `\u001b[${codes[name][0]}m${value}\u001b[${codes[name][1]}m`, text) : text;

const order: Verdict[] = ['MISMATCH', 'DRIFTED', 'UNPROTECTED', 'OK', 'UNKNOWN'];
const tone: Record<Verdict, (keyof typeof codes)[]> = { MISMATCH: ['red', 'bold'], DRIFTED: ['red', 'bold'], UNPROTECTED: ['yellow'], OK: ['green'], UNKNOWN: ['dim'] };
const icons: Record<Verdict, [string, string]> = { MISMATCH: ['✖', 'X'], DRIFTED: ['✖', 'X'], UNPROTECTED: ['▲', '!'], OK: ['✔', '+'], UNKNOWN: ['?', '?'] };

function fit(text: string, width: number): string {
  return text.length > width ? text.slice(0, Math.max(0, width - 1)) + '…' : text;
}

function day(value: string): string { return value.slice(0, 10); }

function plural(count: number, word: string): string { return `${count} ${word}${count === 1 ? '' : 's'}`; }

const unmapped = (result: Result) => !result.tool.source && result.verdict === 'UNKNOWN' && !result.error;

/** One short line per result; full details stay in --explain and --json. */
export function detail(result: Result): string {
  const counted = result.signals.filter(signal => !signal.informational);
  // Uploader notes are routine (CI bots), so only old late uploads are hinted at here.
  const old = result.signals.filter(signal => signal.informational && signal.kind === 'late-update').length;
  const suffix = old ? ` · ${plural(old, 'old late upload')}` : '';
  const byKind = (kind: Signal['kind']) => counted.filter(signal => signal.kind === kind);
  if (result.verdict === 'MISMATCH') {
    const assets = byKind('homebrew-mismatch').map(signal => signal.asset).filter(Boolean);
    return `Homebrew pin differs from GitHub digest for ${assets.join(', ') || 'an asset'}`;
  }
  if (result.verdict === 'DRIFTED') {
    const parts: string[] = [];
    const snapshot = byKind('snapshot-change');
    if (snapshot.length) parts.push(`${plural(snapshot.length, 'change')} since snapshot`);
    const late = byKind('late-update');
    if (late.length) {
      const dates = late.map(signal => /(?:uploaded|updated) (\S+),/.exec(signal.detail)?.[1]).filter((value): value is string => !!value).sort();
      const when = dates.length ? ` on ${day(dates[0])}${day(dates[dates.length - 1]) !== day(dates[0]) ? ` to ${day(dates[dates.length - 1])}` : ''}` : '';
      parts.push(`${plural(late.length, 'asset')} uploaded after publication${when}`);
    }
    return `${parts.join('; ') || result.reasons[0] || 'drift detected'}${result.confidence ? ` (${result.confidence} confidence)` : ''}`;
  }
  if (result.verdict === 'UNPROTECTED') return `mutable release${suffix}`;
  if (result.verdict === 'OK') return `immutable release${suffix}`;
  const reason = result.reasons[0] ?? 'not checked';
  return reason.charAt(0).toLowerCase() + reason.slice(1);
}

export function table(results: Result[], style: Style): string {
  if (!results.length) return 'No supported installed tools found. Add releasedrift.yml or use --map FILE.\n';
  const paint = painter(style);
  const icon = (verdict: Verdict) => icons[verdict][style.unicode ? 0 : 1];
  const shown = results.filter(result => !unmapped(result))
    .sort((a, b) => order.indexOf(a.verdict) - order.indexOf(b.verdict) || a.tool.name.localeCompare(b.tool.name) || a.tool.version.localeCompare(b.tool.version));
  const hidden = results.filter(unmapped);
  const lines: string[] = [];
  if (shown.length) {
    const source = (result: Result) => result.tool.source ? `${result.tool.source.owner}/${result.tool.source.repo}` : 'unmapped';
    const cap = (values: string[], header: string, max: number) => Math.min(max, Math.max(header.length, ...values.map(value => value.length)));
    const widths = {
      verdict: 2 + Math.max(...shown.map(result => result.verdict.length)),
      tool: cap(shown.map(result => result.tool.name), 'TOOL', 24),
      version: cap(shown.map(result => result.tool.version), 'VERSION', 14),
      source: cap(shown.map(source), 'SOURCE', 32)
    };
    const used = widths.verdict + widths.tool + widths.version + widths.source + 8;
    const room = style.width ? Math.max(20, style.width - used - 1) : Infinity;
    const cell = (text: string, width: number) => fit(text, width).padEnd(width);
    lines.push(paint(`${'VERDICT'.padEnd(widths.verdict)}  ${cell('TOOL', widths.tool)}  ${cell('VERSION', widths.version)}  ${cell('SOURCE', widths.source)}  DETAIL`.trimEnd(), 'dim'));
    for (const result of shown) {
      const verdict = paint(`${icon(result.verdict)} ${result.verdict}`.padEnd(widths.verdict), ...tone[result.verdict]);
      const important = result.verdict === 'DRIFTED' || result.verdict === 'MISMATCH';
      const text = fit(detail(result), room);
      lines.push(`${verdict}  ${paint(cell(result.tool.name, widths.tool), ...(important ? ['bold'] as const : []))}  ${paint(cell(result.tool.version, widths.version), 'dim')}  ${paint(cell(source(result), widths.source), 'dim')}  ${important ? text : paint(text, 'dim')}`.trimEnd());
    }
  }
  if (hidden.length) {
    const names = [...new Set(hidden.map(result => result.tool.name))].join(', ');
    const label = `${plural(hidden.length, 'tool')} not mapped to a GitHub repository: `;
    const room = style.width ? Math.max(20, style.width - label.length - 1) : Infinity;
    lines.push('', paint(label + fit(names, room), 'dim'));
  }
  const counts = new Map<Verdict, number>();
  for (const result of results) counts.set(result.verdict, (counts.get(result.verdict) ?? 0) + 1);
  const summary = order.filter(verdict => counts.has(verdict)).map(verdict => paint(`${icon(verdict)} ${counts.get(verdict)} ${verdict.toLowerCase()}`, ...tone[verdict]));
  lines.push('', summary.join(paint('  ·  ', 'dim')));
  const problem = counts.has('DRIFTED') || counts.has('MISMATCH');
  lines.push(paint(problem ? 'Review flagged tools with --explain TOOL before acting; many late uploads are benign.' : 'Use --explain TOOL for evidence, notes and what was not checked.', 'dim'));
  return lines.join('\n') + '\n';
}

/** A one-line progress indicator on stderr, only when stderr is a terminal. */
export function progress(stream: NodeJS.WriteStream, style: Style) {
  if (!stream.isTTY) return { update: (_text: string) => {}, done: () => {} };
  const frames = style.unicode ? ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'] : ['-', '\\', '|', '/'];
  const paint = painter(style);
  let frame = 0;
  let text = '';
  const draw = () => stream.write(`\r\u001b[2K${paint(frames[frame++ % frames.length], 'cyan')} ${text}`);
  const timer = setInterval(draw, 80);
  timer.unref();
  return {
    update(next: string) { text = next; draw(); },
    done() { clearInterval(timer); stream.write('\r\u001b[2K'); }
  };
}
