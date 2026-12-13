// Table documents (B11): group table, specification, cable journal. Pure data in
// the document language; rendered to sheets (sheets.ts) and to CSV.
import { findItem } from '../catalog/catalog';
import type { CatalogItem } from '../catalog/types';
import { tr } from '../i18n/dict';
import type { Device, Lang, Project } from '../model/types';
import { demandFactor, groupCurrent, panelDemandKW, panelLoadKW, phaseCurrentsA, round1 } from '../schema/calc';
import { projectDesignations } from '../schema/marking';
import { combs, placements, terminalBars } from '../schema/rails';
import { cableOf, groupDevice, panelGroups, params } from '../schema/topology';
import { shortParams } from '../ui/editor/format';
import { fmt } from './svg';

export interface Column {
  title: string;
  /** Relative width on the sheet. */
  w: number;
  align?: 'left' | 'right' | 'center';
}

export interface Table {
  columns: Column[];
  rows: string[][];
  /** Lines printed under the table (totals). */
  footer: string[];
}

const L = (lang: Lang, key: string, p?: Record<string, string | number>) => tr(lang, key, p);

export function panelTitle(project: Project, panelNo: number, lang: Lang): string {
  const p = project.panels.find((x) => x.panelNo === panelNo);
  return `${L(lang, 'doc.panel')} ${panelNo}${p?.name ? ` — ${p.name}` : ''}`;
}

/** Group table of a panel, with installed and calculated load (demand factor Kс). */
export function groupTable(project: Project, panelNo: number, catalog: CatalogItem[], lang: Lang): Table {
  const des = projectDesignations(project);
  const columns: Column[] = [
    { title: '№', w: 5, align: 'center' },
    { title: L(lang, 'doc.col.device'), w: 16 },
    { title: L(lang, 'doc.col.purpose'), w: 30 },
    { title: L(lang, 'doc.col.phase'), w: 7, align: 'center' },
    { title: L(lang, 'doc.col.pKW'), w: 9, align: 'right' },
    { title: 'cos φ', w: 7, align: 'right' },
    { title: L(lang, 'doc.col.iA'), w: 8, align: 'right' },
    { title: L(lang, 'doc.col.cable'), w: 9 },
    { title: L(lang, 'doc.col.cableType'), w: 18 },
    { title: L(lang, 'doc.col.lengthM'), w: 8, align: 'right' },
  ];
  const rows = panelGroups(project, panelNo).map((g) => {
    const d = groupDevice(project, g);
    const c = cableOf(project, g);
    const i = groupCurrent(g);
    const name = g.name || L(lang, 'group.unnamed', { n: g.groupNo });
    const purpose = g.feedsPanelNo !== undefined ? `${name} (${L(lang, 'doc.feedsPanel', { n: g.feedsPanelNo })})` : name;
    return [
      String(g.groupNo),
      d ? `${des.get(d.id) ?? ''} ${shortParams(d.functionClass, params(d, catalog))}`.trim() : '',
      purpose,
      project.phases === 1 ? 'L1' : g.phase === '3ph' ? '3~' : g.phase,
      fmt(g.loadKW),
      fmt(g.cosPhi ?? 1),
      i !== undefined ? fmt(round1(i), 1) : '',
      c ? (des.get(c.id) ?? '') : '',
      c ? `${c.type} ${c.cores}×${c.sectionMm2}` : '',
      c?.lengthM !== undefined ? fmt(c.lengthM, 1) : '',
    ];
  });
  const ia = phaseCurrentsA(project, panelNo, true);
  const footer = [
    L(lang, 'doc.loadInstalled', { kw: fmt(panelLoadKW(project, panelNo)) }),
    L(lang, 'doc.demandFactor', { k: fmt(demandFactor(project, panelNo)) }),
    L(lang, 'doc.loadDemand', { kw: fmt(panelDemandKW(project, panelNo)) }),
    project.phases === 3
      ? L(lang, 'doc.phaseCurrents', { l1: fmt(ia.L1, 1), l2: fmt(ia.L2, 1), l3: fmt(ia.L3, 1) })
      : L(lang, 'doc.current', { i: fmt(ia.L1, 1) }),
  ];
  return { columns, rows, footer };
}

interface SpecLine {
  article: string;
  name: string;
  series: string;
  qty: number;
  unit: string;
  positions: string[];
  verified: boolean;
}

function deviceName(d: Device, item: CatalogItem | undefined, catalog: CatalogItem[], lang: Lang): string {
  const base = item?.names[lang] || item?.names.ru || L(lang, `fc.${d.functionClass}`);
  const p = shortParams(d.functionClass, params(d, catalog));
  // Overridden parameters: show the real ones; the catalog name may carry the base values.
  return d.overrides && Object.keys(d.overrides).length && p ? `${base} → ${p}` : base;
}

/**
 * Specification of the whole project (B11): devices grouped by catalog item and
 * parameter overrides; enclosures, comb busbars, N/PE terminal bars and cables.
 * Articles are never invented (A1): a device with overridden parameters has no
 * article, because the catalog article belongs to the base item.
 */
