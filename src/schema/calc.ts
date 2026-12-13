import type { Group, GroupPhase, Project } from '../model/types';
import { panelGroups } from './topology';

// Hints only, not a design calculation to LVS HD 60364 (B1).
// UNVERIFIED: nominal voltages 230 V (phase) / 400 V (line), cosφ default 1.

export const U_PHASE = 230;
export const U_LINE = 400;

/** Calculated current of a group, A; undefined if the load is not set. */
export function groupCurrent(group: Group): number | undefined {
  if (group.loadKW === undefined || group.loadKW === null) return undefined;
  const cos = group.cosPhi && group.cosPhi > 0 ? group.cosPhi : 1;
  const w = group.loadKW * 1000;
  return group.phase === '3ph' ? w / (Math.sqrt(3) * U_LINE * cos) : w / (U_PHASE * cos);
}

export function panelLoadKW(project: Project, panelNo: number): number {
  return panelGroups(project, panelNo).reduce((s, g) => s + (g.loadKW ?? 0), 0);
}

/** Load per phase, kW. 3-phase groups are split equally. Single-phase projects put everything on L1. */
export function phaseLoadsKW(project: Project, panelNo: number): Record<'L1' | 'L2' | 'L3', number> {
  const out = { L1: 0, L2: 0, L3: 0 };
  for (const g of panelGroups(project, panelNo)) {
    const p = g.loadKW ?? 0;
    const phase: GroupPhase = project.phases === 1 ? 'L1' : g.phase;
    if (phase === '3ph') {
      out.L1 += p / 3;
      out.L2 += p / 3;
      out.L3 += p / 3;
    } else out[phase] += p;
  }
  return out;
}

/** Current per phase, A (sum of group currents on that phase). */
export function phaseCurrentsA(project: Project, panelNo: number): Record<'L1' | 'L2' | 'L3', number> {
  const out = { L1: 0, L2: 0, L3: 0 };
  for (const g of panelGroups(project, panelNo)) {
    const i = groupCurrent(g) ?? 0;
    const phase: GroupPhase = project.phases === 1 ? 'L1' : g.phase;
    if (phase === '3ph') {
      out.L1 += i;
      out.L2 += i;
      out.L3 += i;
    } else out[phase] += i;
  }
  return out;
}

export const round1 = (x: number) => Math.round(x * 10) / 10;
