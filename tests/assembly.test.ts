import { describe, expect, it } from 'vitest';
import { BASE_CATALOG } from '../src/catalog/baseCatalog';
import type { Project } from '../src/model/types';
import { evaluate, type RuleId } from '../src/rules/evaluate';
import { defaultItem, fitsPhases, placeDevice, setParent } from '../src/schema/edit';
import { layoutPanel } from '../src/schema/layout';
import { projectDesignations } from '../src/schema/marking';
import { chainOrder, mainDevice, possibleParents } from '../src/schema/topology';
import apartmentJson from './fixtures/apartment.json';

const apartment = () => structuredClone(apartmentJson) as unknown as Project;
const dev = (p: Project, id: string) => p.devices.find((d) => d.id === id)!;
const ids = (p: Project, rule: RuleId) => evaluate(p, BASE_CATALOG).filter((v) => v.ruleId === rule);

describe('manual assembly (3b)', () => {
  it('a device dropped on empty space is not connected: R14, still designated', () => {
    const p = apartment();
    const { device } = placeDevice(p, 1, 'contactor', undefined, BASE_CATALOG, { x: 900, y: 300 });
    expect(device.detached).toBe(true);
    expect(device.diagram).toEqual({ x: 900, y: 300 });
    expect(ids(p, 'R14').map((v) => v.deviceId)).toEqual([device.id]);
    expect(projectDesignations(p).get(device.id)).toBe('KM1');
    expect(layoutPanel(p, 1).nodes.find((n) => n.device.id === device.id)).toMatchObject({ x: 900, y: 300 });
  });

  it('a device dropped on another device is fed from it', () => {
    const p = apartment();
    const { device, group } = placeDevice(p, 1, 'group', 'd-rcd1', BASE_CATALOG);
    expect(device.parentId).toBe('d-rcd1');
    expect(group?.groupNo).toBe(11);
    expect(ids(p, 'R14')).toEqual([]);
  });

  it('a line output → input reconnects, and the chain follows', () => {
    const p = apartment();
    const { device } = placeDevice(p, 1, 'group', undefined, BASE_CATALOG, { x: 600, y: 700 });
    expect(ids(p, 'R14')).toHaveLength(1);
    expect(setParent(p, device.id, 'd-rcd2')).toBe(true);
    expect(device.detached).toBeUndefined();
    expect(ids(p, 'R14')).toEqual([]);
    const order = chainOrder(p, 1).map((d) => d.id);
    expect(order.indexOf(device.id)).toBeGreaterThan(order.indexOf('d-rcd2'));
  });

  it('no feeding from its own branch', () => {
    const p = apartment();
    expect(setParent(p, 'd-rcd1', 'd-g3')).toBe(false);
    expect(dev(p, 'd-rcd1').parentId).toBe('d-main');
    expect(possibleParents(p, 'd-rcd1').map((d) => d.id)).not.toContain('d-g3');
    expect(possibleParents(p, 'd-rcd1').map((d) => d.id)).toContain('d-rcd2');
  });

  it('disconnect and back to the panel input', () => {
    const p = apartment();
    setParent(p, 'd-rcd2', 'none');
    expect(ids(p, 'R14').map((v) => v.deviceId)).toEqual(['d-rcd2']);
    expect(mainDevice(p, 1)?.id).toBe('d-main');
    setParent(p, 'd-rcd2', 'input');
    expect(dev(p, 'd-rcd2')).not.toHaveProperty('parentId');
    expect(ids(p, 'R14')).toEqual([]);
  });
});