export function specification(project: Project, catalog: CatalogItem[], lang: Lang): Table {
  const des = projectDesignations(project);
  const lines = new Map<string, SpecLine>();
  const add = (key: string, make: () => Omit<SpecLine, 'qty' | 'positions'>, qty: number, pos?: string) => {
    let line = lines.get(key);
    if (!line) lines.set(key, (line = { ...make(), qty: 0, positions: [] }));
    line.qty += qty;
    if (pos && !line.positions.includes(pos)) line.positions.push(pos);
  };
  const pcs = L(lang, 'doc.unit.pcs');

  for (const panel of [...project.panels].sort((a, b) => a.panelNo - b.panelNo)) {
    const devs = project.devices.filter((d) => d.panelNo === panel.panelNo);
    for (const d of devs) {
      const item = findItem(catalog, d.catalogRef);
      const overridden = !!(d.overrides && Object.keys(d.overrides).length);
      const key = `dev|${d.catalogRef ?? d.functionClass}|${overridden ? JSON.stringify(params(d, catalog)) : ''}`;
      add(key, () => ({
        article: overridden ? '' : (item?.article ?? ''),
        name: deviceName(d, item, catalog, lang),
        series: item?.series ?? '',
        unit: pcs,
        verified: !overridden && !!item?.verified && !!item.article,
      }), 1, des.get(d.id));
    }
    // enclosure
    const enc = findItem(catalog, panel.enclosureRef);
    if (enc) {
      add(`enc|${enc.id}`, () => ({ article: enc.article, name: enc.names[lang] || enc.names.ru, series: enc.series, unit: pcs, verified: enc.verified && !!enc.article }), 1, `[${panel.panelNo}]`);
    } else if (panel.enclosureCustom) {
      const { rows, modulesPerRow } = panel.enclosureCustom;
      add(`encc|${rows}x${modulesPerRow}`, () => ({ article: '', name: L(lang, 'doc.spec.enclosureCustom', { rows, m: modulesPerRow }), series: '', unit: pcs, verified: false }), 1, `[${panel.panelNo}]`);
    }
    // comb busbars and terminal bars from the layout (B8)
    const placed = placements(project, panel.panelNo, catalog);
    for (const c of combs(project, panel.panelNo, catalog, placed)) {
      add(`comb|${c.poles}|${c.modules}`, () => ({ article: '', name: L(lang, 'doc.spec.comb', { poles: c.poles, m: c.modules }), series: '', unit: pcs, verified: false }), 1, `[${panel.panelNo}]`);
    }
    for (const b of terminalBars(project, panel.panelNo)) {
      add(`term|${b.kind}|${b.clamps}`, () => ({ article: '', name: L(lang, 'doc.spec.terminals', { kind: b.kind, n: b.clamps }), series: '', unit: pcs, verified: false }), 1, `[${panel.panelNo}]`);
    }
  }
  // cables: total length per type and size
  for (const c of project.cables) {
    const key = `cab|${c.type}|${c.cores}|${c.sectionMm2}`;
    add(key, () => ({ article: '', name: `${L(lang, 'fc.cable')} ${c.type} ${c.cores}×${c.sectionMm2}`, series: '', unit: L(lang, 'doc.unit.m'), verified: false }), c.lengthM ?? 0, des.get(c.id));
  }

  const columns: Column[] = [
    { title: '№', w: 5, align: 'center' },
    { title: L(lang, 'doc.col.article'), w: 14 },
    { title: L(lang, 'doc.col.name'), w: 38 },
    { title: L(lang, 'doc.col.series'), w: 9 },
    { title: L(lang, 'doc.col.qty'), w: 7, align: 'right' },
    { title: L(lang, 'doc.col.unit'), w: 6, align: 'center' },
    { title: L(lang, 'doc.col.positions'), w: 21 },
  ];
  const rows = [...lines.values()].map((s, i) => [
    String(i + 1),
    s.article || L(lang, 'doc.notVerified'),
    s.name,
    s.series,
    fmt(s.qty, 1),
    s.unit,
    s.positions.join(', '),
  ]);
  const unverified = [...lines.values()].filter((s) => !s.verified).length;
  return { columns, rows, footer: unverified ? [L(lang, 'doc.spec.unverified', { n: unverified })] : [] };
}

/** Cable journal (B11): designation, type, size, length, from–to. */
export function cableJournal(project: Project, lang: Lang): Table {
  const des = projectDesignations(project);
  const panelName = (n: number | undefined) => {
    const p = project.panels.find((x) => x.panelNo === n);
    return p ? `[${p.panelNo}] ${p.name}` : '';
  };
  const columns: Column[] = [
    { title: L(lang, 'doc.col.designation'), w: 11 },
    { title: L(lang, 'doc.col.cableType'), w: 14 },
    { title: L(lang, 'doc.col.size'), w: 11 },
    { title: L(lang, 'doc.col.lengthM'), w: 9, align: 'right' },
    { title: L(lang, 'doc.col.from'), w: 27 },
    { title: L(lang, 'doc.col.to'), w: 28 },
  ];
  const ordered = [...project.cables].sort((a, b) => (des.get(a.id) ?? '').localeCompare(des.get(b.id) ?? '', 'en', { numeric: true }));
  const rows = ordered.map((c) => {
    const g = project.groups.find((x) => x.cableId === c.id);
    const fed = project.panels.find((p) => p.feederCableId === c.id);
    const from = g ? panelName(g.panelNo) : c.from;
    const to = fed ? panelName(fed.panelNo) : c.to || (g ? `${g.groupNo}. ${g.name}` : '');
    return [des.get(c.id) ?? '', c.type, `${c.cores}×${c.sectionMm2}`, c.lengthM !== undefined ? fmt(c.lengthM, 1) : '', from, to];
  });
  const total = project.cables.reduce((s, c) => s + (c.lengthM ?? 0), 0);
  return { columns, rows, footer: [L(lang, 'doc.cables.total', { m: fmt(total, 1) })] };
}
