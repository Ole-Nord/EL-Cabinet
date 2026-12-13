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

/**
 * Demand factor (коэффициент одновременности) of a panel: not all loads run at
 * once (user decision 13.12). Applied once, to the panel's own final groups;
 * feeder groups already carry the child panel's calculated load.
 * UNVERIFIED: default 0.7 from memory, editable per panel.
 */
export const DEFAULT_DEMAND_FACTOR = 0.7;

export function demandFactor(project: Project, panelNo: number): number {
  const k = project.panels.find((p) => p.panelNo === panelNo)?.demandFactor;
  return k !== undefined && k > 0 && k <= 1 ? k : DEFAULT_DEMAND_FACTOR;
}

function weight(project: Project, g: Group, demand: boolean): number {
  return demand && g.feedsPanelNo === undefined ? demandFactor(project, g.panelNo) : 1;
}

/** Installed load: sum of the groups (feeders count with the child panel's calculated load). */
export function panelLoadKW(project: Project, panelNo: number): number {
  return panelGroups(project, panelNo).reduce((s, g) => s + (g.loadKW ?? 0), 0);
}

/** Calculated load: own groups × demand factor + feeders. Used by R9 and feeder groups. */
export function panelDemandKW(project: Project, panelNo: number): number {
  return panelGroups(project, panelNo).reduce((s, g) => s + (g.loadKW ?? 0) * weight(project, g, true), 0);
}

/** Load per phase, kW. 3-phase groups are split equally. Single-phase projects put everything on L1. */
export function phaseLoadsKW(project: Project, panelNo: number, demand = false): Record<'L1' | 'L2' | 'L3', number> {
  const out = { L1: 0, L2: 0, L3: 0 };
  for (const g of panelGroups(project, panelNo)) {
    const p = (g.loadKW ?? 0) * weight(project, g, demand);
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
export function phaseCurrentsA(project: Project, panelNo: number, demand = false): Record<'L1' | 'L2' | 'L3', number> {
  const out = { L1: 0, L2: 0, L3: 0 };
  for (const g of panelGroups(project, panelNo)) {
    const i = (groupCurrent(g) ?? 0) * weight(project, g, demand);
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
