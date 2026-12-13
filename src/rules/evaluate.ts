import { railFill } from '../schema/rails';
import { findItem } from '../catalog/catalog';
import type { CatalogItem } from '../catalog/types';
import { DEFAULT_ISC_KA } from '../model/defaults';
import type { Group, GroupPurpose, Project, Uuid } from '../model/types';
import { demandFactor, groupCurrent, panelDemandKW, panelLoadKW, phaseCurrentsA, phaseLoadsKW, round1 } from '../schema/calc';
import { projectDesignations } from '../schema/marking';
import { kindInfo, pointDesignations, pointGroup } from '../schema/points';
import {
  ancestors,
  cableOf,
  groupChain,
  groupDevice,
  groupsBelow,
  mainDevice,
  panelDevices,
  panelGroups,
  params,
  PROTECTIVE,
  RESIDUAL,
} from '../schema/topology';
import rulesFile from './rules.json';
import { isThreePhase } from '../schema/edit';

// Rules R1–R16 (B6). Rules are data (rules.json: level, on/off, parameters);
// the checks below read them. Nothing here blocks the user: an error and a
// warning differ only in colour and sort order.

export type Level = 'error' | 'warning';
export type RuleId = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7' | 'R8' | 'R9' | 'R10' | 'R11' | 'R12' | 'R13' | 'R14' | 'R15' | 'R16';

export interface RuleDef {
  id: RuleId;
  level: Level;
  enabled: boolean;
  title: string;
  params?: Record<string, unknown>;
}

export interface Violation {
  ruleId: RuleId;
  level: Level;
  panelNo: number;
  deviceId?: Uuid;
  groupNo?: number;
  /** Load point on the plan (R12, R13). */
  pointId?: Uuid;
  /** i18n key: rule.<id> or rule.<id>.<variant>. */
  messageKey: string;
  params: Record<string, string | number>;
}

export const RULES = rulesFile.rules as RuleDef[];

