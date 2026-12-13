import { describe, expect, it } from 'vitest';
import { BASE_CATALOG } from '../src/catalog/baseCatalog';
import type { Project } from '../src/model/types';
import { panelDemandKW, panelLoadKW } from '../src/schema/calc';
import { addPanel, syncFeeders } from '../src/schema/panels';
import { evaluate, RULES, type RuleId } from '../src/rules/evaluate';
import { groupCurrent } from '../src/schema/calc';
import { panelDesignations } from '../src/schema/marking';
import apartmentJson from './fixtures/apartment.json';

const apartment = (): Project => structuredClone(apartmentJson) as unknown as Project;
const ids = (p: Project, rule: RuleId) => evaluate(p, BASE_CATALOG).filter((v) => v.ruleId === rule);
const dev = (p: Project, id: string) => p.devices.find((d) => d.id === id)!;
const group = (p: Project, no: number) => p.groups.find((g) => g.groupNo === no)!;
const cable = (p: Project, no: number) => p.cables.find((c) => c.id === `c-g${no}`)!;

describe('fixture "Квартира"', () => {
  it('references only catalog items that exist', () => {
    for (const d of apartment().devices) expect(BASE_CATALOG.some((i) => i.id === d.catalogRef), d.catalogRef).toBe(true);
  });
  it('is clean: no rule fires', () => {
    expect(evaluate(apartment(), BASE_CATALOG)).toEqual([]);
  });
  it('has 10 groups, single phase, TN-C-S', () => {
    const p = apartment();
    expect(p.groups).toHaveLength(10);
    expect([p.phases, p.earthingSystem]).toEqual([1, 'TN-C-S']);
  });
});

describe('designations (GOST, one panel)', () => {
  it('numbers by kind in chain order', () => {
    const p = apartment();
    const d = panelDesignations(p, 1);
    expect(d.get('d-main')).toBe('QS1');
    expect(d.get('d-spd')).toBe('FV1');
    expect(d.get('d-rcd1')).toBe('QD1');
    expect(d.get('d-g1')).toBe('QF1');
    expect(d.get('d-g3')).toBe('QF3');
    expect(d.get('d-g10')).toBe('QF9');
    expect(d.get('d-g9')).toBe('QFD1');
    expect(d.get('c-g7')).toBe('W7');
  });
});

describe('R1 cable section vs breaker', () => {
  it('fires when C16 protects 1.5 mm²', () => {
    const p = apartment();
    cable(p, 3).sectionMm2 = 1.5;
    expect(ids(p, 'R1').map((v) => v.groupNo)).toEqual([3]);
  });
  it('warns about a section missing from the table', () => {
    const p = apartment();
    cable(p, 3).sectionMm2 = 3;
    expect(ids(p, 'R1')[0]?.messageKey).toBe('rule.R1.unknownSection');
  });
  it('uses the edited table', () => {
    const p = apartment();
    p.settings.cableTable.find((r) => r.sectionMm2 === 2.5)!.maxBreakerA = 13;
    expect(ids(p, 'R1').length).toBeGreaterThan(0);
  });
});

describe('R2 calculated current vs breaker', () => {
  it('fires when 4 kW is on a C16', () => {
    const p = apartment();
    group(p, 3).loadKW = 4; // 17.4 A
    expect(ids(p, 'R2').map((v) => v.groupNo)).toEqual([3]);
  });
  it('current formula: 3.68 kW at 230 V = 16 A; 3-phase uses √3·400', () => {
    expect(groupCurrent({ panelNo: 1, groupNo: 1, name: '', purpose: 'other', phase: 'L1', loadKW: 3.68, protectionIds: [] })).toBeCloseTo(16, 5);
    expect(groupCurrent({ panelNo: 1, groupNo: 1, name: '', purpose: 'other', phase: '3ph', loadKW: 11, protectionIds: [] })).toBeCloseTo(15.88, 1);
  });
});

