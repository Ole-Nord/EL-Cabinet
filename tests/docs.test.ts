import { describe, expect, it } from 'vitest';
import { BASE_CATALOG } from '../src/catalog/baseCatalog';
import { buildSheets, DOC_IDS, type DocOptions } from '../src/docs/sheets';
import { cableJournal, groupTable, specification } from '../src/docs/tables';
import { labelRows } from '../src/docs/drawings';
import { toCsv } from '../src/docs/svg';
import type { Project } from '../src/model/types';
import { syncFeeders } from '../src/schema/panels';
import { addPoint, addRoom } from '../src/schema/points';
import { fillFrom, parseProjectJson, projectToJson } from '../src/registry/transfer';
import apartmentJson from './fixtures/apartment.json';
import houseJson from './fixtures/house.json';

const house = () => { const p = structuredClone(houseJson) as unknown as Project; syncFeeders(p); return p; };
const apartment = () => structuredClone(apartmentJson) as unknown as Project;
const opts = (o: Partial<DocOptions> = {}): DocOptions => ({ lang: 'ru', size: 'A4', ugo: false, date: '2026-12-13', author: 'O. N.', ...o });

/** Minimal well-formedness check: balanced tags, no raw '<' or '&' in text. */
function wellFormed(xml: string): boolean {
  const stack: string[] = [];
  const re = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>/g;
  let last = 0;
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    const between = xml.slice(last, m.index);
    if (/[<>]/.test(between) || /&(?!(amp|lt|gt|quot);)/.test(between)) return false;
    last = re.lastIndex;
    if (m[4]) continue;
    if (m[1]) { if (stack.pop() !== m[2]) return false; } else stack.push(m[2]!);
  }
  return stack.length === 0 && !/[<>]/.test(xml.slice(last));
}

