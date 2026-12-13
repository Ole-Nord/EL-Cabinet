import { describe, expect, it } from 'vitest';
import type { Project } from '../src/model/types';
import { arrangeBranch, COLUMN_DX, layoutPanel, moveSubtree, resetDiagram, route, snap, subtreeIds } from '../src/schema/layout';
import apartmentJson from './fixtures/apartment.json';

const apartment = () => structuredClone(apartmentJson) as unknown as Project;
const node = (p: Project, id: string) => layoutPanel(p, 1).nodes.find((n) => n.device.id === id)!;
const label = (p: Project, no: number) => layoutPanel(p, 1).groups.find((g) => g.group.groupNo === no)!;
const isOrthogonal = (w: number[]) => w[0] === w[2] || w[1] === w[3];

describe('manual diagram layout', () => {
  it('a dragged position wins over the auto layout, the label follows its device', () => {
    const p = apartment();
    const before = label(p, 3);
    const n = node(p, 'd-g3');
    p.devices.find((d) => d.id === 'd-g3')!.diagram = { x: n.x + 240, y: n.y + 120 };
    expect(node(p, 'd-g3')).toMatchObject({ x: n.x + 240, y: n.y + 120 });
    expect(label(p, 3)).toMatchObject({ x: before.x + 240, y: before.y + 120 });
  });

  it('a dragged label keeps its own position', () => {
    const p = apartment();
    p.groups.find((g) => g.groupNo === 5)!.diagram = { x: 900, y: 600 };
    expect(label(p, 5)).toMatchObject({ x: 900, y: 600 });
  });

  it('dragging never changes the chain', () => {
    const p = apartment();
    const parents = p.devices.map((d) => d.parentId);
    moveSubtree(p, layoutPanel(p, 1), subtreeIds(p, 'd-rcd1'), 300, 200);
    expect(p.devices.map((d) => d.parentId)).toEqual(parents);
  });

  it('shift-drag moves the whole branch by the same offset', () => {
    const p = apartment();
    const ids = subtreeIds(p, 'd-rcd1');
    expect(ids).toEqual(expect.arrayContaining(['d-rcd1', 'd-g3', 'd-g4', 'd-g5', 'd-g6']));
    const before = ids.map((id) => node(p, id));
    moveSubtree(p, layoutPanel(p, 1), ids, 120, 48);
    ids.forEach((id, i) => expect(node(p, id)).toMatchObject({ x: snap(before[i]!.x + 120), y: snap(before[i]!.y + 48) }));
  });

  it('all wires stay orthogonal after moves', () => {
    const p = apartment();
    moveSubtree(p, layoutPanel(p, 1), ['d-g7'], -300, -200);
    for (const w of layoutPanel(p, 1).wires) expect(isOrthogonal(w)).toBe(true);
  });

  it('auto layout resets dragged positions', () => {
    const p = apartment();
    const auto = node(p, 'd-g3');
    moveSubtree(p, layoutPanel(p, 1), ['d-g3'], 240, 0);
    arrangeBranch(p, 'd-rcd2', 'down');
    resetDiagram(p, 1);
    expect(node(p, 'd-g3')).toMatchObject({ x: auto.x, y: auto.y });
    expect(p.devices.some((d) => d.diagram || d.branchDir)).toBe(false);
  });
});

describe('branch as a column or a row', () => {
  it('column: children one under another, right of a trunk', () => {
    const p = apartment();
    arrangeBranch(p, 'd-rcd1', 'down');
    const parent = node(p, 'd-rcd1');
    const kids = ['d-g3', 'd-g4', 'd-g5', 'd-g6'].map((id) => node(p, id));
    expect(new Set(kids.map((k) => k.x))).toEqual(new Set([snap(parent.x + COLUMN_DX)]));
    for (let i = 1; i < kids.length; i++) expect(kids[i]!.y).toBeGreaterThan(kids[i - 1]!.y + 200);
    // trunk wire runs down from the parent
    const wires = layoutPanel(p, 1).wires;
    expect(wires.some((w) => w[0] === parent.x && w[2] === parent.x && w[3] > kids[2]!.y - 30)).toBe(true);
  });

  it('row: children side by side at one height', () => {
    const p = apartment();
    arrangeBranch(p, 'd-rcd1', 'down');
    arrangeBranch(p, 'd-rcd1', 'right');
    const kids = ['d-g3', 'd-g4', 'd-g5', 'd-g6'].map((id) => node(p, id));
    expect(new Set(kids.map((k) => k.y)).size).toBe(1);
    for (let i = 1; i < kids.length; i++) expect(kids[i]!.x).toBeGreaterThan(kids[i - 1]!.x);
    expect(p.devices.find((d) => d.id === 'd-rcd1')!.branchDir).toBe('right');
  });
});

describe('route', () => {
  it('goes down, along the bus, down', () => {
    expect(route(100, 0, 200, 100)).toEqual([[100, 0, 100, 22], [100, 22, 200, 22], [200, 22, 200, 100]]);
  });
  it('reaches a target above around the side', () => {
    const r = route(100, 100, 400, 50);
    expect(r).toHaveLength(5);
    expect(r.at(-1)).toEqual([400, 36, 400, 50]);
  });
});
