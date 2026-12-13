import { describe, expect, it } from 'vitest';
import { BASE_CATALOG } from '../src/catalog/baseCatalog';
import type { Project } from '../src/model/types';
import { evaluate, type RuleId } from '../src/rules/evaluate';
import { addGroup, removeGroup } from '../src/schema/edit';
import { markingWarnings, projectDesignations } from '../src/schema/marking';
import { addPanel, panelTree, removePanel, setPanelParent, syncFeeders } from '../src/schema/panels';
import { placements, railFill } from '../src/schema/rails';
import { feederGroup } from '../src/schema/topology';
import apartmentJson from './fixtures/apartment.json';
import houseJson from './fixtures/house.json';

const house = () => structuredClone(houseJson) as unknown as Project;
const apartment = () => structuredClone(apartmentJson) as unknown as Project;
const des = (p: Project) => projectDesignations(p);
const desOf = (p: Project, id: string) => des(p).get(id);
const rule = (p: Project, r: RuleId) => evaluate(p, BASE_CATALOG).filter((v) => v.ruleId === r);

describe('house fixture (A5): 3-phase TT, four panels', () => {
  it('has four panels as a tree: input → main → two room panels', () => {
    const p = house();
    expect(panelTree(p).map((n) => [n.panel.panelNo, n.depth])).toEqual([[1, 0], [2, 1], [3, 2], [4, 2]]);
    expect(p.earthingSystem).toBe('TT');
    expect(p.phases).toBe(3);
  });

  it('passes all checks', () => {
    const p = house();
    syncFeeders(p);
    expect(evaluate(p, BASE_CATALOG)).toEqual([]);
  });

  it('is marked without repeats; feeders W1-2, W2-3, W2-4; group cables 2W3', () => {
    const p = house();
    const all = [...des(p).values()];
    expect(new Set(all).size).toBe(all.length);
    expect(desOf(p, 'd-1-meter')).toBe('1PI1');
    expect(desOf(p, 'd-2-main')).toBe('2QF1'); // B25 input breaker
    expect(desOf(p, 'd-3-main')).toBe('3QS1');
    expect(desOf(p, 'd-4-g5')).toBe('4QFD1');
    expect(['c-1-g1', 'c-2-g8', 'c-2-g9'].map((id) => desOf(p, id))).toEqual(['W1-2', 'W2-3', 'W2-4']);
    expect(desOf(p, 'c-2-g3')).toBe('2W3');
    expect(rule(p, 'R11')).toEqual([]);
  });

  it('switches GOST ↔ IEC with one field, still without repeats', () => {
    const p = house();
    const gost = des(p);
    p.markingProfile = 'iec';
    const iec = des(p);
    expect(iec.get('d-2-main')).toBe('2FC1');
    expect(iec.get('d-3-main')).toBe('3QB1');
    expect(iec.get('d-2-rcd1')).toBe('2FB1');
    expect(iec.get('d-2-spd')).toBe('2FA1');
    expect(iec.get('d-1-meter')).toBe('1PG1');
    // breakers and RCBOs share FC: numbered through
    expect(iec.get('d-4-g5')).toBe('4FC5');
    const all = [...iec.values()];
    expect(new Set(all).size).toBe(all.length);
    expect(rule(p, 'R11')).toEqual([]);
    p.markingProfile = 'gost';
    expect(des(p)).toEqual(gost);
  });

  it('prefix schemes: 2QF1, +P2-QF1; no prefix repeats across panels (R11)', () => {
    const p = house();
    p.prefixScheme = 'iec';
    expect(desOf(p, 'd-2-g1')).toBe('+P2-QF2');
    expect(desOf(p, 'c-2-g3')).toBe('+P2-W3');
    expect(desOf(p, 'c-2-g8')).toBe('W2-3');
    p.prefixScheme = 'none';
    expect(desOf(p, 'd-2-g1')).toBe('QF2');
    expect(rule(p, 'R11').length).toBeGreaterThan(0);
  });

  it('rules see through panels: the 300 mA S RCD in panel 1 covers TT (R6) and selectivity (R5)', () => {
    let p = house();
    p.devices = p.devices.filter((d) => d.id !== 'd-1-rcd');
    for (const d of p.devices) if (d.parentId === 'd-1-rcd') d.parentId = 'd-1-main';
    const r6 = rule(p, 'R6').map((v) => `${v.panelNo}.${v.groupNo}`);
    expect(r6).toEqual(expect.arrayContaining(['2.3', '3.1', '4.1']));
    expect(r6).not.toContain('3.2'); // under its own RCD
    p = house();
    p.devices.find((d) => d.id === 'd-1-rcd')!.overrides = { rcdSelective: false };
    expect(rule(p, 'R5').map((v) => v.deviceId)).toContain('d-1-rcd');
  });

  it('each panel has its own rail layout and fill', () => {
    const p = house();
    expect(railFill(p, 1, BASE_CATALOG)).toMatchObject({ used: 16, capacity: 24 });
    expect(placements(p, 3, BASE_CATALOG).every((x) => x.device.panelNo === 3)).toBe(true);
    expect(rule(p, 'R10')).toEqual([]);
  });
});

