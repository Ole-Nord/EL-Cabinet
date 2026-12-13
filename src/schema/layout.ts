import type { BranchDir, Device, Group, Project, Uuid } from '../model/types';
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
  /** The same wires grouped by meaning, for hover and context menu: a feed line or a group cable. */
  links: Link[];
  width: number;
  height: number;
  inputX: number;
  inputY: number;
}

export type Seg = [number, number, number, number];
export type Link = { kind: 'feed'; from: Uuid; to: Uuid; segs: Seg[] } | { kind: 'cable'; from: Uuid; groupNo: number; segs: Seg[] };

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

  const autoNodes: NodePos[] = treeNodes.map((d) => ({ device: d, x: x.get(d.id)!, y: yOf(d), side: false, ...(d.parentId ? { parentId: d.parentId } : {}) }));
  const autoPos = new Map(autoNodes.map((n) => [n.device.id, n]));

  // Side items (SPD…): one row below the parent, to the left.
  const sideCount = new Map<Uuid | 'root', number>();
  for (const d of sideItems) {
    const parent = d.parentId ? autoPos.get(d.parentId) : undefined;
    const key = parent?.device.id ?? 'root';
    const k = sideCount.get(key) ?? 0;
    sideCount.set(key, k + 1);
    const px = parent ? parent.x : LEFT + 60;
    const py = parent ? parent.y : TOP - ROW_H;
    autoNodes.push({ device: d, x: Math.max(30, px - 64 - k * 56), y: py + ROW_H, side: true, ...(d.parentId ? { parentId: d.parentId } : {}) });
  }

  // Positions set by dragging win over the auto layout (B5, manual layout on PC).
  const nodes = autoNodes.map((n) => (n.device.diagram ? { ...n, x: n.device.diagram.x, y: n.device.diagram.y } : n));
  const pos = new Map(nodes.map((n) => [n.device.id, n]));
  const wires: Layout['wires'] = [];
  const links: Link[] = [];

  for (const n of nodes) {
    const parent = n.parentId ? pos.get(n.parentId) : undefined;
    if (!parent) continue;
    const segs = parent.device.branchDir === 'down' ? trunk(parent.x, parent.y + 26, n.x, n.y - 26) : route(parent.x, parent.y + 26, n.x, n.y - 26);
    wires.push(...segs);
    links.push({ kind: 'feed', from: parent.device.id, to: n.device.id, segs });
  }

  const groupRowY = TOP + maxRow * ROW_H + 40;
  const groups: Layout['groups'] = [];
  for (const g of panelGroups(project, panelNo)) {
    const n = g.protectionIds.map((id) => pos.get(id)).find(Boolean);
    if (!n) continue;
    const auto = autoPos.get(n.device.id);
    // Label follows its device unless dragged: keep the auto offset under the device.
    const gx = g.diagram?.x ?? n.x;
    const gy = g.diagram?.y ?? n.y + (groupRowY - (auto?.y ?? n.y));
    groups.push({ group: g, x: gx, y: gy });
    const segs = route(n.x, n.y + 26, gx, gy + 6);
    wires.push(...segs);
    links.push({ kind: 'cable', from: n.device.id, groupNo: g.groupNo, segs });
  }

  const roots = nodes.filter((n) => !n.parentId && !n.side);
  const inputX = roots[0]?.x ?? LEFT + 60;
  const inputY = roots[0]?.y ?? TOP;
  const width = Math.max(560, ...nodes.map((n) => n.x + COL_W / 2 + 40), ...groups.map((g) => g.x + COL_W / 2 + 20));
  const height = Math.max(groupRowY + 150, ...nodes.map((n) => n.y + 80), ...groups.map((g) => g.y + 140));
  return { nodes, groups, wires, links, width, height, inputX, inputY };
}

/** Grid step for dragging, SVG units. */
export const GRID = 12;

export function snap(v: number): number {
  return Math.max(GRID, Math.round(v / GRID) * GRID);
}

/**
 * Orthogonal wire from an outgoing port (x1, y1) to an incoming port (x2, y2).
 * All children of one device share the bus 22 units under its port, so branches
 * read as a row; a target level with or above the source is reached around the side.
 */
