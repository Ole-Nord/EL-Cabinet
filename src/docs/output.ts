// Browser side of the documents: print to PDF, download SVG / PNG / CSV / JSON.
// PDF is made by the browser's print dialog ("Save as PDF" on PC and Android):
// free, offline, fonts with Cyrillic and Latvian letters work without embedding.
import type { Sheet } from './sheets';

export function download(name: string, data: Blob | string, mime = 'text/plain;charset=utf-8'): void {
  const blob = typeof data === 'string' ? new Blob([data], { type: mime }) : data;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const fileName = (s: Sheet, ext: string) => `${s.code}-${s.doc}.${ext}`;

export function downloadSvg(s: Sheet): void {
  download(fileName(s, 'svg'), '<?xml version="1.0" encoding="UTF-8"?>\n' + s.svg, 'image/svg+xml');
}

/** Renders the sheet to PNG at a resolution (dots per inch). */
export async function sheetPng(s: Sheet, dpi = 150): Promise<Blob> {
  const m = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(s.svg);
  const wMm = Number(m?.[1] ?? 297);
  const hMm = Number(m?.[2] ?? 210);
  const k = dpi / 25.4;
  const url = URL.createObjectURL(new Blob([s.svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
    const c = document.createElement('canvas');
    c.width = Math.round(wMm * k);
    c.height = Math.round(hMm * k);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('PNG'))), 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function downloadPng(s: Sheet): Promise<void> {
  download(fileName(s, 'png'), await sheetPng(s));
}

/** Prints the sheets alone, each on its own page of its size and orientation. */
export function printSheets(sheets: Sheet[], title: string): void {
  const pages = new Set(sheets.map((s) => `${s.size}-${s.landscape ? 'l' : 'p'}`));
  const style = document.createElement('style');
  style.id = 'pd-print-style';
  style.textContent = [
    ...[...pages].map((p) => {
      const [size, o] = p.split('-');
      return `@page pd-${p} { size: ${size} ${o === 'l' ? 'landscape' : 'portrait'}; margin: 0; } .pd-sheet.pd-${p} { page: pd-${p}; }`;
    }),
    '@media screen { #pd-print-root { display: none; } }',
    '@media print { body > *:not(#pd-print-root) { display: none !important; } #pd-print-root { display: block; } ',
    '.pd-sheet { break-after: page; } .pd-sheet:last-child { break-after: auto; } .pd-sheet svg { display: block; } }',
  ].join('\n');
  const root = document.createElement('div');
  root.id = 'pd-print-root';
  root.innerHTML = sheets.map((s) => `<div class="pd-sheet pd-${s.size}-${s.landscape ? 'l' : 'p'}">${s.svg}</div>`).join('');
  document.getElementById('pd-print-root')?.remove();
  document.getElementById('pd-print-style')?.remove();
  document.head.appendChild(style);
  document.body.appendChild(root);
  const oldTitle = document.title;
  document.title = title; // suggested PDF file name
  const cleanup = () => {
    document.title = oldTitle;
    root.remove();
    style.remove();
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
}
