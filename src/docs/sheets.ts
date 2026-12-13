// Output document sheets (B11): A4 / A3 with a frame and a title block
// (project number, panel, sheet, date, author). One package of sheets is built
// in a fixed order, so sheet numbers and codes <project>-<panel>-<sheet> stay
// stable whatever subset is printed. Project-wide sheets use panel 0.
import type { CatalogItem } from '../catalog/types';
import { tr } from '../i18n/dict';
import type { Lang, Project } from '../model/types';
import { diagramBody, labelBlock, labelRows, layoutBody, planBody, structureBody, type Body } from './drawings';
import { cableJournal, groupTable, panelTitle, specification, type Table } from './tables';
import { clip, fits, INK, line, r, rect, text } from './svg';

export type DocId = 'diagram' | 'structure' | 'layout' | 'plan' | 'groups' | 'spec' | 'cables' | 'labels';
export const DOC_IDS: DocId[] = ['diagram', 'structure', 'layout', 'plan', 'groups', 'spec', 'cables', 'labels'];
/** Documents that are also offered as CSV (B11). */
export const CSV_DOCS: DocId[] = ['groups', 'spec', 'cables'];

export type PaperSize = 'A4' | 'A3';

export interface DocOptions {
  lang: Lang;
  size: PaperSize;
  /** Plan with GOST-style symbols instead of icons. */
  ugo: boolean;
  date: string;
  author: string;
}

export interface Sheet {
  doc: DocId;
  panelNo: number;
  /** Sheet number inside the panel (or project-wide set), from 1. */
  no: number;
  of: number;
  code: string;
  size: PaperSize;
  landscape: boolean;
  title: string;
  /** Complete standalone SVG document, size in mm. */
  svg: string;
}

const PAPER: Record<PaperSize, [number, number]> = { A4: [210, 297], A3: [297, 420] };
const STAMP_W = 185;
const STAMP_H = 30;
// GOST-like frame: 20 mm on the left for binding, 5 mm elsewhere.
const ML = 20;
const MO = 5;

interface Draft {
  doc: DocId;
  panelNo: number;
  landscape: boolean;
  title: string;
  /** Content inside the drawing field, in mm, origin at the field's top left. */
  content: (fieldW: number, fieldH: number) => string;
}

function dims(size: PaperSize, landscape: boolean): [number, number] {
  const [a, b] = PAPER[size];
  return landscape ? [b, a] : [a, b];
}

/** Drawing field of a sheet: inside the frame, above the title block. */
export function field(size: PaperSize, landscape: boolean) {
  const [W, H] = dims(size, landscape);
  return { x: ML + 4, y: MO + 4, w: W - ML - MO - 8, h: H - MO * 2 - STAMP_H - 8 };
}

function fitBody(b: Body): Draft['content'] {
  return (w, h) => `<svg x="0" y="0" width="${r(w)}" height="${r(h)}" viewBox="0 0 ${r(b.w)} ${r(b.h)}" preserveAspectRatio="xMidYMin meet" overflow="hidden">${b.svg}</svg>`;
}

// ---------------------------------------------------------------- tables

const ROW_H = 6;
const HEAD_H = 9;
const FONT = 2.9;

function tableSvg(t: Table, rows: string[][], width: number, footer: string[]): string {
  const total = t.columns.reduce((s, c) => s + c.w, 0);
  const ws = t.columns.map((c) => (c.w / total) * width);
  const xs = ws.map((_, i) => ws.slice(0, i).reduce((s, v) => s + v, 0));
  const out: string[] = [rect(0, 0, width, HEAD_H, { fill: '#eef1f4', sw: 0.35 })];
  t.columns.forEach((c, i) => {
    const hs = Math.max(1.9, Math.min(FONT, (ws[i]! - 1) / Math.max(1, c.title.length * 0.6)));
    out.push(text(xs[i]! + ws[i]! / 2, HEAD_H / 2 + 1, clip(c.title, fits(ws[i]! - 1, hs)), { size: r(hs), bold: true, anchor: 'middle' }));
    if (i) out.push(line(xs[i]!, 0, xs[i]!, HEAD_H + rows.length * ROW_H, 0.2));
  });
  rows.forEach((row, ri) => {
    const y = HEAD_H + ri * ROW_H;
    out.push(line(0, y + ROW_H, width, y + ROW_H, 0.15, '#8a96a3'));
    row.forEach((v, i) => {
      const c = t.columns[i]!;
      const s = clip(v, fits(ws[i]! - 2, FONT));
      const x = c.align === 'right' ? xs[i]! + ws[i]! - 1.2 : c.align === 'center' ? xs[i]! + ws[i]! / 2 : xs[i]! + 1.2;
      out.push(text(x, y + ROW_H / 2 + 1, s, { size: FONT, anchor: c.align === 'right' ? 'end' : c.align === 'center' ? 'middle' : 'start' }));
    });
  });
  out.push(rect(0, 0, width, HEAD_H + rows.length * ROW_H, { sw: 0.35 }));
  let y = HEAD_H + rows.length * ROW_H + 7;
  for (const f of footer) { out.push(text(0, y, f, { size: 3.2, bold: true })); y += 5.5; }
  return out.join('');
}