describe('R3 RCD rating', () => {
  it('fires when a 25 A RCD carries more than 25 A and nothing protective is above', () => {
    const p = apartment();
    dev(p, 'd-rcd2').catalogRef = 'easy9-rcd-2p-25a-30ma-ac'; // stove+boiler+dishwasher ≈ 33.5 A
    expect(ids(p, 'R3').map((v) => v.deviceId)).toEqual(['d-rcd2']);
  });
  it('passes when the upstream breaker is not larger than the RCD', () => {
    const p = apartment();
    dev(p, 'd-rcd2').catalogRef = 'easy9-rcd-2p-25a-30ma-ac';
    p.devices.push({ id: 'd-up', panelNo: 1, functionClass: 'mcb', catalogRef: 'acti9-mcb-1p-c25', parentId: 'd-main' });
    dev(p, 'd-rcd2').parentId = 'd-up';
    expect(ids(p, 'R3')).toEqual([]);
  });
});

describe('R4 RCD ≤ 30 mA for bathroom, wet appliances, sockets, outdoor', () => {
  it('fires when a socket group has no RCD', () => {
    const p = apartment();
    dev(p, 'd-g3').parentId = 'd-main';
    expect(ids(p, 'R4').map((v) => v.groupNo)).toEqual([3]);
  });
  it('fires when the RCD is 100 mA', () => {
    const p = apartment();
    dev(p, 'd-rcd1').catalogRef = 'acti9-rcd-2p-63a-100ma-a-s';
    expect(ids(p, 'R4').map((v) => v.groupNo)).toEqual([3, 4, 5, 6]);
  });
  it('accepts an RCBO as the RCD', () => {
    expect(ids(apartment(), 'R4')).toEqual([]); // group 9 is on an RCBO
  });
  it('covers boiler, washer and other wet appliances', () => {
    const p = apartment();
    dev(p, 'd-g8').parentId = 'd-main'; // boiler
    dev(p, 'd-g6').parentId = 'd-main'; // washer
    const g10 = p.groups.find((g) => g.groupNo === 10)!;
    g10.purpose = 'wet';
    dev(p, 'd-g10').parentId = 'd-main';
    expect(ids(p, 'R4').map((v) => v.groupNo)).toEqual([6, 8, 10]);
  });
  it('does not require an RCD for lighting', () => {
    const p = apartment();
    expect(dev(p, 'd-g1').parentId).toBe('d-main');
    expect(ids(p, 'R4')).toEqual([]);
  });
  it('is silenced by the designer waiver, the waiver does not silence R6', () => {
    const p = apartment();
    dev(p, 'd-g8').parentId = 'd-main';
    p.groups.find((g) => g.groupNo === 8)!.rcdWaived = true;
    expect(ids(p, 'R4')).toEqual([]);
    p.earthingSystem = 'TT';
    expect(ids(p, 'R6').map((v) => v.groupNo)).toContain(8);
  });
});

describe('R5 RCD selectivity', () => {
  it('fires for a non-selective RCD above another RCD', () => {
    const p = apartment();
    p.devices.push({ id: 'd-in', panelNo: 1, functionClass: 'rcd', catalogRef: 'easy9-rcd-2p-63a-30ma-ac', parentId: 'd-main' });
    dev(p, 'd-rcd1').parentId = 'd-in';
    expect(ids(p, 'R5').map((v) => v.deviceId)).toEqual(['d-in']);
  });
  it('passes for type S with IΔn ≥ 3×', () => {
    const p = apartment();
    p.devices.push({ id: 'd-in', panelNo: 1, functionClass: 'rcd', catalogRef: 'acti9-rcd-2p-63a-100ma-a-s', parentId: 'd-main' });
    dev(p, 'd-rcd1').parentId = 'd-in';
    expect(ids(p, 'R5')).toEqual([]);
  });
});

describe('R6 TT needs RCDs', () => {
  it('fires for TT groups without RCD (lighting)', () => {
    const p = apartment();
    p.earthingSystem = 'TT';
    expect(ids(p, 'R6').map((v) => v.groupNo)).toEqual([1, 2]);
  });
  it('passes with an input RCD', () => {
    const p = apartment();
    p.earthingSystem = 'TT';
    p.devices.push({ id: 'd-in', panelNo: 1, functionClass: 'rcd', catalogRef: 'acti9-rcd-2p-63a-100ma-a-s', parentId: 'd-main' });
    for (const id of ['d-g1', 'd-g2', 'd-rcd1', 'd-rcd2', 'd-g9']) dev(p, id).parentId = 'd-in';
    expect(ids(p, 'R6')).toEqual([]);
  });
});

