import type { Curve, FunctionClass, Poles, RcdType } from '../model/types';
import { SERIES, type CatalogItem, type Series } from './types';

// CSV import/export of the catalog (B4). Export uses ';' and a BOM so Excel
// with ru/lv regional settings opens it in columns; import accepts ';' or ','.

export const CSV_COLUMNS = [
  'id', 'article', 'series', 'functionClass', 'poles', 'inA', 'curve', 'icnKA', 'idnMA', 'rcdType',
  'rcdSelective', 'spdType', 'modules', 'rows', 'modulesPerRow', 'name_ru', 'name_en', 'name_lv',
  'datasheetUrl', 'verified', 'verifiedAt', 'source',
] as const;

const FUNCTION_CLASSES: readonly FunctionClass[] = [
  'mcb', 'rcbo', 'rcd', 'switchDisconnector', 'loadSwitch', 'spd', 'fuse', 'contactor', 'voltageRelay',
  'impulseRelay', 'timer', 'meter', 'pilotLamp', 'terminal', 'busbar', 'enclosure', 'cable', 'socket',
  'luminaire', 'lightSwitch', 'motor', 'heater',
];

function cell(v: unknown): string {
  const s = v === undefined || v === null ? '' : String(v);
  return /[;",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function catalogToCsv(items: CatalogItem[]): string {
  const rows = items.map((i) => {
    const p = i.params;
    const values: Record<(typeof CSV_COLUMNS)[number], unknown> = {
      id: i.id, article: i.article, series: i.series, functionClass: i.functionClass, poles: p.poles, inA: p.inA,
      curve: p.curve, icnKA: p.icnKA, idnMA: p.idnMA, rcdType: p.rcdType,
      rcdSelective: p.rcdSelective === undefined ? '' : p.rcdSelective ? 'yes' : 'no', spdType: p.spdType,
      modules: p.modules, rows: i.enclosure?.rows, modulesPerRow: i.enclosure?.modulesPerRow,
      name_ru: i.names.ru, name_en: i.names.en, name_lv: i.names.lv, datasheetUrl: i.datasheetUrl,
      verified: i.verified ? 'yes' : 'no', verifiedAt: i.verifiedAt, source: i.source,
    };
    return CSV_COLUMNS.map((c) => cell(values[c])).join(';');
  });
  return '﻿' + [CSV_COLUMNS.join(';'), ...rows].join('\r\n') + '\r\n';
}

/** Minimal RFC 4180 parser (quotes, escaped quotes, newlines in quotes). */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const sep = (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f !== '')) rows.push(row);
  return rows;
}

export interface CsvImportResult {
  items: CatalogItem[];
  /** Row numbers (1-based, header = 1) with the problem, as message keys + params. */
  problems: { row: number; problem: string }[];
}

const num = (s: string | undefined): number | undefined => {
  if (!s) return undefined;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
};
const yes = (s: string | undefined) => /^(yes|true|1|да|jā)$/i.test(s ?? '');

export function csvToCatalog(text: string): CsvImportResult {
  const [header, ...rows] = parseCsv(text);
  const result: CsvImportResult = { items: [], problems: [] };
  if (!header) return result;
  const idx = (name: string) => header.findIndex((h) => h.trim() === name);
  const get = (r: string[], name: string) => {
    const i = idx(name);
    return i >= 0 ? (r[i] ?? '').trim() : '';
  };
  rows.forEach((r, n) => {
    const rowNo = n + 2;
    const series = get(r, 'series') as Series;
    const functionClass = get(r, 'functionClass') as FunctionClass;
    if (!SERIES.includes(series)) return result.problems.push({ row: rowNo, problem: `series "${series}"` });
    if (!FUNCTION_CLASSES.includes(functionClass)) return result.problems.push({ row: rowNo, problem: `functionClass "${functionClass}"` });
    const nameRu = get(r, 'name_ru');
    const id = get(r, 'id') || `user-${series.toLowerCase()}-${functionClass}-${rowNo}-${Date.now().toString(36)}`;
    const rowsN = num(get(r, 'rows'));
    const perRow = num(get(r, 'modulesPerRow'));
    const sel = get(r, 'rcdSelective');
    const item: CatalogItem = {
      id,
      article: get(r, 'article'),
      series,
      functionClass,
      params: {
        ...(get(r, 'poles') ? { poles: get(r, 'poles') as Poles } : {}),
        ...(num(get(r, 'inA')) !== undefined ? { inA: num(get(r, 'inA'))! } : {}),
        ...(get(r, 'curve') ? { curve: get(r, 'curve') as Curve } : {}),
        ...(num(get(r, 'icnKA')) !== undefined ? { icnKA: num(get(r, 'icnKA'))! } : {}),
        ...(num(get(r, 'idnMA')) !== undefined ? { idnMA: num(get(r, 'idnMA'))! } : {}),
        ...(get(r, 'rcdType') ? { rcdType: get(r, 'rcdType') as RcdType } : {}),
        ...(sel ? { rcdSelective: yes(sel) } : {}),
        ...(get(r, 'spdType') ? { spdType: get(r, 'spdType') as '1' | '2' | '1+2' } : {}),
        ...(num(get(r, 'modules')) !== undefined ? { modules: num(get(r, 'modules'))! } : {}),
      },
      ...(rowsN && perRow ? { enclosure: { rows: rowsN, modulesPerRow: perRow } } : {}),
      names: { ru: nameRu, en: get(r, 'name_en') || nameRu, lv: get(r, 'name_lv') || nameRu },
      datasheetUrl: get(r, 'datasheetUrl'),
      verified: yes(get(r, 'verified')),
      ...(get(r, 'verifiedAt') ? { verifiedAt: get(r, 'verifiedAt') } : {}),
      source: get(r, 'source') || 'csv',
      user: true,
    };
    result.items.push(item);
    return undefined;
  });
  return result;
}
