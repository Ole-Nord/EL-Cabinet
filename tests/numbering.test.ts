import { describe, expect, it } from 'vitest';
import { INDEX_SCHEMA_VERSION, type ProjectIndex } from '../src/model/types';
import {
  allocateProjectNumber,
  formatProjectNumber,
  parseProjectNumber,
} from '../src/registry/numbering';

const empty = (): ProjectIndex => ({ schemaVersion: INDEX_SCHEMA_VERSION, counters: {}, projects: [] });
const d = (iso: string) => new Date(iso);

function issue(index: ProjectIndex, now: Date, id: string): { index: ProjectIndex; number: string } {
  const a = allocateProjectNumber(index, now);
  return {
    number: a.number,
    index: {
      ...a.index,
      projects: [...a.index.projects, { id, number: a.number, name: id, createdAt: '', updatedAt: '' }],
    },
  };
}

describe('project number format', () => {
  it('pads to three digits', () => {
    expect(formatProjectNumber(2026, 7)).toBe('2026-007');
    expect(formatProjectNumber(2026, 1234)).toBe('2026-1234');
  });
  it('parses numbers and rejects junk', () => {
    expect(parseProjectNumber('2026-007')).toEqual({ year: 2026, seq: 7 });
    expect(parseProjectNumber('2026-7')).toBeNull();
    expect(parseProjectNumber('abc')).toBeNull();
  });
});

describe('allocateProjectNumber', () => {
  it('issues consecutive numbers', () => {
    let index = empty();
    const numbers: string[] = [];
    for (let i = 0; i < 3; i++) {
      const r = issue(index, d('2026-06-01T12:00:00'), `p${i}`);
      index = r.index;
      numbers.push(r.number);
    }
    expect(numbers).toEqual(['2026-001', '2026-002', '2026-003']);
    expect(index.counters['2026']).toBe(3);
  });

  it('does not reuse numbers after deletion', () => {
    let index = empty();
    index = issue(index, d('2026-06-01T12:00:00'), 'a').index;
    index = issue(index, d('2026-06-01T12:00:00'), 'b').index;
    // delete the last project: entry is kept with deletedAt
    index = {
      ...index,
      projects: index.projects.map((p) => (p.id === 'b' ? { ...p, deletedAt: 'x' } : p)),
    };
    expect(issue(index, d('2026-06-02T12:00:00'), 'c').number).toBe('2026-003');
  });

  it('does not reuse numbers even if the deleted entry were purged', () => {
    let index = empty();
    index = issue(index, d('2026-06-01T12:00:00'), 'a').index;
    index = issue(index, d('2026-06-01T12:00:00'), 'b').index;
    index = { ...index, projects: index.projects.filter((p) => p.id !== 'b') };
    expect(issue(index, d('2026-06-02T12:00:00'), 'c').number).toBe('2026-003');
  });

  it('restarts the sequence in a new year and keeps the old counter', () => {
    let index = empty();
    index = issue(index, d('2026-12-31T23:00:00'), 'a').index;
    index = issue(index, d('2026-12-31T23:30:00'), 'b').index;
    const r = issue(index, d('2027-01-01T00:10:00'), 'c');
    expect(r.number).toBe('2027-001');
    expect(r.index.counters).toEqual({ '2026': 2, '2027': 1 });
    // going back to an old year (clock change) continues that year's counter
    expect(issue(r.index, d('2026-12-31T23:59:00'), 'd').number).toBe('2026-003');
  });

  it('skips numbers that exist in the registry even if the counter lags behind', () => {
    const index: ProjectIndex = {
      schemaVersion: INDEX_SCHEMA_VERSION,
      counters: { '2026': 1 },
      projects: [
        { id: 'a', number: '2026-001', name: '', createdAt: '', updatedAt: '' },
        { id: 'b', number: '2026-005', name: '', createdAt: '', updatedAt: '', deletedAt: 'x' },
      ],
    };
    expect(allocateProjectNumber(index, d('2026-06-01T12:00:00')).number).toBe('2026-006');
  });

  it('never returns a number already in the registry (100 projects)', () => {
    let index = empty();
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const r = issue(index, d('2026-06-01T12:00:00'), `p${i}`);
      expect(seen.has(r.number)).toBe(false);
      seen.add(r.number);
      index = r.index;
    }
  });
});