function tableDrafts(doc: DocId, panelNo: number, title: string, t: Table, size: PaperSize): Draft[] {
  const f = field(size, false);
  const footerH = t.footer.length * 5.5 + 6;
  const perPage = Math.max(1, Math.floor((f.h - HEAD_H) / ROW_H));
  const pages: string[][][] = [];
  for (let i = 0; i < t.rows.length; i += perPage) pages.push(t.rows.slice(i, i + perPage));
  if (!pages.length) pages.push([]);
  const last = pages[pages.length - 1]!;
  if (HEAD_H + last.length * ROW_H + footerH > f.h) pages.push([]);
  return pages.map((rows, i) => ({
    doc, panelNo, landscape: false, title,
    content: (w) => tableSvg(t, rows, w, i === pages.length - 1 ? t.footer : []),
  }));
}

// ---------------------------------------------------------------- title block

function stampSvg(project: Project, s: Sheet, o: DocOptions, W: number, H: number): string {
  const L = (k: string, p?: Record<string, string | number>) => tr(o.lang, k, p);
  const x = W - MO - STAMP_W;
  const y = H - MO - STAMP_H;
  const out: string[] = [rect(x, y, STAMP_W, STAMP_H, { sw: 0.5 })];
  for (const yy of [10, 20]) out.push(line(x, y + yy, x + 110, y + yy, 0.25));
  out.push(line(x + 110, y + 20, x + STAMP_W, y + 20, 0.25));
  out.push(line(x + 25, y, x + 25, y + STAMP_H, 0.25), line(x + 110, y, x + 110, y + STAMP_H, 0.5));
  out.push(line(x + 70, y + 20, x + 70, y + 30, 0.25), line(x + 85, y + 20, x + 85, y + 30, 0.25), line(x + 145, y + 20, x + 145, y + 30, 0.25));
  const lab = (xx: number, yy: number, s: string) => text(xx, yy, s, { size: 2.6, fill: '#3d4a57' });
  const val = (xx: number, yy: number, s: string, width: number, bold = false) => text(xx, yy, clip(s, fits(width, 3.2)), { size: 3.2, bold });
  out.push(lab(x + 1.5, y + 6, L('doc.stamp.project')), val(x + 27, y + 6.4, `${project.number} · ${project.name}`, 81, true));
  out.push(lab(x + 1.5, y + 16, L('doc.stamp.object')), val(x + 27, y + 16.4, [project.address, project.client].filter(Boolean).join(' · '), 81));
  out.push(lab(x + 1.5, y + 26, L('doc.stamp.author')), val(x + 27, y + 26.4, o.author, 41));
  out.push(lab(x + 71.5, y + 26, L('doc.stamp.date')), val(x + 86.5, y + 26.4, o.date, 22));
  out.push(text(x + 112, y + 8, clip(s.title.split('\n')[0] ?? '', fits(71, 3.8)), { size: 3.8, bold: true }));
  out.push(text(x + 112, y + 15, clip(s.title.split('\n')[1] ?? '', fits(71, 3.2)), { size: 3.2 }));
  out.push(lab(x + 112, y + 26, L('doc.stamp.sheet')), val(x + 124, y + 26.4, `${s.no} / ${s.of}`, 20, true));
  out.push(text(x + 147, y + 26.4, s.code, { size: 3.2, bold: true, mono: true }));
  return out.join('');
}

function render(project: Project, d: Draft, s: Omit<Sheet, 'svg'>, o: DocOptions): string {
  const [W, H] = dims(o.size, d.landscape);
  const f = field(o.size, d.landscape);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}" color="${INK}">`,
    `<rect x="0" y="0" width="${W}" height="${H}" fill="#fff"/>`,
    rect(ML, MO, W - ML - MO, H - 2 * MO, { sw: 0.6 }),
    `<g transform="translate(${f.x} ${f.y})">${d.content(f.w, f.h)}</g>`,
    stampSvg(project, { ...s, svg: '' }, o, W, H),
    '</svg>',
  ].join('');
}

