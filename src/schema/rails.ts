// Enclosure layout on DIN rails (B8). Everything is per panel (panelNo), so
// several panels (stage 4) need no changes here.
import { findItem } from '../catalog/catalog';
import type { CatalogItem } from '../catalog/types';
import type { Device, Poles, Project, Uuid } from '../model/types';
import { chainOrder, descendants, panelGroups, params } from './topology';

/** 1 module = 17.5 mm (B8). */
export const MODULE_MM = 17.5;
/** Rail length used when the panel has no enclosure yet: rows grow as needed. */
export const DEFAULT_ROW_MODULES = 12;

export interface RailBox {
  rows: number;
  modulesPerRow: number;
  /** false: no enclosure chosen, rows are counted from the devices. */
  known: boolean;
}

export interface Placed {
  device: Device;
  rail: number;
  slot: number;
  modules: number;
  /** Outside the enclosure: past the rail end or below the last rail. */
  overflow: boolean;
}

/** Comb busbar under one RCD (or other feeding device) on one rail. */
export interface Comb {
  feederId: Uuid;
  rail: number;
  slot: number;
  modules: number;
  poles: Poles;
  deviceIds: Uuid[];
}

export interface TerminalBar {
  kind: 'N' | 'PE';
  /** RCD whose groups use this N bar; empty: groups without an RCD and the input. */
  feederId?: Uuid;
  clamps: number;
}

/** Devices that do not sit on the rail as modules. */
const OFF_RAIL = new Set(['busbar', 'terminal', 'enclosure', 'cable', 'socket', 'luminaire', 'lightSwitch', 'motor', 'heater']);

export function widthOf(device: Device, catalog: CatalogItem[]): number {
  if (OFF_RAIL.has(device.functionClass)) return 0;
  const m = params(device, catalog).modules;
  return m === undefined ? 1 : Math.max(0, m);
}

export function railDevices(project: Project, panelNo: number, catalog: CatalogItem[]): Device[] {
  return chainOrder(project, panelNo).filter((d) => widthOf(d, catalog) > 0);
}

export function railBox(project: Project, panelNo: number, catalog: CatalogItem[]): RailBox {
  const panel = project.panels.find((p) => p.panelNo === panelNo);
  const enc = findItem(catalog, panel?.enclosureRef)?.enclosure ?? panel?.enclosureCustom;
  if (enc && enc.rows > 0 && enc.modulesPerRow > 0) return { rows: enc.rows, modulesPerRow: enc.modulesPerRow, known: true };
  return { rows: 0, modulesPerRow: DEFAULT_ROW_MODULES, known: false };
}

/** Occupied / free modules (indicator and R10). Capacity is 0 without an enclosure. */
export function railFill(project: Project, panelNo: number, catalog: CatalogItem[]) {
  const box = railBox(project, panelNo, catalog);
  const used = railDevices(project, panelNo, catalog).reduce((s, d) => s + widthOf(d, catalog), 0);
  const capacity = box.known ? box.rows * box.modulesPerRow : 0;
  return { used, capacity, free: Math.max(0, capacity - used), fill: capacity ? used / capacity : 0 };
}

/**
 * Blocks kept together by the auto layout (B8 "ввод → УЗИП → каждое УЗО со
 * своими группами подряд"): an RCD with everything below it, other devices alone.
 */
function blocks(project: Project, panelNo: number, catalog: CatalogItem[]): Device[][] {
  const order = railDevices(project, panelNo, catalog);
  const taken = new Set<Uuid>();
  const out: Device[][] = [];
  for (const d of order) {
    if (taken.has(d.id)) continue;
    let block = [d];
    if (d.functionClass === 'rcd') {
      const below = new Set(descendants(project, d).map((x) => x.id));
      block = order.filter((x) => x.id === d.id || (below.has(x.id) && !taken.has(x.id)));
    }
    for (const x of block) taken.add(x.id);
    out.push(block);
  }
  return out;
}

/** Auto layout positions (not written to the project). Rows fill top to bottom. */
export function autoPositions(project: Project, panelNo: number, catalog: CatalogItem[]): Map<Uuid, { rail: number; slot: number }> {
  const per = railBox(project, panelNo, catalog).modulesPerRow;
  const out = new Map<Uuid, { rail: number; slot: number }>();
  let rail = 1;
  let slot = 0;
  for (const block of blocks(project, panelNo, catalog)) {
    const w = block.reduce((s, d) => s + widthOf(d, catalog), 0);
    // a block that fits a row but not the rest of this one starts a new row
    if (slot > 0 && slot + w > per && w <= per) { rail++; slot = 0; }
    for (const d of block) {
      const dw = widthOf(d, catalog);
      if (slot > 0 && slot + dw > per) { rail++; slot = 0; }
      out.set(d.id, { rail, slot });
      slot += dw;
    }
  }
  return out;
}

