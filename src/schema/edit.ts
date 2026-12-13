import type { CatalogItem } from '../catalog/types';
import type { Device, FunctionClass, Group, Project, Uuid } from '../model/types';
import { byId, descendants, panelGroups, subtree } from './topology';

// Editing operations on the single-line chain (B5). Pure: they mutate the
// project object passed in (the editor works on its own copy).

export type AddKind = FunctionClass | 'rcdInput' | 'group' | 'groupRcbo';

/** Kinds inserted in series: they take over the children of the device they follow. */
export const IN_SERIES: readonly AddKind[] = ['meter', 'switchDisconnector', 'voltageRelay', 'rcdInput', 'contactor'];

/** What may follow a device in the chain, in B5 order. undefined = start of the panel (after the feeder). */
export function allowedNext(device: Device | undefined): AddKind[] {
  if (!device) return ['meter', 'switchDisconnector', 'mcb'];
  switch (device.functionClass) {
    case 'meter':
      return ['switchDisconnector', 'mcb'];
    case 'spd':
      return [];
    case 'switchDisconnector':
    case 'loadSwitch':
    case 'voltageRelay':
    case 'contactor':
      return ['voltageRelay', 'spd', 'rcdInput', 'rcd', 'group', 'groupRcbo'];
    case 'mcb':
      // a breaker with no group of its own acts as a main breaker
      return ['voltageRelay', 'spd', 'rcdInput', 'rcd', 'group', 'groupRcbo'];
    case 'rcd':
      return ['rcd', 'group', 'groupRcbo'];
    default:
      return [];
  }
}

/** Sensible default catalog item for a new device of this class. */
export function defaultItem(catalog: CatalogItem[], fc: FunctionClass, project: Project): CatalogItem | undefined {
  const three = project.phases === 3;
  const prefer: Partial<Record<FunctionClass, (i: CatalogItem) => boolean>> = {
    mcb: (i) => i.params.poles === '1P' && i.params.curve === 'C' && i.params.inA === 16 && i.series === 'Acti9',
    rcbo: (i) => i.params.inA === 16,
    rcd: (i) => i.params.idnMA === 30 && i.params.poles === (three ? '4P' : '2P') && i.params.inA === 40,
    switchDisconnector: (i) => i.params.poles === (three ? '4P' : '2P') && i.params.inA === 63,
    spd: (i) => i.params.poles === (three ? '3P+N' : '1P+N'),
    meter: (i) => i.params.poles === (three ? '3P+N' : '1P+N'),
  };
  const ofClass = catalog.filter((i) => i.functionClass === fc && fitsPhases(i.params.poles, project.phases));
  const pick = prefer[fc];
  return (pick && ofClass.find(pick)) ?? ofClass[0];
}

/** Three-phase devices (3P, 4P, 3P+N) don't fit a single-phase project (B5, R16). */
export function isThreePhase(poles: string | undefined): boolean {
  return poles === '3P' || poles === '4P' || poles === '3P+N';
}
export function fitsPhases(poles: string | undefined, phases: 1 | 3): boolean {
  return phases === 3 || !isThreePhase(poles);
}

const newId = () => crypto.randomUUID();

export function addDevice(project: Project, panelNo: number, parentId: Uuid | undefined, fc: FunctionClass, catalog: CatalogItem[]): Device {
  const item = defaultItem(catalog, fc, project);
  const device: Device = { id: newId(), panelNo, functionClass: fc, ...(item ? { catalogRef: item.id } : {}), ...(parentId ? { parentId } : {}) };
  project.devices.push(device);
  return device;
}

/** Adds a device in series after `parentId` (or at the panel start): it takes over the existing children. */
export function insertInSeries(project: Project, panelNo: number, parentId: Uuid | undefined, fc: FunctionClass, catalog: CatalogItem[]): Device {
  const below = project.devices.filter((d) => d.panelNo === panelNo && (d.parentId ?? undefined) === parentId);
  const device = addDevice(project, panelNo, parentId, fc, catalog);
  for (const d of below) d.parentId = device.id;
  return device;
}

/** Adds a group with its breaker (or RCBO) and cable under `parentId`. */
export function addGroup(project: Project, panelNo: number, parentId: Uuid | undefined, rcbo: boolean, catalog: CatalogItem[]): Group {
  const device = addDevice(project, panelNo, parentId, rcbo ? 'rcbo' : 'mcb', catalog);
  const groupNo = Math.max(0, ...panelGroups(project, panelNo).map((g) => g.groupNo)) + 1;
  const panel = project.panels.find((p) => p.panelNo === panelNo);
  const cable = {
    id: newId(),
    panelNo,
    groupNo,
    type: 'NYM-J',
    cores: 3,
    sectionMm2: 2.5,
    from: panel?.name ?? '',
    to: '',
  };
  project.cables.push(cable);
  const group: Group = {
    panelNo,
    groupNo,
    name: '',
    purpose: 'other',
    phase: 'L1',
    cosPhi: 1,
    protectionIds: [device.id],
    cableId: cable.id,
  };
  project.groups.push(group);
  return group;
}

/** Removes a device; its children move up to its parent. Group devices take their group and cable along. */
export function removeDevice(project: Project, id: Uuid): void {
  const device = byId(project, id);
  if (!device) return;
  for (const d of project.devices) if (d.parentId === id) {
    if (device.parentId) d.parentId = device.parentId;
    else delete d.parentId;
  }
  project.devices = project.devices.filter((d) => d.id !== id);
  const groups = project.groups.filter((g) => g.protectionIds.includes(id));
  for (const g of groups) {
    g.protectionIds = g.protectionIds.filter((x) => x !== id);
    if (g.protectionIds.length === 0) {
      project.groups = project.groups.filter((x) => x !== g);
      if (g.cableId) project.cables = project.cables.filter((c) => c.id !== g.cableId);
    }
  }
}