export function evaluate(project: Project, catalog: CatalogItem[], rules: RuleDef[] = RULES): Violation[] {
  const out: Violation[] = [];
  const def = (id: RuleId) => rules.find((r) => r.id === id && r.enabled);
  const add = (id: RuleId, v: Omit<Violation, 'ruleId' | 'level' | 'messageKey'> & { variant?: string }) => {
    const r = def(id);
    if (!r) return;
    const { variant, ...rest } = v;
    out.push({ ruleId: id, level: r.level, messageKey: variant ? `rule.${id}.${variant}` : `rule.${id}`, ...rest });
  };
  const p = (id: Uuid | undefined) => {
    const d = project.devices.find((x) => x.id === id);
    return d ? params(d, catalog) : {};
  };

  for (const panel of project.panels) {
    const panelNo = panel.panelNo;
    const groups = panelGroups(project, panelNo);
    const devices = panelDevices(project, panelNo);

    for (const g of groups) {
      const dev = groupDevice(project, g);
      const dp = dev ? params(dev, catalog) : {};
      const cable = cableOf(project, g);
      const current = groupCurrent(g);

      // R1: breaker In ≤ max breaker for the cable section
      if (def('R1') && dev && dp.inA !== undefined && cable) {
        const row = project.settings.cableTable.find((r) => r.sectionMm2 === cable.sectionMm2);
        if (!row) add('R1', { panelNo, deviceId: dev.id, groupNo: g.groupNo, variant: 'unknownSection', params: { group: g.groupNo, section: cable.sectionMm2 } });
        else if (dp.inA > row.maxBreakerA)
          add('R1', { panelNo, deviceId: dev.id, groupNo: g.groupNo, params: { group: g.groupNo, inA: dp.inA, section: cable.sectionMm2, max: row.maxBreakerA } });
      }

      // R2: calculated current ≤ breaker In
      if (dev && dp.inA !== undefined && current !== undefined && current > dp.inA)
        add('R2', { panelNo, deviceId: dev.id, groupNo: g.groupNo, params: { group: g.groupNo, current: round1(current), inA: dp.inA } });

      // R4: bathroom, wet appliances, sockets, outdoor under RCD ≤ 30 mA.
      // Lighting is not required. The designer may waive it per group (rcdWaived).
      const r4 = def('R4');
      const purposes = (r4?.params?.purposes as GroupPurpose[] | undefined) ?? ['bathroom', 'boiler', 'washer', 'wet', 'sockets', 'kitchen', 'outdoor'];
      const maxIdn = Number(r4?.params?.maxIdnMA ?? 30);
      const chain = groupChain(project, g);
      const rcds = chain.filter((d) => RESIDUAL.includes(d.functionClass));
      if (r4 && purposes.includes(g.purpose) && !g.rcdWaived) {
        const ok = rcds.some((d) => {
          const idn = params(d, catalog).idnMA;
          return idn !== undefined && idn <= maxIdn;
        });
        if (!ok) add('R4', { panelNo, deviceId: dev?.id, groupNo: g.groupNo, params: { group: g.groupNo, max: maxIdn } });
      }

      // R6: TT — every group behind an RCD (input RCD or its own)
      if (project.earthingSystem === 'TT' && rcds.length === 0)
        add('R6', { panelNo, deviceId: dev?.id, groupNo: g.groupNo, params: { group: g.groupNo } });
    }

    const designations = projectDesignations(project);
    const name = (id: Uuid) => designations.get(id) ?? '?';

    for (const d of devices) {
      const dp = params(d, catalog);

      // R3: RCD In ≥ upstream protective In, or ≥ sum of currents below it
      if (d.functionClass === 'rcd' && dp.inA !== undefined) {
        const upstream = ancestors(project, d).find((a) => PROTECTIVE.includes(a.functionClass) && p(a.id).inA !== undefined);
        const upIn = upstream ? p(upstream.id).inA : undefined;
        const below = groupsBelow(project, d).reduce((s, g) => s + (groupCurrent(g) ?? 0), 0);
        const okUp = upIn !== undefined && dp.inA >= upIn;
        const okBelow = dp.inA >= below;
        if (!okUp && !okBelow)
          add('R3', { panelNo, deviceId: d.id, params: { device: name(d.id), inA: dp.inA, upstream: upIn ?? '—', below: round1(below) } });
      }

      // R5: RCD selectivity against the nearest upstream RCD
      if (RESIDUAL.includes(d.functionClass) && dp.idnMA !== undefined) {
        const up = ancestors(project, d).find((a) => RESIDUAL.includes(a.functionClass));
        if (up) {
          const upP = p(up.id);
          const ratio = Number(def('R5')?.params?.ratio ?? 3);
          if (!upP.rcdSelective || upP.idnMA === undefined || upP.idnMA < ratio * dp.idnMA)
            add('R5', { panelNo, deviceId: up.id, params: { upstream: name(up.id), downstream: name(d.id), upIdn: upP.idnMA ?? '—', idn: dp.idnMA } });
        }
      }

      // R7: breaking capacity ≥ expected short-circuit current
      if (d.functionClass === 'mcb' || d.functionClass === 'rcbo') {
        const isc = panel.iscKA ?? Number(def('R7')?.params?.defaultIscKA ?? DEFAULT_ISC_KA);
        if (dp.icnKA === undefined) add('R7', { panelNo, deviceId: d.id, variant: 'unknown', params: { device: name(d.id) } });
        else if (dp.icnKA < isc) add('R7', { panelNo, deviceId: d.id, params: { device: name(d.id), icn: dp.icnKA, isc } });
      }
    }

    // R8: phase imbalance (3-phase), with a hint which 1-phase group to move
    if (project.phases === 3) {
      const loads = phaseLoadsKW(project, panelNo, true);
      const limit = Number(def('R8')?.params?.maxImbalance ?? 0.2);
      const imb = imbalance(loads);
      if (imb > limit) {
        const hint = balanceHint(project, panelNo, loads);
        add('R8', {
          panelNo,
          ...(hint ? { deviceId: groupDevice(project, hint.group)?.id, groupNo: hint.group.groupNo, variant: 'hint' } : {}),
          params: {
            imbalance: Math.round(imb * 100), l1: round1(loads.L1), l2: round1(loads.L2), l3: round1(loads.L3),
            ...(hint ? { group: hint.group.groupNo, from: hint.from, to: hint.to, after: Math.round(hint.after * 100) } : {}),
          },
        });
      }
    }

    // R9: calculated panel load (demand factor) vs allowed power and main device
    const k = demandFactor(project, panelNo);
    const total = panelDemandKW(project, panelNo);
    if (panel.allowedPowerKW !== undefined && total > panel.allowedPowerKW)
      add('R9', { panelNo, variant: 'power', params: { load: round1(total), installed: round1(panelLoadKW(project, panelNo)), k, allowed: panel.allowedPowerKW } });
    const main = mainDevice(project, panelNo);
    const mainIn = main ? params(main, catalog).inA : undefined;
    if (main && mainIn !== undefined) {
      const currents = phaseCurrentsA(project, panelNo, true);
      const maxI = Math.max(currents.L1, currents.L2, currents.L3);
      if (maxI > mainIn) add('R9', { panelNo, deviceId: main.id, variant: 'main', params: { current: round1(maxI), inA: mainIn, k, device: name(main.id) } });
    }

    // R10: enclosure fill (catalog or custom enclosure, rail devices only)
    const fill = railFill(project, panelNo, catalog);
    const maxFill = Number(def('R10')?.params?.maxFill ?? 0.8);
    if (fill.capacity > 0 && fill.fill > maxFill)
      add('R10', { panelNo, params: { used: fill.used, capacity: fill.capacity, fill: Math.round(fill.fill * 100) } });
  }

  // R11: unique designations in the project
  const designations = projectDesignations(project);
  const seen = new Map<string, Uuid[]>();
  for (const [id, des] of designations) seen.set(des, [...(seen.get(des) ?? []), id]);
  for (const [des, ids] of seen) {
    if (ids.length < 2) continue;
    for (const id of ids) {
      const d = project.devices.find((x) => x.id === id);
      add('R11', { panelNo: d?.panelNo ?? 1, deviceId: id, params: { designation: des, count: ids.length } });
    }
  }

  const name = (id: Uuid) => designations.get(id) ?? '?';
  const groupDeviceIds = new Set(project.groups.flatMap((g) => g.protectionIds));
  for (const d of project.devices) {
    // R14: not connected — dropped on empty space, disconnected, or its feeder is gone
    const parent = d.parentId ? project.devices.find((x) => x.id === d.parentId) : undefined;
    if (d.detached || (d.parentId && !parent))
      add('R14', { panelNo: d.panelNo, deviceId: d.id, params: { device: name(d.id) } });

    // R15: untypical order (B5). Input devices (meter, main switch, fuse) under an RCD,
    // a group breaker or an SPD; anything fed from an SPD or from a group breaker.
    if (parent) {
      const inputClass = ['meter', 'switchDisconnector', 'loadSwitch', 'fuse'].includes(d.functionClass);
      const parentIsBranch = parent.functionClass === 'rcd' || parent.functionClass === 'rcbo' || groupDeviceIds.has(parent.id);
      if ((inputClass && parentIsBranch) || parent.functionClass === 'spd' || groupDeviceIds.has(parent.id))
        add('R15', { panelNo: d.panelNo, deviceId: d.id, params: { device: name(d.id), parent: name(parent.id) } });
    }

    // R16: three-phase device in a single-phase project
    if (project.phases === 1 && isThreePhase(params(d, catalog).poles))
      add('R16', { panelNo: d.panelNo, deviceId: d.id, params: { device: name(d.id), poles: params(d, catalog).poles ?? '' } });
  }

  // R12, R13: load points (B9)
  const pdes = pointDesignations(project);
  const firstPanel = project.panels[0]?.panelNo ?? 1;
  for (const pt of project.loadPoints) {
    const g = pointGroup(project, pt);
    const room = project.rooms.find((r) => r.id === pt.roomId)?.name ?? '—';
    const panelNo = g?.panelNo ?? firstPanel;
    if (!g) add('R12', { panelNo, pointId: pt.id, params: { point: pdes.get(pt.id) ?? '?', room } });
    if (kindInfo(pt.kind).load && (pt.powerKW === undefined || pt.powerKW === null))
      add('R13', { panelNo, pointId: pt.id, ...(g ? { groupNo: g.groupNo } : {}), params: { point: pdes.get(pt.id) ?? '?', room } });
  }

  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'error' ? -1 : 1));
}

type PhaseLoads = Record<'L1' | 'L2' | 'L3', number>;

function imbalance(l: PhaseLoads): number {
  const v = [l.L1, l.L2, l.L3];
  const avg = (l.L1 + l.L2 + l.L3) / 3;
  return avg > 0 ? (Math.max(...v) - Math.min(...v)) / avg : 0;
}

/** R8 hint: the single-phase group whose move to another phase evens the panel best. */
function balanceHint(project: Project, panelNo: number, loads: PhaseLoads): { group: Group; from: string; to: string; after: number } | undefined {
  const k = demandFactor(project, panelNo);
  let best: { group: Group; from: string; to: string; after: number } | undefined;
  const now = imbalance(loads);
  for (const g of panelGroups(project, panelNo)) {
    if (g.phase === '3ph' || g.feedsPanelNo !== undefined || !g.loadKW) continue;
    const p = g.loadKW * k;
    for (const to of ['L1', 'L2', 'L3'] as const) {
      if (to === g.phase) continue;
      const next = { ...loads };
      next[g.phase] -= p;
      next[to] += p;
      const after = imbalance(next);
      if (after < now - 1e-9 && (!best || after < best.after)) best = { group: g, from: g.phase, to, after };
    }
  }
  return best;
}
