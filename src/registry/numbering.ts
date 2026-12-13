import type { IndexEntry, ProjectIndex } from '../model/types';

// Project numbers: YYYY-NNN (B3). Counters run per calendar year, numbers are
// never reused: deleted projects stay in the registry and the counter never
// goes back.

const NUMBER_RE = /^(\d{4})-(\d{3,})$/;

export function formatProjectNumber(year: number, seq: number): string {
  return `${year}-${String(seq).padStart(3, '0')}`;
}

export function parseProjectNumber(value: string): { year: number; seq: number } | null {
  const m = NUMBER_RE.exec(value);
  if (!m) return null;
  return { year: Number(m[1]), seq: Number(m[2]) };
}

/** Highest sequence ever used in a year, by counter or by registry entries. */
function highestSeq(index: ProjectIndex, year: number): number {
  let max = index.counters[String(year)] ?? 0;
  for (const entry of index.projects) {
    const parsed = parseProjectNumber(entry.number);
    if (parsed && parsed.year === year && parsed.seq > max) max = parsed.seq;
  }
  return max;
}

export function isNumberTaken(index: ProjectIndex, number: string): boolean {
  return index.projects.some((p) => p.number === number);
}

/**
 * Issues the next free number for the year of `now` (local time).
 * Pure: returns a new index with the counter advanced; the caller adds the entry.
 */
export function allocateProjectNumber(
  index: ProjectIndex,
  now: Date,
): { index: ProjectIndex; number: string } {
  const year = now.getFullYear();
  let seq = highestSeq(index, year) + 1;
  let number = formatProjectNumber(year, seq);
  while (isNumberTaken(index, number)) {
    seq += 1;
    number = formatProjectNumber(year, seq);
  }
  return {
    index: { ...index, counters: { ...index.counters, [String(year)]: seq } },
    number,
  };
}

export function activeEntries(index: ProjectIndex): IndexEntry[] {
  return index.projects
    .filter((p) => !p.deletedAt)
    .sort((a, b) => b.number.localeCompare(a.number));
}