/** Removes a group together with its own breaker. */
export function removeGroup(project: Project, panelNo: number, groupNo: number): void {
  const g = project.groups.find((x) => x.panelNo === panelNo && x.groupNo === groupNo);
  if (!g) return;
  for (const id of [...g.protectionIds]) removeDevice(project, id);
  project.groups = project.groups.filter((x) => x !== g);
  if (g.cableId) project.cables = project.cables.filter((c) => c.id !== g.cableId);
}

export function subtreeSize(project: Project, id: Uuid): number {
  const d = byId(project, id);
  return d ? descendants(project, d).length : 0;
}

/**
 * Connects a device: fed from `parentId`, from the panel input (`'input'`), or
 * from nothing (`'none'`, R14). A line into the input replaces the old one;
 * a device can't be fed from its own branch (returns false).
 */
export function setParent(project: Project, id: Uuid, parentId: Uuid | 'input' | 'none'): boolean {
  const d = byId(project, id);
  if (!d) return false;
  if (parentId !== 'input' && parentId !== 'none') {
    const p = byId(project, parentId);
    if (!p || p.panelNo !== d.panelNo || subtree(project, id).includes(parentId)) return false;
    d.parentId = parentId;
    delete d.detached;
    return true;
  }
  delete d.parentId;
  if (parentId === 'none') d.detached = true;
  else delete d.detached;
  return true;
}

/** Palette drop: a new device fed from `parentId`, or not connected at a diagram position. */
export function placeDevice(project: Project, panelNo: number, kind: AddKind, parentId: Uuid | undefined, catalog: CatalogItem[], at?: { x: number; y: number }): { device: Device; group?: Group } {
  if (kind === 'group' || kind === 'groupRcbo') {
    const group = addGroup(project, panelNo, parentId, kind === 'groupRcbo', catalog);
    const device = byId(project, group.protectionIds[0])!;
    if (!parentId) device.detached = true;
    if (!parentId && at) device.diagram = at;
    return { device, group };
  }
  const fc = (kind === 'rcdInput' ? 'rcd' : kind) as FunctionClass;
  const device = addDevice(project, panelNo, parentId, fc, catalog);
  if (!parentId) {
    device.detached = true;
    if (at) device.diagram = at;
  }
  return { device };
}

/**
 * Duplicate (context menu, Ctrl+D): same type, catalog item, parameters and feed.
 * A group device copies its group too (new number, same purpose, load and cable),
 * like "copy circuit" in schematic CAD. The branch below is not copied.
 */
export function duplicateDevice(project: Project, id: Uuid): { device: Device; group?: Group } | undefined {
  const src = byId(project, id);
  if (!src) return undefined;
  const srcGroup = project.groups.find((g) => g.protectionIds.includes(id));
  const device: Device = {
    id: newId(),
    panelNo: src.panelNo,
    functionClass: src.functionClass,
    ...(src.catalogRef ? { catalogRef: src.catalogRef } : {}),
    ...(src.parentId ? { parentId: src.parentId } : {}),
    ...(src.detached ? { detached: true } : {}),
    ...(src.label ? { label: src.label } : {}),
    ...(src.overrides ? { overrides: { ...src.overrides } } : {}),
    ...(src.diagram ? { diagram: { x: src.diagram.x + 120, y: src.diagram.y } } : {}),
  };
  project.devices.push(device);
  if (!srcGroup) return { device };
  const groupNo = Math.max(0, ...panelGroups(project, src.panelNo).map((g) => g.groupNo)) + 1;
  const srcCable = srcGroup.cableId ? project.cables.find((c) => c.id === srcGroup.cableId) : undefined;
  const cable = srcCable ? { ...srcCable, id: newId(), groupNo } : undefined;
  if (cable) project.cables.push(cable);
  const { diagram: _d, rcdWaived: _w, ...rest } = srcGroup;
  const group: Group = { ...rest, groupNo, name: srcGroup.name, protectionIds: [device.id], ...(cable ? { cableId: cable.id } : {}) };
  delete (group as Partial<Group>).cableId;
  if (cable) group.cableId = cable.id;
  project.groups.push(group);
  return { device, group };
}

/** Insert a new device into the line feeding `childId` (context menu on a line). */
export function insertIntoLine(project: Project, childId: Uuid, kind: AddKind, catalog: CatalogItem[]): Device | undefined {
  const child = byId(project, childId);
  if (!child || kind === 'group' || kind === 'groupRcbo') return undefined;
  const fc = (kind === 'rcdInput' ? 'rcd' : kind) as FunctionClass;
  const device = addDevice(project, child.panelNo, child.parentId, fc, catalog);
  if (child.detached) device.detached = true;
  child.parentId = device.id;
  delete child.detached;
  return device;
}

/** Kinds that can go into an existing line (in series). */
export const LINE_KINDS: AddKind[] = ['rcd', 'contactor', 'voltageRelay', 'impulseRelay', 'timer', 'switchDisconnector', 'meter'];

/** allowedNext, aware of the project: a group's own breaker is the end of its branch. */
export function allowedNextIn(project: Project, device: Device | undefined): AddKind[] {
  if (device && project.groups.some((g) => g.protectionIds.includes(device.id))) return [];
  return allowedNext(device);
}