describe('R7 breaking capacity', () => {
  it('fires for Easy9 4.5 kA at 6 kA', () => {
    const p = apartment();
    dev(p, 'd-g3').catalogRef = 'easy9-mcb-1p-c16';
    expect(ids(p, 'R7').map((v) => v.deviceId)).toEqual(['d-g3']);
  });
  it('follows the panel short-circuit current', () => {
    const p = apartment();
    dev(p, 'd-g3').catalogRef = 'easy9-mcb-1p-c16';
    p.panels[0]!.iscKA = 4.5;
    expect(ids(p, 'R7')).toEqual([]);
  });
  it('warns when Icn is unknown', () => {
    const p = apartment();
    dev(p, 'd-g3').catalogRef = undefined;
    dev(p, 'd-g3').overrides = { inA: 16 };
    expect(ids(p, 'R7')[0]?.messageKey).toBe('rule.R7.unknown');
  });
});

describe('R8 phase imbalance (3-phase)', () => {
  it('fires when everything is on L1', () => {
    const p = apartment();
    p.phases = 3;
    expect(ids(p, 'R8')).toHaveLength(1);
  });
  it('hints which single-phase group to move to which phase', () => {
    const p = apartment();
    p.phases = 3;
    const v = ids(p, 'R8')[0]!;
    expect(v.messageKey).toBe('rule.R8.hint');
    expect(v.params).toMatchObject({ from: 'L1' });
    expect(['L2', 'L3']).toContain(v.params!.to);
    expect(Number(v.params!.after)).toBeLessThan(Number(v.params!.imbalance));
    expect(v.level).toBe('warning');
  });
  it('passes when balanced', () => {
    const p = apartment();
    p.phases = 3;
    for (const g of p.groups) g.phase = '3ph';
    expect(ids(p, 'R8')).toEqual([]);
  });
});

describe('R9 panel load', () => {
  it('fires above the allowed power (calculated load = installed × demand factor)', () => {
    const p = apartment();
    const installed = panelLoadKW(p, 1);
    p.panels[0]!.allowedPowerKW = installed * 0.8;
    expect(ids(p, 'R9')).toEqual([]); // 0.7 × installed fits
    p.panels[0]!.demandFactor = 1;
    const v = ids(p, 'R9')[0];
    expect(v?.messageKey).toBe('rule.R9.power');
    expect(v?.params).toMatchObject({ k: 1 });
  });
  it('the demand factor is applied once: feeders carry the child panel calculated load', () => {
    const p = apartment();
    addPanel(p, BASE_CATALOG, 'ЩР 2', 1);
    const g = addGroup(p, 2, undefined, false, BASE_CATALOG);
    g.loadKW = 2;
    p.panels[0]!.demandFactor = 0.5;
    syncFeeders(p);
    expect(p.groups.find((x) => x.feedsPanelNo === 2)!.loadKW).toBe(1.4);
    expect(panelDemandKW(p, 1)).toBeCloseTo(0.5 * (panelLoadKW(p, 1) - 1.4) + 1.4, 6);
  });
  it('fires above the main switch rating', () => {
    const p = apartment();
    dev(p, 'd-main').catalogRef = 'acti9-switch-2p-40a';
    expect(ids(p, 'R9')[0]?.messageKey).toBe('rule.R9.main');
  });
});

describe('R10 enclosure fill', () => {
  it('fires above 80 %', () => {
    const p = apartment();
    p.panels[0]!.enclosureRef = 'resi9-enclosure-1x13'; // 19 of 13 modules
    expect(ids(p, 'R10')).toHaveLength(1);
  });
});

describe('R11 unique designations', () => {
  it('fires when a pinned designation repeats an automatic one', () => {
    const p = apartment();
    dev(p, 'd-g9').designation = 'QF1';
    dev(p, 'd-g9').designationPinned = true;
    expect(ids(p, 'R11').map((v) => v.deviceId).sort()).toEqual(['d-g1', 'd-g9']);
  });
});

