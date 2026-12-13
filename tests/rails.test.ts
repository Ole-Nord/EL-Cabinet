import { describe, expect, it } from 'vitest';
import { BASE_CATALOG } from '../src/catalog/baseCatalog';
import type { Project } from '../src/model/types';
import { evaluate } from '../src/rules/evaluate';
import { placeDevice } from '../src/schema/edit';
import { autoPositions, combs, moveOnRail, nudgeOnRail, placements, railCount, railFill, resetRails, terminalBars } from '../src/schema/rails';
import apartmentJson from './fixtures/apartment.json';

const apartment = () => structuredClone(apartmentJson) as unknown as Project;
const pos = (p: Project) => new Map(placements(p, 1, BASE_CATALOG).map((x) => [x.device.id, `${x.rail}:${x.slot}`]));

describe('rail layout (B8)', () => {
  it('auto layout: input, SPD, each RCD with its groups together, rows top to bottom', () => {
    const p = apartment(); // Resi9 2×13
    const a = autoPositions(p, 1, BASE_CATALOG);
    const at = (id: string) => `${a.get(id)!.rail}:${a.get(id)!.slot}`;
    expect(at('d-main')).toBe('1:0');
    expect(at('d-spd')).toBe('1:2');
    expect(at('d-rcd1')).toBe('1:6');
    expect(['d-g3', 'd-g4', 'd-g5', 'd-g6'].map(at)).toEqual(['1:8', '1:9', '1:10', '1:11']);
    // RCD2 block (5 modules) does not fit the 1 module left: starts rail 2
    expect(at('d-rcd2')).toBe('2:0');
    expect(['d-g7', 'd-g8', 'd-g10'].map(at)).toEqual(['2:2', '2:3', '2:4']);
    expect(railCount(p, 1, BASE_CATALOG)).toBe(2);
    expect(placements(p, 1, BASE_CATALOG).some((x) => x.overflow)).toBe(false);
  });

  it('fill counts rail devices against the enclosure', () => {
    const p = apartment();
    expect(railFill(p, 1, BASE_CATALOG)).toMatchObject({ used: 19, capacity: 26, free: 7 });
    expect(evaluate(p, BASE_CATALOG).some((v) => v.ruleId === 'R10')).toBe(false);
  });

  it('custom enclosure is used for the layout and R10', () => {
    const p = apartment();
    delete p.panels[0]!.enclosureRef;
    p.panels[0]!.enclosureCustom = { rows: 1, modulesPerRow: 22 };
    expect(railFill(p, 1, BASE_CATALOG)).toMatchObject({ used: 19, capacity: 22 });
    expect(evaluate(p, BASE_CATALOG).filter((v) => v.ruleId === 'R10')).toHaveLength(1);
    p.panels[0]!.enclosureCustom = { rows: 3, modulesPerRow: 12 };
    expect(evaluate(p, BASE_CATALOG).some((v) => v.ruleId === 'R10')).toBe(false);
  });

  it('without an enclosure rows of 12 modules grow as needed, no R10', () => {
    const p = apartment();
    delete p.panels[0]!.enclosureRef;
    expect(railFill(p, 1, BASE_CATALOG).capacity).toBe(0);
    expect(railCount(p, 1, BASE_CATALOG)).toBeGreaterThanOrEqual(2);
    expect(placements(p, 1, BASE_CATALOG).some((x) => x.overflow)).toBe(false);
  });

  it('drag: the device lands on the slot, devices it hits are pushed right', () => {
    const p = apartment();
    moveOnRail(p, 1, BASE_CATALOG, 'd-g9', 1, 0);
    const m = pos(p);
    expect(m.get('d-g9')).toBe('1:0');
    expect(m.get('d-main')).toBe('1:2');
    expect(m.get('d-spd')).toBe('1:4');
    // positions are stored in the project (saved with it)
    expect(p.devices.find((d) => d.id === 'd-g9')).toMatchObject({ rail: 1, slot: 0 });
    // 21 modules on a 13-module rail: the last ones are outside the enclosure
    const over = placements(p, 1, BASE_CATALOG).filter((x) => x.overflow).map((x) => x.device.id);
    expect(over).toContain('d-g6');
  });

  it('drag into a gap does not move others', () => {
    const p = apartment();
    moveOnRail(p, 1, BASE_CATALOG, 'd-g9', 2, 8);
    const m = pos(p);
    expect(m.get('d-g9')).toBe('2:8');
    expect(m.get('d-rcd2')).toBe('2:0');
    expect(placements(p, 1, BASE_CATALOG).some((x) => x.overflow)).toBe(false);
  });

  it('arrows (phone): swap with the neighbour, move between rails', () => {
    const p = apartment();
    nudgeOnRail(p, 1, BASE_CATALOG, 'd-main', 'right');
    let m = pos(p);
    expect(m.get('d-spd')).toBe('1:0');
    expect(m.get('d-main')).toBe('1:2');
    nudgeOnRail(p, 1, BASE_CATALOG, 'd-g10', 'right'); // swaps with the 2-module RCBO
    m = pos(p);
    expect([m.get('d-g9'), m.get('d-g10')]).toEqual(['2:4', '2:6']);
    nudgeOnRail(p, 1, BASE_CATALOG, 'd-g10', 'right'); // gap after it: shifts by one module
    expect(pos(p).get('d-g10')).toBe('2:7');
    nudgeOnRail(p, 1, BASE_CATALOG, 'd-g10', 'up'); // lands on RCD1: it moves right
    m = pos(p);
    expect(m.get('d-g10')).toBe('1:7');
    expect([m.get('d-rcd1'), m.get('d-g3')]).toEqual(['1:8', '1:10']);
    nudgeOnRail(p, 1, BASE_CATALOG, 'd-g10', 'up'); // no rail above: nothing happens
    expect(pos(p).get('d-g10')).toBe('1:7');
  });

  it('a device added after manual moves goes to the first free gap; reset restores auto', () => {
    const p = apartment();
    moveOnRail(p, 1, BASE_CATALOG, 'd-g9', 2, 8);
    const { device } = placeDevice(p, 1, 'group', 'd-rcd2', BASE_CATALOG);
    const x = placements(p, 1, BASE_CATALOG).find((q) => q.device.id === device.id)!;
    expect(`${x.rail}:${x.slot}`).toBe('1:12');
    resetRails(p, 1);
    expect(p.devices.every((d) => d.rail === undefined && d.slot === undefined)).toBe(true);
    expect(pos(p).get('d-rcd2')).toBe('2:0');
  });

  it('comb busbars follow the groups of one RCD standing side by side', () => {
    const p = apartment();
    const c = combs(p, 1, BASE_CATALOG);
    expect(c.map((x) => [x.feederId, x.rail, x.slot, x.modules, x.poles])).toEqual([
      ['d-rcd1', 1, 6, 6, '1P'],
      ['d-rcd2', 2, 0, 5, '1P'],
    ]);
    // a foreign device between them splits the comb
    moveOnRail(p, 1, BASE_CATALOG, 'd-g9', 1, 9);
    const c1 = combs(p, 1, BASE_CATALOG).filter((x) => x.feederId === 'd-rcd1');
    expect(c1.map((x) => [x.slot, x.modules])).toEqual([[6, 3], [11, 3]]);
  });

  it('N / PE terminals: one N bar per RCD, one for the rest, one PE bar', () => {
    const p = apartment();
    expect(terminalBars(p, 1)).toEqual([
      { kind: 'N', clamps: 4 }, // input + groups 1, 2, 9 (RCBO)
      { kind: 'N', feederId: 'd-rcd1', clamps: 5 },
      { kind: 'N', feederId: 'd-rcd2', clamps: 4 },
      { kind: 'PE', clamps: 11 },
    ]);
  });
});