describe('panels: add, move, remove', () => {
  it('a new panel fed from panel 1 gets a feeder group and cable W1-2 (1-phase: 1P, 3×6)', () => {
    const p = apartment();
    const panel = addPanel(p, BASE_CATALOG, 'ЩР 2', 1);
    expect(panel).toMatchObject({ panelNo: 2, parentPanelNo: 1, role: 'distribution' });
    const fg = feederGroup(p, 2)!;
    expect(fg).toMatchObject({ panelNo: 1, groupNo: 11, feedsPanelNo: 2, phase: 'L1', name: 'ЩР 2' });
    const cable = p.cables.find((c) => c.id === fg.cableId)!;
    expect(cable).toMatchObject({ cores: 3, sectionMm2: 6 });
    expect(panel.feederCableId).toBe(cable.id);
    expect(desOf(p, cable.id)).toBe('W1-2');
    // the feeder load follows the child panel
    const g = addGroup(p, 2, undefined, false, BASE_CATALOG);
    g.loadKW = 1.5;
    syncFeeders(p);
    expect(feederGroup(p, 2)!.loadKW).toBe(1.05); // 1.5 kW × default demand factor 0.7
  });

  it('a new panel in a 3-phase project gets a 3P feeder, 5 cores, phase 3ф', () => {
    const p = house();
    addPanel(p, BASE_CATALOG, 'Баня', 2);
    const fg = feederGroup(p, 5)!;
    const dev = p.devices.find((d) => d.id === fg.protectionIds[0])!;
    expect(dev.catalogRef).toBe('acti9-mcb-3p-c25');
    expect(fg.phase).toBe('3ph');
    expect(desOf(p, fg.cableId!)).toBe('W2-5');
  });

  it('moving a panel replaces its feeder; a loop is refused', () => {
    const p = house();
    expect(setPanelParent(p, BASE_CATALOG, 4, 3)).toBe(true);
    expect(p.groups.some((g) => g.panelNo === 2 && g.feedsPanelNo === 4)).toBe(false);
    const fg = feederGroup(p, 4)!;
    expect(fg.panelNo).toBe(3);
    expect(desOf(p, fg.cableId!)).toBe('W3-4');
    expect(p.panels.find((x) => x.panelNo === 4)!.parentPanelNo).toBe(3);
    expect(setPanelParent(p, BASE_CATALOG, 2, 4)).toBe(false);
  });

  it('removing a panel removes its devices and its feeder; the last panel stays', () => {
    const p = house();
    expect(removePanel(p, 3)).toBe(true);
    expect(p.panels.map((x) => x.panelNo)).toEqual([1, 2, 4]);
    expect(p.devices.some((d) => d.panelNo === 3)).toBe(false);
    expect(p.groups.some((g) => g.feedsPanelNo === 3)).toBe(false);
    expect(p.cables.some((c) => c.id === 'c-2-g8')).toBe(false);
    const a = apartment();
    expect(removePanel(a, 1)).toBe(false);
  });

  it('deleting the feeder group on the parent diagram makes the panel fed from outside', () => {
    const p = house();
    removeGroup(p, 2, 9);
    syncFeeders(p);
    const panel = p.panels.find((x) => x.panelNo === 4)!;
    expect(panel.parentPanelNo).toBeUndefined();
    expect(panelTree(p).find((n) => n.panel.panelNo === 4)!.depth).toBe(0);
  });
});

describe('custom profile and Latin-only marking (B7, B10)', () => {
  it('custom codes replace GOST letters; empty falls back to GOST', () => {
    const p = house();
    p.markingProfile = 'custom';
    p.settings.customCodes = { mcb: 'AV', socket: 'Rz' };
    expect(desOf(p, 'd-2-main')).toBe('2AV1');
    expect(desOf(p, 'd-2-rcd1')).toBe('2QD1');
    expect(markingWarnings(p)).toEqual([]);
  });

  it('Cyrillic in a custom code or a pinned designation is a warning, not a block', () => {
    const p = house();
    p.markingProfile = 'custom';
    p.settings.customCodes = { mcb: 'АВ' }; // Cyrillic letters
    const d = p.devices.find((x) => x.id === 'd-3-main')!;
    d.designation = 'Ввод1';
    d.designationPinned = true;
    const w = markingWarnings(p);
    expect(w.some((x) => x.kind === 'code' && x.ref === 'mcb')).toBe(true);
    expect(w.some((x) => x.kind === 'designation' && x.ref === 'd-3-main')).toBe(true);
    expect(desOf(p, 'd-2-main')).toBe('2АВ1');
  });
});
