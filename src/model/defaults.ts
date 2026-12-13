import type { CableRatingRow, Panel, ProjectSettings } from './types';

// UNVERIFIED: B6 default table "Cu section → max breaker", from memory, without
// installation method. Confirmed by Oleg's practice on 2026-12-13 (not by a
// standard); 4 mm² = 20 A by his decision (B6 said 25 A).
export const DEFAULT_CABLE_TABLE: CableRatingRow[] = [
  { sectionMm2: 1.5, maxBreakerA: 10 },
  { sectionMm2: 2.5, maxBreakerA: 16 },
  { sectionMm2: 4, maxBreakerA: 20 },
  { sectionMm2: 6, maxBreakerA: 32 },
  { sectionMm2: 10, maxBreakerA: 40 },
  { sectionMm2: 16, maxBreakerA: 63 },
];

// UNVERIFIED: default expected short-circuit current at the input (B6, R7).
export const DEFAULT_ISC_KA = 6;

export const defaultSettings = (): ProjectSettings => ({
  cableTable: DEFAULT_CABLE_TABLE.map((r) => ({ ...r })),
});

export const defaultPanel = (): Panel => ({ panelNo: 1, name: 'Щит 1', role: 'main' });
