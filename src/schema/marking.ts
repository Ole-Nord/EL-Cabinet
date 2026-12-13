import type { FunctionClass, Project, Uuid } from '../model/types';
import { chainOrder, panelGroups } from './topology';
import { pointDesignations } from './points';

// Designations (B7): letters from the marking profile (GOST 2.710, IEC 81346-2,
// custom), numbering through each panel by code in chain order (top to bottom,
// left to right on the diagram), panel prefix by the project's prefix scheme.

/* UNVERIFIED: codes marked * in B7 (QD, QFD, KV, K, KT, PI, XT, XS, EL, SA, M, EK)
   are common practice, not checked against GOST 2.710. */
export const GOST_CODES: Record<FunctionClass, string> = {
  mcb: 'QF',
  rcbo: 'QFD',
  rcd: 'QD',
  switchDisconnector: 'QS',
  loadSwitch: 'QW',
  spd: 'FV',
  fuse: 'FU',
  contactor: 'KM',
  voltageRelay: 'KV',
  impulseRelay: 'K',
  timer: 'KT',
  meter: 'PI',
  pilotLamp: 'HL',
  terminal: 'XT',
  busbar: '',
  enclosure: '',
  cable: 'W',
  socket: 'XS',
  luminaire: 'EL',
  lightSwitch: 'SA',
  motor: 'M',
  heater: 'EK',
};

/* UNVERIFIED: IEC 81346-2 codes from B7 (one code per class where B7 gives two:
   FC for breakers and RCBO, FB for RCD, QB for switches, KF for relays). */
export const IEC_CODES: Record<FunctionClass, string> = {
  mcb: 'FC',
  rcbo: 'FC',
  rcd: 'FB',
  switchDisconnector: 'QB',
  loadSwitch: 'QB',
  spd: 'FA',
  fuse: 'FC',
  contactor: 'QA',
  voltageRelay: 'KF',
  impulseRelay: 'KF',
  timer: 'KF',
  meter: 'PG',
  pilotLamp: 'PF',
  terminal: 'XD',
  busbar: '',
  enclosure: '',
  cable: 'W',
  socket: 'XD',
  luminaire: 'EA',
  lightSwitch: 'SF',
  motor: 'MA',
  heater: 'EB',
};

/** Letter codes of the project's marking profile (custom codes fall back to GOST). */
export function profileCodes(project: Project): Record<FunctionClass, string> {
  if (project.markingProfile === 'iec') return IEC_CODES;
  if (project.markingProfile === 'custom') {
    const out = { ...GOST_CODES };
    for (const [fc, code] of Object.entries(project.settings.customCodes ?? {}) as [FunctionClass, string | undefined][]) {
      if (code !== undefined && code.trim() !== '') out[fc] = code.trim();
    }
    return out;
  }
  return GOST_CODES;
}

/** B7 prefixes: none QF1, panel number 2QF1, IEC style +P2-QF1. */
export function withPrefix(project: Project, panelNo: number, base: string): string {
  if (project.prefixScheme === 'panelNumber') return `${panelNo}${base}`;
  if (project.prefixScheme === 'iec') return `+P${panelNo}-${base}`;
  return base;
}

/** Designation of every device in a panel: pinned ones kept, the rest numbered per code. */
export function panelDesignations(project: Project, panelNo: number): Map<Uuid, string> {
  const out = new Map<Uuid, string>();
  const counters = new Map<string, number>();
  const codes = profileCodes(project);
  for (const d of chainOrder(project, panelNo)) {
    if (d.designationPinned && d.designation) {
      out.set(d.id, d.designation);
      continue;
    }
    const code = codes[d.functionClass];
    if (!code) continue;
    const n = (counters.get(code) ?? 0) + 1;
    counters.set(code, n);
    out.set(d.id, withPrefix(project, panelNo, `${code}${n}`));
  }
  // Group cables 2W3 (prefix + W + group); feeder cables between panels W1-2 (B7).
  const w = codes.cable || 'W';
  for (const g of panelGroups(project, panelNo)) {
    const cable = g.cableId ? project.cables.find((c) => c.id === g.cableId) : undefined;
    if (!cable) continue;
    const auto = g.feedsPanelNo !== undefined ? `${w}${panelNo}-${g.feedsPanelNo}` : withPrefix(project, panelNo, `${w}${g.groupNo}`);
    out.set(cable.id, cable.designation && cable.designation.trim() ? cable.designation : auto);
  }
  return out;
}

export function projectDesignations(project: Project): Map<Uuid, string> {
  const out = new Map<Uuid, string>();
  for (const p of project.panels) for (const [k, v] of panelDesignations(project, p.panelNo)) out.set(k, v);
  for (const [k, v] of pointDesignations(project)) out.set(k, v);
  return out;
}

export interface MarkingWarning {
  kind: 'code' | 'designation';
  /** Function class (custom code) or device / cable id (designation). */
  ref: string;
  value: string;
}

/** Cyrillic or other non-Latin characters in custom codes and designations: a warning, never a block (B10). */
export function markingWarnings(project: Project): MarkingWarning[] {
  const out: MarkingWarning[] = [];
  if (project.markingProfile === 'custom')
    for (const [fc, code] of Object.entries(project.settings.customCodes ?? {})) if (code && !isLatinDesignation(code)) out.push({ kind: 'code', ref: fc, value: code });
  for (const [id, des] of projectDesignations(project)) if (!isLatinDesignation(des)) out.push({ kind: 'designation', ref: id, value: des });
  return out;
}

/** Short designations of devices and cables use Latin letters only (user decision 13.12). */
const LATIN_DESIGNATION = /^[A-Za-z0-9.+\-]*$/;

export function isLatinDesignation(value: string): boolean {
  return LATIN_DESIGNATION.test(value);
}
