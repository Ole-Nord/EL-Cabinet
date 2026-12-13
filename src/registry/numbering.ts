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

// --- Drafts (stage 2) -------------------------------------------------------
// Once Google Drive is linked, the registry on Drive is the single source of
// permanent numbers. A project created on a device gets a draft number first;
// sync replaces it with a permanent one.

export const DRAFT_PREFIX = 'DRAFT-';
const DRAFT_COUNTER = 'draft';

export function isDraftNumber(value: string): boolean {
  return value.startsWith(DRAFT_PREFIX);
}

/** Issues the next local draft number (DRAFT-001, …). Draft numbers are device-local. */
export function allocateDraftNumber(index: ProjectIndex): { index: ProjectIndex; number: string } {
  let seq = (index.counters[DRAFT_COUNTER] ?? 0) + 1;
  let number = `${DRAFT_PREFIX}${String(seq).padStart(3, '0')}`;
  while (isNumberTaken(index, number)) {
    seq += 1;
    number = `${DRAFT_PREFIX}${String(seq).padStart(3, '0')}`;
  }
  return { index: { ...index, counters: { ...index.counters, [DRAFT_COUNTER]: seq } }, number };
}

/** Permanent year counters only (drops the device-local draft counter). */
export function permanentCounters(counters: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(counters)) if (k !== DRAFT_COUNTER) out[k] = v;
  return out;
}

export function draftCounter(counters: Record<string, number>): Record<string, number> {
  const v = counters[DRAFT_COUNTER];
  return v === undefined ? {} : { [DRAFT_COUNTER]: v };
}

/**
 * Registers a permanent number the project already has (issued locally before
 * Drive was linked) if nobody in `index` holds it; advances the year counter so
 * it is never issued again. Returns null if the number is taken or not permanent.
 */
export function claimExistingNumber(index: ProjectIndex, number: string): ProjectIndex | null {
  const parsed = parseProjectNumber(number);
  if (!parsed || isNumberTaken(index, number)) return null;
  const key = String(parsed.year);
  const counter = Math.max(index.counters[key] ?? 0, parsed.seq);
  return { ...index, counters: { ...index.counters, [key]: counter } };
}
