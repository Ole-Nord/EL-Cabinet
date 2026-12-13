import { findItem } from '../catalog/catalog';
import type { CatalogItem } from '../catalog/types';
import type { Device, DeviceParams, FunctionClass, Group, Project, Uuid } from '../model/types';

// Single-line chain helpers (B5). The chain is a tree by Device.parentId;
// siblings keep the order of project.devices.

export const PROTECTIVE: readonly FunctionClass[] = ['mcb', 'rcbo', 'fuse'];
export const RESIDUAL: readonly FunctionClass[] = ['rcd', 'rcbo'];

export function params(device: Device, catalog: CatalogItem[]): DeviceParams {
  return { ...(findItem(catalog, device.catalogRef)?.params ?? {}), ...(device.overrides ?? {}) };
}

export function panelDevices(project: Project, panelNo: number): Device[] {
  return project.devices.filter((d) => d.panelNo === panelNo);
}

export function byId(project: Project, id: Uuid | undefined): Device | undefined {
  return id ? project.devices.find((d) => d.id === id) : undefined;
}

export function children(project: Project, parentId: Uuid | undefined, panelNo: number): Device[] {
  // Roots (fed by the panel input) exclude devices placed on the diagram but not connected.
  return project.devices.filter((d) => d.panelNo === panelNo && (d.parentId ?? undefined) === parentId && !(parentId === undefined && d.detached));
}

/** Group in the parent panel whose breaker and cable feed this panel (B7). */
export function feederGroup(project: Project, panelNo: number): Group | undefined {
  return project.groups.find((g) => g.feedsPanelNo === panelNo);
}

/**
 * Ancestors from the nearest up to the root. Past the panel input the chain
 * goes on through the feeder breaker in the parent panel (stage 4), so an RCD
 * in the house main panel protects the groups of the room panels.
 */
export function ancestors(project: Project, device: Device): Device[] {
  const out: Device[] = [];
  const seen = new Set<Uuid>([device.id]);
  let last = device;
  let cur = byId(project, device.parentId);
  for (;;) {
    while (cur && !seen.has(cur.id)) {
      out.push(cur);
      seen.add(cur.id);
      last = cur;
      cur = byId(project, cur.parentId);
    }
    if (cur || last.detached) break;
    const feeder = feederGroup(project, last.panelNo);
    cur = byId(project, feeder?.protectionIds[0]);
    if (!cur || seen.has(cur.id)) break;
  }
  return out;
}

/**
 * Diagram order (B7 "left to right, top to bottom"): depth-first, pre-order.
 * Siblings without groups below (meter, SPD, relay) come first, as they sit in
 * the input chain; the rest follow the lowest group number below them.
 */
export function chainOrder(project: Project, panelNo: number): Device[] {
  const out: Device[] = [];
  const minGroup = (d: Device) => {
    const nos = groupsBelow(project, d).map((g) => g.groupNo);
    return nos.length ? Math.min(...nos) : -Infinity;
  };
  const visit = (parentId: Uuid | undefined) => {
    const kids = children(project, parentId, panelNo)
      .map((d, i) => ({ d, i, k: minGroup(d) }))
      .sort((a, b) => a.k - b.k || a.i - b.i)
      .map((x) => x.d);
    for (const d of kids) {
      out.push(d);
      visit(d.id);
    }
  };
  visit(undefined);
  // not connected devices (R14) and their branches come after the connected chain
  for (const d of panelDevices(project, panelNo)) if (d.detached && !d.parentId && !out.includes(d)) { out.push(d); visit(d.id); }
  // devices whose parent is missing (broken link) still get listed
  for (const d of panelDevices(project, panelNo)) if (!out.includes(d)) out.push(d);
  return out;
}

export function descendants(project: Project, device: Device): Device[] {
  const out: Device[] = [];
  const visit = (id: Uuid) => {
    for (const d of children(project, id, device.panelNo)) {
      out.push(d);
      visit(d.id);
    }
  };
  visit(device.id);
  return out;
}

export function panelGroups(project: Project, panelNo: number): Group[] {
  return project.groups.filter((g) => g.panelNo === panelNo).sort((a, b) => a.groupNo - b.groupNo);
}

/** The group's own protective device (MCB/RCBO), first of protectionIds. */
export function groupDevice(project: Project, group: Group): Device | undefined {
  for (const id of group.protectionIds) {
    const d = byId(project, id);
    if (d) return d;
  }
  return undefined;
}

/** Group device and everything above it, nearest first. */
export function groupChain(project: Project, group: Group): Device[] {
  const d = groupDevice(project, group);
  return d ? [d, ...ancestors(project, d)] : [];
}

export function groupsBelow(project: Project, device: Device): Group[] {
  const ids = new Set([device.id, ...descendants(project, device).map((d) => d.id)]);
  return project.groups.filter((g) => g.panelNo === device.panelNo && g.protectionIds.some((id) => ids.has(id)));
}

/** Main switch: first switch-disconnector (or breaker) in the input chain. */
export function mainDevice(project: Project, panelNo: number): Device | undefined {
  const order = chainOrder(project, panelNo);
  return (
    order.find((d) => d.functionClass === 'switchDisconnector') ??
    order.find((d) => (d.functionClass === 'mcb' || d.functionClass === 'loadSwitch') && !d.parentId && !d.detached)
  );
}

export function cableOf(project: Project, group: Group) {
  return group.cableId ? project.cables.find((c) => c.id === group.cableId) : undefined;
}

/** Device ids of a device and everything below it. */
export function subtree(project: Project, id: Uuid): Uuid[] {
  const out = [id];
  for (let i = 0; i < out.length; i++) for (const d of project.devices) if (d.parentId === out[i]) out.push(d.id);
  return out;
}

/** Devices that may feed `id`: same panel, not the device itself or anything below it. */
export function possibleParents(project: Project, id: Uuid): Device[] {
  const dev = byId(project, id);
  if (!dev) return [];
  const below = new Set(subtree(project, id));
  return chainOrder(project, dev.panelNo).filter((d) => !below.has(d.id));
}
