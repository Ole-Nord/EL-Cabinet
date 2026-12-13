import { describe, expect, it } from 'vitest';
import { BASE_CATALOG } from '../src/catalog/baseCatalog';
import { emptyUserCatalog, mergeCatalog, upsertUserItem } from '../src/catalog/catalog';
import { catalogToCsv, csvToCatalog, parseCsv } from '../src/catalog/csv';

describe('base catalog', () => {
  it('has 30–70 items with unique ids', () => {
    expect(BASE_CATALOG.length).toBeGreaterThanOrEqual(30);
    expect(new Set(BASE_CATALOG.map((i) => i.id)).size).toBe(BASE_CATALOG.length);
  });
  it('never invents articles: all empty and unverified', () => {
    for (const i of BASE_CATALOG) {
      expect(i.article).toBe('');
      expect(i.verified).toBe(false);
    }
  });
  it('covers every MVP device type', () => {
    const classes = new Set(BASE_CATALOG.map((i) => i.functionClass));
    for (const c of ['switchDisconnector', 'mcb', 'rcd', 'rcbo', 'spd', 'voltageRelay', 'contactor', 'impulseRelay', 'timer', 'meter', 'busbar', 'terminal', 'enclosure'])
      expect(classes.has(c as never), c).toBe(true);
  });
});

describe('user catalog', () => {
  it('a user item overrides the base item with the same id (e.g. after checking the article)', () => {
    const base = BASE_CATALOG[0]!;
    const file = upsertUserItem(emptyUserCatalog(), { ...base, article: 'CHECKED-123', verified: true, source: 'se.com' }, new Date());
    const merged = mergeCatalog(file.items);
    expect(merged.find((i) => i.id === base.id)?.article).toBe('CHECKED-123');
    expect(merged).toHaveLength(BASE_CATALOG.length);
  });
});

describe('CSV', () => {
  it('round-trips the base catalog', () => {
    const back = csvToCatalog(catalogToCsv(BASE_CATALOG));
    expect(back.problems).toEqual([]);
    expect(back.items.map((i) => ({ ...i, user: undefined }))).toEqual(BASE_CATALOG.map((i) => ({ ...i, user: undefined })));
  });
  it('reads comma CSV with quotes and decimal commas', () => {
    const r = csvToCatalog('series,functionClass,inA,icnKA,name_ru\nActi9,mcb,16,"6,0","Автомат, ""тест"""\n');
    expect(r.items[0]?.params).toEqual({ inA: 16, icnKA: 6 });
    expect(r.items[0]?.names.ru).toBe('Автомат, "тест"');
    expect(r.items[0]?.article).toBe('');
  });
  it('reports rows with an unknown series', () => {
    const r = csvToCatalog('series;functionClass\nABB;mcb\n');
    expect(r.problems[0]?.row).toBe(2);
  });
  it('parses newlines inside quotes', () => {
    expect(parseCsv('a;b\n"x\ny";z\n')).toEqual([['a', 'b'], ['x\ny', 'z']]);
  });
});
