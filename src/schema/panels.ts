// Several panels in one project (B7, stage 4). A child panel is fed by a
// "feeder group" in its parent panel: a breaker and a cable W<parent>-<child>,
// whose load is the child panel's load. Rules, layout and marking then work
// on feeders like on any other group.
import type { CatalogItem } from '../catalog/types';
import type { Panel, Project } from '../model/types';
import { panelDemandKW } from './calc';
import { addGroup, removeGroup } from './edit';
import { feederGroup, mainDevice } from './topology';

export interface PanelNode {
  panel: Panel;
  depth: number;
}

/** Panels as a tree: roots first, children under their parent, by number. */
export function panelTree(project: Project): PanelNode[] {
  const out: PanelNode[] = [];
  const nos = new Set(project.panels.map((p) => p.panelNo));
  const visit = (parent: number | undefined, depth: number) => {
    const kids = project.panels
      .filter((p) => (parent === undefined ? p.parentPanelNo === undefined || !nos.has(p.parentPanelNo) : p.parentPanelNo === parent))
      .sort((a, b) => a.panelNo - b.panelNo);
    for (const p of kids) {
      if (out.some((n) => n.panel === p)) continue;
      out.push({ panel: p, depth });
      visit(p.panelNo, depth + 1);
    }
  };
  visit(undefined, 0);
  return out;
}

/** Panel numbers below this one (children, grandchildren…). */
export function panelDescendants(project: Project, panelNo: number): number[] {
  const out: number[] = [];
  const visit = (n: number) => {
    for (const p of project.panels) if (p.parentPanelNo === n && !out.includes(p.panelNo)) { out.push(p.panelNo); visit(p.panelNo); }
  };
  visit(panelNo);
  return out;
}

function addFeeder(project: Project, catalog: CatalogItem[], parentNo: number, child: Panel): void {
  const three = project.phases === 3;
  const main = mainDevice(project, parentNo);
  const group = addGroup(project, parentNo, main?.id, false, catalog);
  // UNVERIFIED: default feeder 25 A C, cable 5×6 / 3×6 mm² — a start value, the designer changes it.
  const item = catalog.find((i) => i.functionClass === 'mcb' && i.params.poles === (three ? '3P' : '1P') && i.params.inA === 25 && i.params.curve === 'C' && i.series === 'Acti9');
  const dev = project.devices.find((d) => d.id === group.protectionIds[0]);
  if (dev && item) dev.catalogRef = item.id;
  group.name = child.name;
  group.feedsPanelNo = child.panelNo;
  group.phase = three ? '3ph' : 'L1';
  const cable = project.cables.find((c) => c.id === group.cableId);
  if (cable) {
    cable.cores = three ? 5 : 3;
    cable.sectionMm2 = 6;
    cable.to = child.name;
    child.feederCableId = cable.id;
  }
  child.parentPanelNo = parentNo;
}

/** New panel, fed from `parentNo` (a feeder group appears there) or from outside. */
export function addPanel(project: Project, catalog: CatalogItem[], name: string, parentNo?: number): Panel {
  const panelNo = Math.max(0, ...project.panels.map((p) => p.panelNo)) + 1;
  const panel: Panel = { panelNo, name, role: parentNo === undefined ? 'input' : 'distribution' };
  project.panels.push(panel);
  const added = project.panels[project.panels.length - 1]!;
  if (parentNo !== undefined) addFeeder(project, catalog, parentNo, added);
  syncFeeders(project);
  return added;
}

/** Change where a panel is fed from; the old feeder group is removed, a new one added. */
export function setPanelParent(project: Project, catalog: CatalogItem[], panelNo: number, parentNo: number | undefined): boolean {
  const panel = project.panels.find((p) => p.panelNo === panelNo);
  if (!panel) return false;
  if (parentNo !== undefined && (parentNo === panelNo || panelDescendants(project, panelNo).includes(parentNo))) return false;
  const old = feederGroup(project, panelNo);
  if (old) removeGroup(project, old.panelNo, old.groupNo);
  delete panel.parentPanelNo;
  delete panel.feederCableId;
  if (parentNo !== undefined) addFeeder(project, catalog, parentNo, panel);
  syncFeeders(project);
  return true;
}

/**
 * Removes a panel with its devices, groups and cables, and its feeder in the
 * parent. Panels it fed become fed from outside. The last panel stays.
 */
export function removePanel(project: Project, panelNo: number): boolean {
  if (project.panels.length <= 1) return false;
  const feeder = feederGroup(project, panelNo);
  if (feeder) removeGroup(project, feeder.panelNo, feeder.groupNo);
  project.devices = project.devices.filter((d) => d.panelNo !== panelNo);
  project.groups = project.groups.filter((g) => g.panelNo !== panelNo);
  project.cables = project.cables.filter((c) => c.panelNo !== panelNo);
  project.panels = project.panels.filter((p) => p.panelNo !== panelNo);
  for (const p of project.panels) if (p.parentPanelNo === panelNo) { delete p.parentPanelNo; delete p.feederCableId; }
  syncFeeders(project);
  return true;
}

/**
 * Feeder group load = calculated load of the panel it feeds (deepest panels first), so
 * R2, R9 and phase balance see the whole house. Name and cable end follow the panel.
 */
export function syncFeeders(project: Project): void {
  const order = panelTree(project).sort((a, b) => b.depth - a.depth);
  for (const { panel } of order) {
    const g = feederGroup(project, panel.panelNo);
    if (!g) {
      // feeder group deleted on the parent's diagram: the panel is now fed from outside
      if (panel.parentPanelNo !== undefined) { delete panel.parentPanelNo; delete panel.feederCableId; }
      continue;
    }
    g.loadKW = Math.round(panelDemandKW(project, panel.panelNo) * 1000) / 1000;
    const cable = project.cables.find((c) => c.id === g.cableId);
    if (cable) {
      cable.to = panel.name;
      if (panel.feederCableId !== cable.id) panel.feederCableId = cable.id;
    }
    if (panel.parentPanelNo !== g.panelNo) panel.parentPanelNo = g.panelNo;
  }
}