describe('R15 untypical order', () => {
  it('fires for a main switch under an RCD', () => {
    const p = apartment();
    const { device } = placeDevice(p, 1, 'switchDisconnector', 'd-rcd1', BASE_CATALOG);
    expect(ids(p, 'R15').map((v) => v.deviceId)).toEqual([device.id]);
  });
  it('fires for anything fed from a group breaker or an SPD', () => {
    const p = apartment();
    const a = placeDevice(p, 1, 'contactor', 'd-g8', BASE_CATALOG).device;
    const b = placeDevice(p, 1, 'timer', 'd-spd', BASE_CATALOG).device;
    expect(ids(p, 'R15').map((v) => v.deviceId).sort()).toEqual([a.id, b.id].sort());
  });
  it('a main breaker before a meter is fine (common in Latvia)', () => {
    const p = apartment();
    const { device } = placeDevice(p, 1, 'meter', 'd-main', BASE_CATALOG);
    expect(device.parentId).toBe('d-main');
    expect(ids(p, 'R15')).toEqual([]);
  });
});

describe('R16 and the 1-phase filter', () => {
  it('fires for a 3P device in a 1-phase project', () => {
    const p = apartment();
    const item = BASE_CATALOG.find((i) => i.functionClass === 'mcb' && i.params.poles === '3P')!;
    dev(p, 'd-g7').catalogRef = item.id;
    expect(ids(p, 'R16').map((v) => v.deviceId)).toEqual(['d-g7']);
    p.phases = 3;
    expect(ids(p, 'R16')).toEqual([]);
  });
  it('default items never pick 3P/4P for a 1-phase project', () => {
    const p = apartment();
    for (const fc of ['mcb', 'rcd', 'switchDisconnector', 'spd', 'meter', 'contactor'] as const) {
      const item = defaultItem(BASE_CATALOG, fc, p);
      if (item) expect(fitsPhases(item.params.poles, 1), `${fc}: ${item.id}`).toBe(true);
    }
  });
});

describe('purpose label', () => {
  it('any script is allowed and it is not a designation', () => {
    const p = apartment();
    dev(p, 'd-main').label = 'Ввод';
    expect(projectDesignations(p).get('d-main')).toBe('QS1');
    expect(evaluate(p, BASE_CATALOG)).toEqual([]);
  });
});

import { duplicateDevice, insertIntoLine } from '../src/schema/edit';
describe('context menu actions', () => {
  it('duplicate a group device copies the circuit: new number, same purpose, load and cable', () => {
    const p = apartment();
    const r = duplicateDevice(p, 'd-g7')!;
    expect(r.device.parentId).toBe('d-rcd2');
    expect(r.device.catalogRef).toBe(dev(p, 'd-g7').catalogRef);
    const src = p.groups.find((g) => g.groupNo === 7)!;
    expect(r.group).toMatchObject({ groupNo: 11, purpose: src.purpose, loadKW: src.loadKW, protectionIds: [r.device.id] });
    const c = p.cables.find((x) => x.id === r.group!.cableId)!;
    expect(c).toMatchObject({ groupNo: 11, sectionMm2: 6 });
    expect(c.id).not.toBe(src.cableId);
    expect(ids(p, 'R11')).toEqual([]); // the copy gets its own designations (QF, W11)
  });
  it('duplicate a plain device keeps its feed, not its branch', () => {
    const p = apartment();
    const before = p.devices.length;
    const r = duplicateDevice(p, 'd-rcd1')!;
    expect(p.devices.length).toBe(before + 1);
    expect(r.device.parentId).toBe('d-main');
    expect(r.group).toBeUndefined();
  });
  it('insert into a line puts the device between feeder and fed', () => {
    const p = apartment();
    const km = insertIntoLine(p, 'd-g8', 'contactor', BASE_CATALOG)!;
    expect(km.parentId).toBe('d-rcd2');
    expect(dev(p, 'd-g8').parentId).toBe(km.id);
    expect(ids(p, 'R15')).toEqual([]);
  });
});

import { allowedNextIn } from '../src/schema/edit';
describe('what comes next', () => {
  it('nothing after a group breaker, a main breaker without group keeps its options', () => {
    const p = apartment();
    expect(allowedNextIn(p, dev(p, 'd-g8'))).toEqual([]);
    const { device } = placeDevice(p, 1, 'mcb', undefined, BASE_CATALOG);
    expect(allowedNextIn(p, device)).toContain('rcd');
  });
});