// ---------------------------------------------------------------- package

/** All sheets of the project in a fixed order; `docs` filters what is returned. */
export function buildSheets(project: Project, catalog: CatalogItem[], o: DocOptions, docs: DocId[] = DOC_IDS, panelNos?: number[]): Sheet[] {
  const L = (k: string, p?: Record<string, string | number>) => tr(o.lang, k, p);
  const drafts: Draft[] = [];
  const docTitle = (doc: DocId) => L(`doc.title.${doc}`);

  // project-wide (panel 0)
  drafts.push({ doc: 'structure', panelNo: 0, landscape: true, title: docTitle('structure'), content: fitBody(structureBody(project, catalog, o.lang)) });
  for (const room of project.rooms) {
    drafts.push({ doc: 'plan', panelNo: 0, landscape: true, title: `${docTitle('plan')}\n${room.name}`, content: fitBody(planBody(project, room, o.ugo, o.lang)) });
  }
  drafts.push(...tableDrafts('spec', 0, docTitle('spec'), specification(project, catalog, o.lang), o.size));
  drafts.push(...tableDrafts('cables', 0, docTitle('cables'), cableJournal(project, o.lang), o.size));

  // per panel
  for (const panel of [...project.panels].sort((a, b) => a.panelNo - b.panelNo)) {
    const n = panel.panelNo;
    const pt = panelTitle(project, n, o.lang);
    drafts.push({ doc: 'diagram', panelNo: n, landscape: true, title: `${docTitle('diagram')}\n${pt}`, content: fitBody(diagramBody(project, n, catalog, o.lang)) });
    drafts.push({ doc: 'layout', panelNo: n, landscape: true, title: `${docTitle('layout')}\n${pt}`, content: fitBody(layoutBody(project, n, catalog, o.lang)) });
    drafts.push(...tableDrafts('groups', n, `${docTitle('groups')}\n${pt}`, groupTable(project, n, catalog, o.lang), o.size));
    // labels: rails stacked, a new sheet when the field is full (real size, 1 module = 17.5 mm)
    const f = field(o.size, false);
    const blocks = labelRows(project, n, catalog).map((cells, i) => labelBlock(cells, f.w, L('doc.labels.rail', { n: i + 1 })));
    const pages: { svg: string; h: number }[][] = [[]];
    let used = 0;
    for (const b of blocks) {
      if (used + b.h > f.h && pages[pages.length - 1]!.length) { pages.push([]); used = 0; }
      pages[pages.length - 1]!.push(b);
      used += b.h;
    }
    for (const page of pages) {
      drafts.push({
        doc: 'labels', panelNo: n, landscape: false, title: `${docTitle('labels')}\n${pt}`,
        content: () => {
          let y = 0;
          return page.map((b) => { const s = `<g transform="translate(0 ${r(y)})">${b.svg}</g>`; y += b.h; return s; }).join('') || text(0, 6, L('doc.labels.empty'), { size: 3.5 });
        },
      });
    }
  }

  // numbering per panel (0 = project-wide)
  const counts = new Map<number, number>();
  for (const d of drafts) counts.set(d.panelNo, (counts.get(d.panelNo) ?? 0) + 1);
  const seen = new Map<number, number>();
  const out: Sheet[] = [];
  for (const d of drafts) {
    const no = (seen.get(d.panelNo) ?? 0) + 1;
    seen.set(d.panelNo, no);
    if (!docs.includes(d.doc)) continue;
    if (panelNos && d.panelNo !== 0 && !panelNos.includes(d.panelNo)) continue;
    const meta = { doc: d.doc, panelNo: d.panelNo, no, of: counts.get(d.panelNo)!, code: `${project.number}-${d.panelNo}-${no}`, size: o.size, landscape: d.landscape, title: d.title };
    out.push({ ...meta, svg: render(project, d, meta, o) });
  }
  return out;
}

/** CSV of a table document; panel tables concatenate all requested panels. */
export function docCsv(project: Project, catalog: CatalogItem[], doc: DocId, lang: Lang, panelNo?: number): { header: string[]; rows: string[][] } {
  const t = doc === 'spec' ? specification(project, catalog, lang) : doc === 'cables' ? cableJournal(project, lang) : groupTable(project, panelNo ?? project.panels[0]?.panelNo ?? 1, catalog, lang);
  return { header: t.columns.map((c) => c.title), rows: t.rows };
}