describe('rules as data', () => {
  it('a disabled rule does not fire', () => {
    const p = apartment();
    cable(p, 3).sectionMm2 = 1.5;
    const off = RULES.map((r) => (r.id === 'R1' ? { ...r, enabled: false } : r));
    expect(evaluate(p, BASE_CATALOG, off).filter((v) => v.ruleId === 'R1')).toEqual([]);
  });
  it('the level comes from rules.json', () => {
    const p = apartment();
    cable(p, 3).sectionMm2 = 1.5;
    const warn = RULES.map((r) => (r.id === 'R1' ? { ...r, level: 'warning' as const } : r));
    expect(evaluate(p, BASE_CATALOG, warn).find((v) => v.ruleId === 'R1')?.level).toBe('warning');
  });
});

import { layoutPanel } from '../src/schema/layout';
describe('diagram layout', () => {
  it('puts every group in its own column, in group order, on one row', () => {
    const l = layoutPanel(apartment(), 1);
    const xs = l.groups.sort((a, b) => a.group.groupNo - b.group.groupNo).map((g) => g.x);
    expect(new Set(xs).size).toBe(10);
    expect(new Set(l.groups.map((g) => g.y)).size).toBe(1);
    const spd = l.nodes.find((n) => n.device.id === 'd-spd')!;
    expect(spd.side).toBe(true);
  });
});

import { addGroup, allowedNext, removeDevice } from '../src/schema/edit';
describe('editing the chain', () => {
  it('suggests B5 order: after the main switch come SPD, RCD, groups', () => {
    expect(allowedNext(dev(apartment(), 'd-main'))).toEqual(['voltageRelay', 'spd', 'rcdInput', 'rcd', 'group', 'groupRcbo']);
    expect(allowedNext(undefined)).toContain('switchDisconnector');
  });
  it('adds a group with breaker and cable, numbered next', () => {
    const p = apartment();
    const g = addGroup(p, 1, 'd-rcd1', false, BASE_CATALOG);
    expect(g.groupNo).toBe(11);
    expect(p.devices.find((d) => d.id === g.protectionIds[0])?.catalogRef).toBe('acti9-mcb-1p-c16');
    expect(evaluate(p, BASE_CATALOG).filter((v) => v.level === 'error')).toEqual([]);
  });
  it('removing an RCD moves its groups up to the main switch', () => {
    const p = apartment();
    removeDevice(p, 'd-rcd1');
    expect(dev(p, 'd-g3').parentId).toBe('d-main');
    expect(ids(p, 'R4').map((v) => v.groupNo)).toEqual([3, 4, 5, 6]);
  });
});

import { insertInSeries } from '../src/schema/edit';
describe('insert in series', () => {
  it('an input RCD after the main switch takes over everything below it', () => {
    const p = apartment();
    p.earthingSystem = 'TT';
    const rcd = insertInSeries(p, 1, 'd-main', 'rcd', BASE_CATALOG);
    expect(dev(p, 'd-g1').parentId).toBe(rcd.id);
    expect(ids(p, 'R6')).toEqual([]);
  });
});

describe('R1 default table: 4 mm² = 20 A (Oleg, 2026-12-13)', () => {
  it('C25 on 4 mm² fires, C20 does not', () => {
    const p = apartment();
    cable(p, 7).sectionMm2 = 4;
    dev(p, 'd-g7').catalogRef = 'acti9-mcb-1p-c25';
    expect(ids(p, 'R1')[0]?.params.max).toBe(20);
    dev(p, 'd-g7').catalogRef = 'acti9-mcb-1p-c20';
    expect(ids(p, 'R1')).toEqual([]);
  });
});

import { isLatinDesignation, projectDesignations } from '../src/schema/marking';
describe('Latin-only designations', () => {
  it('all generated designations of the apartment are Latin', () => {
    const p = apartment();
    for (const d of projectDesignations(p).values()) expect(isLatinDesignation(d), d).toBe(true);
  });
  it('flags Cyrillic in a manual designation', () => {
    expect(isLatinDesignation('QF1')).toBe(true);
    expect(isLatinDesignation('+P3-QF1')).toBe(true);
    expect(isLatinDesignation('ЩР1')).toBe(false);
    expect(isLatinDesignation('QF1а')).toBe(false);
  });
});