describe('output documents (B11, stage 7)', () => {
  it('builds every document for the house with unique sheet codes and a title block', () => {
    const p = house();
    const sheets = buildSheets(p, BASE_CATALOG, opts());
    expect(new Set(sheets.map((s) => s.doc))).toEqual(new Set(DOC_IDS.filter((d) => d !== 'plan')));
    const codes = sheets.map((s) => s.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const s of sheets) {
      expect(s.code).toMatch(new RegExp(`^${p.number}-\\d+-\\d+$`));
      expect(s.svg).toContain(s.code);
      expect(s.svg).toContain('O. N.');
      expect(s.svg).toContain('2026-12-13');
      expect(wellFormed(s.svg)).toBe(true);
    }
    // four panels → panel sheets 1..4, project-wide sheets under 0
    expect(new Set(sheets.map((s) => s.panelNo))).toEqual(new Set([0, 1, 2, 3, 4]));
  });

  it('keeps sheet numbers when only some documents are printed', () => {
    const p = house();
    const all = buildSheets(p, BASE_CATALOG, opts());
    const some = buildSheets(p, BASE_CATALOG, opts(), ['layout'], [3]);
    expect(some.map((s) => s.code)).toEqual(all.filter((s) => s.doc === 'layout' && s.panelNo === 3).map((s) => s.code));
  });

  it('sheet sizes: A4 / A3, drawings landscape, tables portrait', () => {
    const p = house();
    const a3 = buildSheets(p, BASE_CATALOG, opts({ size: 'A3' }), ['diagram', 'spec']);
    expect(a3.find((s) => s.doc === 'diagram')!.svg).toContain('width="420mm" height="297mm"');
    expect(a3.find((s) => s.doc === 'spec')!.svg).toContain('width="297mm" height="420mm"');
  });

  it('documents follow the document language, not the UI', () => {
    const p = house();
    const en = buildSheets(p, BASE_CATALOG, opts({ lang: 'en' }), ['diagram']);
    const lv = buildSheets(p, BASE_CATALOG, opts({ lang: 'lv' }), ['diagram']);
    expect(en[0]!.svg).toContain('Single-line diagram');
    expect(en[0]!.svg).not.toContain('Однолинейная');
    expect(lv[0]!.svg).toContain('Vienlīnijas shēma');
  });

  it('group table shows installed and calculated load with the demand factor', () => {
    const p = house();
    const t = groupTable(p, 2, BASE_CATALOG, 'ru');
    expect(t.rows.length).toBe(p.groups.filter((g) => g.panelNo === 2).length);
    expect(t.footer.join('\n')).toContain('Kс: 0.5');
    expect(t.footer.join('\n')).toMatch(/Расчётная нагрузка: [\d.]+ кВт/);
    expect(t.footer.join('\n')).toMatch(/L1 [\d.]+ А, L2/);
    // feeder groups say which panel they feed
    expect(t.rows.some((r) => r[2]!.includes('→ щит 3'))).toBe(true);
  });

  it('specification never invents articles; overridden devices lose the base article', () => {
    const p = house();
    const t = specification(p, BASE_CATALOG, 'ru');
    const known = new Set(BASE_CATALOG.map((i) => i.article).filter(Boolean));
    for (const r of t.rows) expect(r[1] === 'не сверено' || known.has(r[1]!)).toBe(true);
    const b25 = t.rows.find((r) => r[6]!.split(', ').includes('2QF1'))!;
    expect(b25[2]).toContain('B25');
    expect(b25[1]).toBe('не сверено');
    // every device is counted once
    const devCount = t.rows.filter((r) => r[5] === 'шт.' && !r[6]!.startsWith('[')).reduce((s, r) => s + Number(r[4]), 0);
    expect(devCount).toBe(p.devices.length);
    // cables in metres, comb busbars and N/PE bars present
    expect(t.rows.some((r) => r[5] === 'м' && r[2]!.includes('NYY-J 5×6'))).toBe(true);
    expect(t.rows.some((r) => r[2]!.startsWith('Клеммная шина PE'))).toBe(true);
  });

  it('cable journal lists feeders between panels', () => {
    const p = house();
    const t = cableJournal(p, 'ru');
    const w12 = t.rows.find((r) => r[0] === 'W1-2')!;
    expect(w12[4]).toMatch(/^\[1\]/);
    expect(w12[5]).toMatch(/^\[2\]/);
    expect(t.rows.length).toBe(p.cables.length);
  });

  it('labels: Latin designations, Cyrillic purpose labels kept; one row per rail', () => {
    const p = apartment();
    const rows = labelRows(p, 1, BASE_CATALOG);
    const cells = rows.flat();
    expect(cells.length).toBeGreaterThan(5);
    expect(cells.every((c) => /^[\x20-\x7e]*$/.test(c.des))).toBe(true);
    expect(cells.some((c) => /[а-яё]/i.test(c.label))).toBe(true);
    expect(cells.every((c) => c.w > 0 && c.w % 17.5 === 0)).toBe(true);
  });

  it('plan sheets: one per room, points with designations', () => {
    const p = apartment();
    const room = addRoom(p, 'Кухня');
    const g = p.groups[1]!;
    addPoint(p, room.id, 'socket', 1, 1, { panelNo: g.panelNo, groupNo: g.groupNo }).powerKW = 0.5;
    const [s] = buildSheets(p, BASE_CATALOG, opts(), ['plan']);
    expect(s!.svg).toContain(`XS${g.panelNo}.${g.groupNo}.1`);
    expect(s!.svg).toContain('Кухня');
    const ugo = buildSheets(p, BASE_CATALOG, opts({ ugo: true }), ['plan'])[0]!;
    expect(ugo.svg).not.toEqual(s!.svg);
  });

  it('escapes user text', () => {
    const p = apartment();
    p.groups[0]!.name = 'A <b> & "c"';
    const sheets = buildSheets(p, BASE_CATALOG, opts(), ['diagram', 'groups']);
    for (const s of sheets) expect(wellFormed(s.svg)).toBe(true);
  });

  it('CSV uses ; and a BOM, quotes when needed', () => {
    expect(toCsv(['a', 'b'], [['1;2', 'x"y']])).toBe('﻿a;b\r\n"1;2";"x""y"\r\n');
  });
});

describe('project JSON export / import (B11)', () => {
  it('round-trips and copies the content into a new project', () => {
    const src = house();
    const parsed = parseProjectJson(projectToJson(src));
    expect(parsed.devices.length).toBe(src.devices.length);
    const fresh = { ...apartment(), id: 'new-id', number: '2026-099', panels: [], groups: [], devices: [], cables: [] } as Project;
    const out = fillFrom(fresh, parsed);
    expect(out.id).toBe('new-id');
    expect(out.number).toBe('2026-099');
    expect(out.panels.length).toBe(4);
  });
  it('rejects files that are not projects', () => {
    expect(() => parseProjectJson('[]')).toThrow();
    expect(() => parseProjectJson('{"a":1}')).toThrow();
    expect(() => parseProjectJson('not json')).toThrow();
  });
});