const overlaps = (a: { slot: number; modules: number }, b: { slot: number; modules: number }) =>
  a.slot < b.slot + b.modules && b.slot < a.slot + a.modules;

/**
 * Where every rail device is: stored rail/slot (dragged), otherwise the auto
 * layout while nothing is placed by hand, otherwise the first free gap.
 */
export function placements(project: Project, panelNo: number, catalog: CatalogItem[]): Placed[] {
  const box = railBox(project, panelNo, catalog);
  const devs = railDevices(project, panelNo, catalog);
  const manual = devs.some((d) => d.rail !== undefined && d.slot !== undefined);
  const auto = manual ? undefined : autoPositions(project, panelNo, catalog);
  const out: Placed[] = [];
  const pending: Device[] = [];
  for (const d of devs) {
    const modules = widthOf(d, catalog);
    const pos = auto ? auto.get(d.id) : d.rail !== undefined && d.slot !== undefined ? { rail: d.rail, slot: d.slot } : undefined;
    if (pos) out.push({ device: d, rail: pos.rail, slot: pos.slot, modules, overflow: false });
    else pending.push(d);
  }
  // devices added after manual placement go to the first free gap that fits
  for (const d of pending) {
    const modules = widthOf(d, catalog);
    let placed: Placed | undefined;
    for (let rail = 1; !placed; rail++) {
      const onRail = out.filter((p) => p.rail === rail);
      const lastRail = Math.max(box.rows, ...out.map((p) => p.rail), 1);
      for (let slot = 0; slot + modules <= box.modulesPerRow; slot++) {
        if (!onRail.some((p) => overlaps(p, { slot, modules }))) { placed = { device: d, rail, slot, modules, overflow: false }; break; }
      }
      if (!placed && rail > lastRail) placed = { device: d, rail, slot: 0, modules, overflow: false };
    }
    out.push(placed);
  }
  for (const p of out) p.overflow = p.slot < 0 || p.slot + p.modules > box.modulesPerRow || (box.known && p.rail > box.rows);
  return out;
}

/** Number of rails to draw: the enclosure rows, or more if devices are below. */
export function railCount(project: Project, panelNo: number, catalog: CatalogItem[], placed = placements(project, panelNo, catalog)): number {
  const box = railBox(project, panelNo, catalog);
  return Math.max(box.rows, 1, ...placed.map((p) => p.rail));
}

/** Writes the current positions into the devices (before the first manual move). */
function materialize(project: Project, panelNo: number, catalog: CatalogItem[]): Placed[] {
  const placed = placements(project, panelNo, catalog);
  for (const p of placed) { p.device.rail = p.rail; p.device.slot = p.slot; }
  return placed;
}

/** "Разложить автоматически": forget manual positions. */
export function resetRails(project: Project, panelNo: number): void {
  for (const d of project.devices) if (d.panelNo === panelNo) { delete d.rail; delete d.slot; }
}

/**
 * Moves a device to rail/slot (drag and drop). Devices it lands on are pushed
 * right along the rail; what does not fit past the rail end shows as overflow.
 */
export function moveOnRail(project: Project, panelNo: number, catalog: CatalogItem[], id: Uuid, rail: number, slot: number): void {
  const placed = materialize(project, panelNo, catalog);
  const me = placed.find((p) => p.device.id === id);
  if (!me) return;
  me.rail = Math.max(1, Math.round(rail));
  me.slot = Math.max(0, Math.round(slot));
  me.device.rail = me.rail;
  me.device.slot = me.slot;
  const occupied: { slot: number; modules: number }[] = [me];
  const others = placed.filter((p) => p !== me && p.rail === me.rail).sort((a, b) => a.slot - b.slot);
  for (const o of others) {
    for (let hit = occupied.find((x) => overlaps(x, o)); hit; hit = occupied.find((x) => overlaps(x, o))) o.slot = hit.slot + hit.modules;
    o.device.slot = o.slot;
    occupied.push(o);
  }
}

/**
 * Phone (B8 "перестановка стрелками"): left/right swaps with the neighbour on
 * the rail (or shifts by one module into a gap); up/down moves to the next rail.
 */
