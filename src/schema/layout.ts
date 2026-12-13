import type { Device, Group, Project, Uuid } from '../model/types';
import { chainOrder, children, groupsBelow, panelGroups } from './topology';

// Single-line diagram layout (B5): a tidy tree. Group devices sit in one row
// at the bottom, one column each, in group order; a parent is centred over its
// children; devices with no groups below (SPD, relay) hang beside their parent.

export const COL_W = 116;
export const ROW_H = 96;
export const TOP = 150;
export const LEFT = 40;

export interface NodePos {
  device: Device;
  x: number;
  y: number;
  /** Side item (SPD etc.) drawn next to its parent instead of in the tree. */
  side: boolean;
  parentId?: Uuid;
}

export interface Layout {
  nodes: NodePos[];
  groups: { group: Group; x: number; y: number }[];
  /** Orthogonal connection segments [x1, y1, x2, y2]. */
  wires: [number, number, number, number][];
  width: number;
  height: number;
  inputX: number;
}

export function layoutPanel(project: Project, panelNo: number): Layout {
  const order = chainOrder(project, panelNo);
  const groupDeviceIds = new Set(panelGroups(project, panelNo).flatMap((g) => g.protectionIds));
  const hasGroups = (d: Device) => groupsBelow(project, d).length > 0 || groupDeviceIds.has(d.id);

  const treeNodes = order.filter(hasGroups);
  const sideItems = order.filter((d) => !hasGroups(d));
  const hasSide = (id: Uuid) => sideItems.some((s) => s.parentId === id);

  // Row of a tree node: parent row + 1, plus one more row under a parent that has side items (SPD).
  const row = new Map<Uuid, number>();
  const rowOf = (d: Device): number => {
    if (row.has(d.id)) return row.get(d.id)!;
    const parent = d.parentId ? project.devices.find((x) => x.id === d.parentId) : undefined;
    const v = parent ? rowOf(parent) + 1 + (hasSide(parent.id) ? 1 : 0) : 0;
    row.set(d.id, v);
    return v;
  };
  const leaves = treeNodes.filter((d) => groupDeviceIds.has(d.id));
  const maxRow = Math.max(0, ...treeNodes.map(rowOf));

  const x = new Map<Uuid, number>();
  leaves.forEach((d, i) => x.set(d.id, LEFT + COL_W / 2 + i * COL_W + 60));
  const internals = treeNodes.filter((d) => !groupDeviceIds.has(d.id)).sort((a, b) => rowOf(b) - rowOf(a));
  let spare = leaves.length;
  for (const d of internals) {
    const xs = children(project, d.id, panelNo).filter(hasGroups).map((c) => x.get(c.id)).filter((v): v is number => v !== undefined);
    if (xs.length) x.set(d.id, (Math.min(...xs) + Math.max(...xs)) / 2);
    else x.set(d.id, LEFT + COL_W / 2 + spare++ * COL_W + 60);
  }
  const yOf = (d: Device) => TOP + (groupDeviceIds.has(d.id) ? maxRow : rowOf(d)) * ROW_H;

  const nodes: NodePos[] = treeNodes.map((d) => ({ device: d, x: x.get(d.id)!, y: yOf(d), side: false, ...(d.parentId ? { parentId: d.parentId } : {}) }));
  const pos = new Map(nodes.map((n) => [n.device.id, n]));
  const wires: Layout['wires'] = [];

  // Side items (SPD…): one row below the parent, to the left, tapped from the parent's outgoing line.
  const sideCount = new Map<Uuid | 'root', number>();
  for (const d of sideItems) {
    const parent = d.parentId ? pos.get(d.parentId) : undefined;
    const key = parent?.device.id ?? 'root';
    const k = sideCount.get(key) ?? 0;
    sideCount.set(key, k + 1);
    const px = parent ? parent.x : LEFT + 60;
    const py = parent ? parent.y : TOP - ROW_H;
    const nx = Math.max(30, px - 64 - k * 56);
    const ny = py + ROW_H;
    nodes.push({ device: d, x: nx, y: ny, side: true, ...(d.parentId ? { parentId: d.parentId } : {}) });
    const tapY = ny - 40;
    wires.push([px, tapY, nx, tapY]);
    wires.push([nx, tapY, nx, ny - 26]);
  }

  // Tree wires: down from the parent to its bus, along the bus, down to each child.
  for (const n of nodes) {
    if (n.side || !n.parentId) continue;
    const parent = pos.get(n.parentId);
    if (!parent) continue;
    const busY = parent.y + (hasSide(parent.device.id) ? ROW_H : 0) + 48;
    wires.push([parent.x, parent.y + 26, parent.x, busY]);
    wires.push([parent.x, busY, n.x, busY]);
    wires.push([n.x, busY, n.x, n.y - 26]);
  }

  const groupRowY = TOP + maxRow * ROW_H + 40;
  const groups = panelGroups(project, panelNo)
    .map((g) => {
      const n = g.protectionIds.map((id) => pos.get(id)).find(Boolean);
      return n ? { group: g, x: n.x, y: groupRowY } : undefined;
    })
    .filter((v): v is { group: Group; x: number; y: number } => !!v);
  for (const g of groups) wires.push([g.x, g.y - 14, g.x, g.y + 6]);

  const roots = nodes.filter((n) => !n.parentId && !n.side);
  const inputX = roots[0]?.x ?? LEFT + 60;
  const width = Math.max(560, ...nodes.map((n) => n.x + COL_W / 2 + 20));
  const height = groupRowY + 150;
  return { nodes, groups, wires, width, height, inputX };
}