export function route(x1: number, y1: number, x2: number, y2: number): [number, number, number, number][] {
  // Shared bus 22 units under the port; closer targets (a label right under its device) meet halfway.
  const busY = y2 > y1 ? y1 + Math.min(22, (y2 - y1) / 2) : y1 + 22;
  if (y2 >= busY) {
    if (x1 === x2) return [[x1, y1, x2, y2]];
    return [
      [x1, y1, x1, busY],
      [x1, busY, x2, busY],
      [x2, busY, x2, y2],
    ];
  }
  const mx = Math.abs(x2 - x1) > 48 ? (x1 + x2) / 2 : x1 + 60;
  const topY = y2 - 14;
  return [
    [x1, y1, x1, busY],
    [x1, busY, mx, busY],
    [mx, busY, mx, topY],
    [mx, topY, x2, topY],
    [x2, topY, x2, y2],
  ];
}

/** Device ids of a device and everything below it in the chain. */
export function subtreeIds(project: Project, id: Uuid): Uuid[] {
  const out = [id];
  for (let i = 0; i < out.length; i++) for (const d of project.devices) if (d.parentId === out[i]) out.push(d.id);
  return out;
}

/** Forget all dragged positions of a panel: back to the auto layout. */
export function resetDiagram(project: Project, panelNo: number): void {
  for (const d of project.devices) if (d.panelNo === panelNo) { delete d.diagram; delete d.branchDir; }
  for (const g of project.groups) if (g.panelNo === panelNo) delete g.diagram;
}

/** Column branch: a trunk down from the parent, then across and down into the child. */
export function trunk(x1: number, y1: number, x2: number, y2: number): [number, number, number, number][] {
  const tapY = y2 - 14;
  if (x1 === x2 || tapY <= y1) return route(x1, y1, x2, y2);
  return [
    [x1, y1, x1, tapY],
    [x1, tapY, x2, tapY],
    [x2, tapY, x2, y2],
  ];
}

export const COLUMN_DX = 72;
export const COLUMN_STEP = ROW_H + 132;

/**
 * Arrange the direct children of a device as a row to the right or a column down
 * (B5). Each child's own subtree and dragged labels move with it, so the
 * arrangement inside them is kept. Writes diagram positions.
 */
export function arrangeBranch(project: Project, deviceId: Uuid, dir: BranchDir): void {
  const dev = project.devices.find((d) => d.id === deviceId);
  if (!dev) return;
  const layout = layoutPanel(project, dev.panelNo);
  const at = new Map(layout.nodes.map((n) => [n.device.id, n]));
  const parent = at.get(deviceId);
  if (!parent) return;
  const kids = layout.nodes.filter((n) => n.parentId === deviceId).sort((a, b) => (dir === 'down' ? a.y - b.y || a.x - b.x : a.x - b.x || a.y - b.y));
  if (!kids.length) return;
  dev.branchDir = dir;
  if (!dev.diagram) dev.diagram = { x: parent.x, y: parent.y };
  let cursorX = parent.x;
  kids.forEach((k, i) => {
    const target =
      dir === 'down'
        ? { x: snap(parent.x + COLUMN_DX), y: snap(parent.y + ROW_H + i * COLUMN_STEP) }
        : { x: snap(cursorX), y: snap(parent.y + ROW_H + (layout.nodes.some((n) => n.parentId === deviceId && n.side) ? ROW_H : 0)) };
    // Width of the child's subtree in the current layout keeps rows from overlapping.
    const ids = subtreeIds(project, k.device.id);
    const xs = ids.map((id) => at.get(id)?.x).filter((v): v is number => v !== undefined);
    cursorX += Math.max(COL_W, (Math.max(...xs) - Math.min(...xs)) + COL_W);
    moveSubtree(project, layout, ids, target.x - k.x, target.y - k.y);
  });
}

/** Move devices (and dragged labels of their groups) by dx, dy from their current layout positions. */
export function moveSubtree(project: Project, layout: Layout, ids: Uuid[], dx: number, dy: number): void {
  const at = new Map(layout.nodes.map((n) => [n.device.id, n]));
  for (const id of ids) {
    const d = project.devices.find((x) => x.id === id);
    const n = at.get(id);
    if (d && n) d.diagram = { x: snap(n.x + dx), y: snap(n.y + dy) };
  }
  for (const g of layout.groups) {
    if (!g.group.diagram || !g.group.protectionIds.some((id) => ids.includes(id))) continue;
    const grp = project.groups.find((x) => x.panelNo === g.group.panelNo && x.groupNo === g.group.groupNo);
    if (grp) grp.diagram = { x: snap(g.x + dx), y: snap(g.y + dy) };
  }
}
