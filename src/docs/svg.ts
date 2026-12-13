// Small helpers for documents built as SVG strings (B11). Every style is an
// inline attribute, so a sheet looks the same in the app, in print (PDF),
// as a downloaded SVG and as a PNG.

export const FONT = 'Arial, Helvetica, sans-serif';
export const INK = '#1d232b';

export function esc(s: string | number | undefined | null): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Cuts text to a number of characters with an ellipsis. */
export function clip(s: string, n: number): string {
  if (n <= 1) return s ? '…' : '';
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

/** Approximate number of characters that fit a width at a font size (same units). */
export function fits(width: number, fontSize: number): number {
  return Math.max(1, Math.floor(width / (fontSize * 0.55)));
}

export interface TextOpts {
  size?: number;
  bold?: boolean;
  italic?: boolean;
  anchor?: 'start' | 'middle' | 'end';
  fill?: string;
  mono?: boolean;
}

export function text(x: number, y: number, s: string | number, o: TextOpts = {}): string {
  const attrs = [
    `x="${r(x)}"`,
    `y="${r(y)}"`,
    `font-size="${o.size ?? 3}"`,
    `font-family="${o.mono ? 'Consolas, Menlo, monospace' : FONT}"`,
    `fill="${o.fill ?? INK}"`,
  ];
  if (o.bold) attrs.push('font-weight="bold"');
  if (o.italic) attrs.push('font-style="italic"');
  if (o.anchor && o.anchor !== 'start') attrs.push(`text-anchor="${o.anchor}"`);
  return `<text ${attrs.join(' ')}>${esc(s)}</text>`;
}

export function line(x1: number, y1: number, x2: number, y2: number, w = 0.25, stroke = INK, extra = ''): string {
  return `<line x1="${r(x1)}" y1="${r(y1)}" x2="${r(x2)}" y2="${r(y2)}" stroke="${stroke}" stroke-width="${w}"${extra ? ' ' + extra : ''}/>`;
}

export function rect(x: number, y: number, w: number, h: number, o: { stroke?: string; fill?: string; sw?: number; rx?: number; dash?: string } = {}): string {
  return `<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}" fill="${o.fill ?? 'none'}" stroke="${o.stroke ?? INK}" stroke-width="${o.sw ?? 0.25}"${o.rx ? ` rx="${o.rx}"` : ''}${o.dash ? ` stroke-dasharray="${o.dash}"` : ''}/>`;
}

/** Rounds coordinates to keep files small. */
export const r = (v: number) => Math.round(v * 100) / 100;

export const fmt = (v: number | undefined, digits = 2): string => {
  if (v === undefined || !Number.isFinite(v)) return '';
  const k = 10 ** digits;
  return String(Math.round(v * k) / k);
};

/** CSV with ';' and a BOM, like the catalog export (opens in columns in Excel with ru/lv settings). */
export function toCsv(header: string[], rows: (string | number)[][]): string {
  const cell = (v: string | number) => {
    const s = String(v ?? '');
    return /[;",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [header, ...rows].map((row) => row.map(cell).join(';')).join('\r\n') + '\r\n';
}
