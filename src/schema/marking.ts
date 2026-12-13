import type { FunctionClass, Project, Uuid } from '../model/types';
import { chainOrder, panelGroups } from './topology';

// Designations (B7). Stage 3: GOST 2.710 letters, numbering through the panel
// by kind in chain order (top to bottom, left to right on the diagram).
// Stage 4 adds the IEC / custom profiles and panel prefixes.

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

/** Designation of every device in a panel: pinned ones kept, the rest numbered per code. */
export function panelDesignations(project: Project, panelNo: number): Map<Uuid, string> {
  const out = new Map<Uuid, string>();
  const counters = new Map<string, number>();
  for (const d of chainOrder(project, panelNo)) {
    if (d.designationPinned && d.designation) {
      out.set(d.id, d.designation);
      continue;
    }
    const code = GOST_CODES[d.functionClass];
    if (!code) continue;
    const n = (counters.get(code) ?? 0) + 1;
    counters.set(code, n);
    out.set(d.id, `${code}${n}`);
  }
  // Group cables: W<group> (single panel, no prefix; B7 "2W3" with prefix in stage 4).
  for (const g of panelGroups(project, panelNo)) {
    const cable = g.cableId ? project.cables.find((c) => c.id === g.cableId) : undefined;
    if (cable) out.set(cable.id, cable.designation && cable.designation.trim() ? cable.designation : `W${g.groupNo}`);
  }
  return out;
}

export function projectDesignations(project: Project): Map<Uuid, string> {
  const out = new Map<Uuid, string>();
  for (const p of project.panels) for (const [k, v] of panelDesignations(project, p.panelNo)) out.set(k, v);
  return out;
}

/** Short designations of devices and cables use Latin letters only (user decision 13.12). */
const LATIN_DESIGNATION = /^[A-Za-z0-9.+\-]*$/;

export function isLatinDesignation(value: string): boolean {
  return LATIN_DESIGNATION.test(value);
}