export function nudgeOnRail(project: Project, panelNo: number, catalog: CatalogItem[], id: Uuid, dir: 'left' | 'right' | 'up' | 'down'): void {
  const placed = materialize(project, panelNo, catalog);
  const me = placed.find((p) => p.device.id === id);
  if (!me) return;
  const box = railBox(project, panelNo, catalog);
  if (dir === 'up' || dir === 'down') {
    const rail = me.rail + (dir === 'up' ? -1 : 1);
    const last = box.known ? Math.max(box.rows, ...placed.map((p) => p.rail)) : railCount(project, panelNo, catalog, placed) + 1;
    if (rail < 1 || rail > last) return;
    moveOnRail(project, panelNo, catalog, id, rail, me.slot);
    return;
  }
  const row = placed.filter((p) => p.rail === me.rail).sort((a, b) => a.slot - b.slot);
  const i = row.indexOf(me);
  const nb = row[dir === 'left' ? i - 1 : i + 1];
  if (dir === 'left' && (!nb || nb.slot + nb.modules < me.slot)) {
    if (me.slot > 0) me.device.slot = me.slot - 1;
    return;
  }
  if (dir === 'right' && (!nb || me.slot + me.modules < nb.slot)) {
    if (me.slot + me.modules < box.modulesPerRow) me.device.slot = me.slot + 1;
    return;
  }
  if (!nb) return;
  const [a, b] = dir === 'left' ? [nb, me] : [me, nb];
  const gap = b.slot - (a.slot + a.modules);
  b.device.slot = a.slot;
  a.device.slot = a.slot + b.modules + gap;
}

function combPoles(devs: Device[], catalog: CatalogItem[]): Poles {
  const poles = devs.map((d) => params(d, catalog).poles);
  if (poles.some((p) => p === '4P' || p === '3P+N')) return '3P+N';
  if (poles.some((p) => p === '3P')) return '3P';
  if (poles.some((p) => p === '1P+N' || p === '2P')) return '1P+N';
  return '1P';
}

/**
 * Comb busbars (B8): devices under one RCD standing side by side on a rail.
 * UNVERIFIED: pole choice by the group breakers (1P → 1P, 1P+N → 1P+N, 3P → 3P).
 */
export function combs(project: Project, panelNo: number, catalog: CatalogItem[], placed = placements(project, panelNo, catalog)): Comb[] {
  const out: Comb[] = [];
  const feeders = placed.filter((p) => p.device.functionClass === 'rcd');
  for (const f of feeders) {
    const below = new Set(descendants(project, f.device).filter((d) => d.functionClass === 'mcb' || d.functionClass === 'rcbo').map((d) => d.id));
    if (!below.size) continue;
    const members = placed.filter((p) => below.has(p.device.id));
    const rails = [...new Set(members.map((m) => m.rail))];
    for (const rail of rails) {
      const row = placed.filter((p) => p.rail === rail).sort((a, b) => a.slot - b.slot);
      let run: Placed[] = [];
      const flush = () => {
        const breakers = run.filter((p) => below.has(p.device.id));
        if (breakers.length >= 2) {
          // the comb is cut to the breakers it feeds (the RCD is connected with a jumper)
          const first = breakers[0]!;
          const last = breakers[breakers.length - 1]!;
          out.push({ feederId: f.device.id, rail, slot: first.slot, modules: last.slot + last.modules - first.slot, poles: combPoles(breakers.map((p) => p.device), catalog), deviceIds: run.map((p) => p.device.id) });
        }
        run = [];
      };
      for (const p of row) {
        const mine = below.has(p.device.id) || p === f;
        const prev = run[run.length - 1];
        if (mine && (!prev || prev.slot + prev.modules === p.slot)) run.push(p);
        else { flush(); if (mine) run.push(p); }
      }
      flush();
    }
  }
  return out;
}

/**
 * N and PE terminal bars (B8 "подсчёт нужного числа зажимов по группам").
 * Confirmed by the user's practice (13.12): one N bar per RCD (its groups + 1 incoming), one N bar
 * for groups without an RCD (+1 input), one PE bar (all groups + 1 input).
 */
export function terminalBars(project: Project, panelNo: number): TerminalBar[] {
  const groups = panelGroups(project, panelNo);
  const byRcd = new Map<Uuid | undefined, number>();
  for (const g of groups) {
    const dev = project.devices.find((d) => d.id === g.protectionIds[0]);
    let rcd: Uuid | undefined;
    if (dev && dev.functionClass !== 'rcbo') {
      for (let p = project.devices.find((d) => d.id === dev.parentId); p; p = project.devices.find((d) => d.id === p!.parentId)) {
        if (p.functionClass === 'rcd') { rcd = p.id; break; }
      }
    }
    byRcd.set(rcd, (byRcd.get(rcd) ?? 0) + 1);
  }
  const out: TerminalBar[] = [];
  for (const [feederId, n] of byRcd) if (feederId) out.push({ kind: 'N', feederId, clamps: n + 1 });
  out.unshift({ kind: 'N', clamps: (byRcd.get(undefined) ?? 0) + 1 });
  out.push({ kind: 'PE', clamps: groups.length + 1 });
  return out;
}
