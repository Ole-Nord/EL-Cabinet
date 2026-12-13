import { describe, expect, it } from 'vitest';
import { BASE_CATALOG } from '../src/catalog/baseCatalog';
import type { Project } from '../src/model/types';
import { evaluate, type RuleId } from '../src/rules/evaluate';
import { projectDesignations } from '../src/schema/marking';
import { addPoint, addRoom, groupPoints, loadFromPoints, pointDesignations, removeRoom, syncGroupLoads } from '../src/schema/points';
import { syncFeeders } from '../src/schema/panels';
import apartmentJson from './fixtures/apartment.json';
import houseJson from './fixtures/house.json';

const apartment = () => structuredClone(apartmentJson) as unknown as Project;
const house = () => structuredClone(houseJson) as unknown as Project;
const rule = (p: Project, r: RuleId) => evaluate(p, BASE_CATALOG).filter((v) => v.ruleId === r);

describe('load points (B9, stage 6)', () => {
  it('designations: code + panel.group.n, numbered per code inside a group', () => {
    const p = apartment();
    const room = addRoom(p, 'Kitchen');
    const g = p.groups[1]!;
    const ref = { panelNo: g.panelNo, groupNo: g.groupNo };
    const a = addPoint(p, room.id, 'socket', 1, 1, ref);
    const b = addPoint(p, room.id, 'socket2', 2, 1, ref);
    const c = addPoint(p, room.id, 'light', 3, 2, ref);
    const d = pointDesignations(p);
    expect(d.get(a.id)).toBe(`XS${g.panelNo}.${g.groupNo}.1`);
    expect(d.get(b.id)).toBe(`XS${g.panelNo}.${g.groupNo}.2`);
    expect(d.get(c.id)).toBe(`EL${g.panelNo}.${g.groupNo}.1`);
  });

  it('IEC profile gives IEC point codes; a point without a group gets 0.0', () => {
    const p = apartment();
    p.markingProfile = 'iec';
    const room = addRoom(p, 'Hall');
    const a = addPoint(p, room.id, 'light', 1, 1);
    expect(pointDesignations(p).get(a.id)).toBe('EA0.0.1');
  });

  it('point designations take part in the uniqueness check (R11)', () => {
    const p = apartment();
    const room = addRoom(p, 'Hall');
    const a = addPoint(p, room.id, 'socket', 1, 1);
    expect(projectDesignations(p).get(a.id)).toBe('XS0.0.1');
  });

  it('group load = sum of its points; switch carries no load; hand value kept without points', () => {
    const p = apartment();
    const room = addRoom(p, 'Room');
    const g = p.groups[1]!;
    const other = p.groups[2]!;
    const before = other.loadKW;
    const ref = { panelNo: g.panelNo, groupNo: g.groupNo };
    addPoint(p, room.id, 'socket', 1, 1, ref).powerKW = 0.5;
    addPoint(p, room.id, 'socket2', 2, 1, ref).powerKW = 1.2;
    addPoint(p, room.id, 'switch', 3, 1, ref);
    addPoint(p, room.id, 'socket', 4, 1, ref); // empty value counts as 0 (R13)
    syncGroupLoads(p);
    expect(g.loadKW).toBe(1.7);
    expect(groupPoints(p, g)).toHaveLength(3);
    expect(loadFromPoints(p, g)).toBe(true);
    expect(other.loadKW).toBe(before);
    expect(loadFromPoints(p, other)).toBe(false);
  });

  it('feeder groups are not overwritten by points', () => {
    const p = house();
    syncFeeders(p);
    const f = p.groups.find((g) => g.feedsPanelNo !== undefined)!;
    const kw = f.loadKW;
    const room = addRoom(p, 'X');
    addPoint(p, room.id, 'socket', 1, 1, { panelNo: f.panelNo, groupNo: f.groupNo }).powerKW = 9;
    syncGroupLoads(p);
    expect(f.loadKW).toBe(kw);
  });

  it('R12 fires for a point without a group, R13 for a point without load', () => {
    const p = apartment();
    const room = addRoom(p, 'Room');
    const g = p.groups[1]!;
    const free = addPoint(p, room.id, 'socket', 1, 1);
    free.powerKW = 0.2;
    const empty = addPoint(p, room.id, 'socket', 2, 1, { panelNo: g.panelNo, groupNo: g.groupNo });
    const sw = addPoint(p, room.id, 'switch', 3, 1, { panelNo: g.panelNo, groupNo: g.groupNo });
    expect(rule(p, 'R12').map((v) => v.pointId)).toEqual([free.id]);
    expect(rule(p, 'R13').map((v) => v.pointId)).toEqual([empty.id]);
    expect(rule(p, 'R13').some((v) => v.pointId === sw.id)).toBe(false);
    expect(rule(p, 'R12')[0]!.level).toBe('warning');
    empty.powerKW = 0.3;
    expect(rule(p, 'R13')).toEqual([]);
  });

  it('removing a room removes its points', () => {
    const p = apartment();
    const room = addRoom(p, 'Room');
    addPoint(p, room.id, 'light', 1, 1);
    removeRoom(p, room.id);
    expect(p.loadPoints).toHaveLength(0);
    expect(p.rooms.find((r) => r.id === room.id)).toBeUndefined();
  });
});
