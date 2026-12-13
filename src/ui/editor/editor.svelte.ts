import { catalog } from '../../catalog/catalogStore.svelte';
import type { FunctionClass, Project, Uuid } from '../../model/types';
import { evaluate, type Violation } from '../../rules/evaluate';
import { addDevice, addGroup, duplicateDevice, insertInSeries, insertIntoLine, IN_SERIES, placeDevice, removeDevice, removeGroup, setParent, type AddKind } from '../../schema/edit';
import { projectDesignations } from '../../schema/marking';
import { addPanel, removePanel, setPanelParent, syncFeeders } from '../../schema/panels';
import { syncGroupLoads } from '../../schema/points';
import { projects } from '../../services';
import { scheduleSync } from '../../sync/syncController.svelte';

export type Selection =
  | { kind: 'device'; id: Uuid }
  | { kind: 'group'; groupNo: number }
  | { kind: 'start' }
  | { kind: 'point'; id: Uuid }
  | null;

const SAVE_DELAY_MS = 600;
const HISTORY_MERGE_MS = 700;
const HISTORY_MAX = 100;

/** Working copy of one open project: edits, autosave, live checks. */
export class Editor {
  project = $state() as Project;
  selection = $state<Selection>(null);
  panelNo = $state(1);
  saving = $state(false);
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pending = false;

  violations: Violation[] = $derived(evaluate(this.project, catalog.items));
  designations: Map<Uuid, string> = $derived(projectDesignations(this.project));

  // Undo / redo (Ctrl+Z, Ctrl+Y): snapshots after each change; quick successive
  // changes (typing in a field) merge into one step.
  private past: Project[] = [];
  private future: Project[] = [];
  private present: Project;
  private lastCommit = 0;
  canUndo = $state(false);
  canRedo = $state(false);
  /** Ask the inspector to focus a field (double click, F2). */
  focus = $state<{ field: 'label' | 'name'; tick: number }>({ field: 'label', tick: 0 });
  focusField(field: 'label' | 'name') {
    this.focus = { field, tick: this.focus.tick + 1 };
  }
  /** Device copied with Ctrl+C, pasted with Ctrl+V. */
  clipboard = $state<Uuid | undefined>();

  constructor(initial: Project, private onSaved: (p: Project) => void) {
    this.project = $state.snapshot(initial) as Project;
    this.present = $state.snapshot(this.project) as Project;
  }

  private commit() {
    const snap = $state.snapshot(this.project) as Project;
    const now = Date.now();
    if (now - this.lastCommit > HISTORY_MERGE_MS || this.past.length === 0) {
      this.past.push(this.present);
      if (this.past.length > HISTORY_MAX) this.past.shift();
    }
    this.present = snap;
    this.lastCommit = now;
    this.future = [];
    this.syncFlags();
  }
  private syncFlags() {
    this.canUndo = this.past.length > 0;
    this.canRedo = this.future.length > 0;
  }
  private restore(p: Project) {
    const updatedAt = this.project.updatedAt;
    this.project = structuredClone(p);
    this.project.updatedAt = updatedAt;
    if (!this.project.panels.some((x) => x.panelNo === this.panelNo)) this.panelNo = this.project.panels[0]?.panelNo ?? 1;
    this.present = p;
    this.lastCommit = 0;
    if (this.selection?.kind === 'device' && !this.project.devices.some((d) => d.id === (this.selection as { id: Uuid }).id)) this.selection = null;
    this.syncFlags();
    this.schedule();
  }
  undo() {
    const prev = this.past.pop();
    if (!prev) return;
    this.future.push(this.present);
    this.restore(prev);
  }
  redo() {
    const next = this.future.pop();
    if (!next) return;
    this.past.push(this.present);
    this.restore(next);
  }

  /** A newer copy arrived by sync: take it unless local edits are waiting. */
  external(p: Project) {
    if (!this.pending && p.updatedAt > this.project.updatedAt) {
      this.project = $state.snapshot(p) as Project;
      this.present = $state.snapshot(p) as Project;
      this.past = [];
      this.future = [];
      this.syncFlags();
    }
  }

  /** Call after every change of `project`. */
  /** Switch the open panel (diagram, layout, groups follow it). */
  openPanel(panelNo: number) {
    this.panelNo = panelNo;
    this.selection = null;
  }
  addPanel(name: string, parentNo?: number) {
    const p = addPanel(this.project, catalog.items, name, parentNo);
    this.changed();
    this.openPanel(p.panelNo);
    this.selection = { kind: 'start' };
  }
  removePanel(panelNo: number) {
    if (!removePanel(this.project, panelNo)) return;
    this.changed();
    this.openPanel(this.project.panels[0]!.panelNo);
  }
  setPanelParent(panelNo: number, parentNo: number | undefined) {
    if (setPanelParent(this.project, catalog.items, panelNo, parentNo)) this.changed();
  }

  changed() {
    syncGroupLoads(this.project);
    syncFeeders(this.project);
    if (!this.project.panels.some((p) => p.panelNo === this.panelNo)) this.panelNo = this.project.panels[0]?.panelNo ?? 1;
    this.commit();
    this.schedule();
  }

  private schedule() {
    this.pending = true;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), SAVE_DELAY_MS);
  }

  async flush() {
    if (!this.pending) return;
    clearTimeout(this.timer);
    this.pending = false;
    this.saving = true;
    try {
      const saved = await projects.save($state.snapshot(this.project) as Project);
      this.project.updatedAt = saved.updatedAt;
      this.onSaved(saved);
      scheduleSync();
    } finally {
      this.saving = false;
    }
  }

  add(kind: AddKind, parentId: Uuid | undefined) {
    if (kind === 'group' || kind === 'groupRcbo') {
      const g = addGroup(this.project, this.panelNo, parentId, kind === 'groupRcbo', catalog.items);
      this.selection = { kind: 'group', groupNo: g.groupNo };
    } else {
      const fc = (kind === 'rcdInput' ? 'rcd' : kind) as FunctionClass;
      const d = IN_SERIES.includes(kind) || parentId === undefined
        ? insertInSeries(this.project, this.panelNo, parentId, fc, catalog.items)
        : addDevice(this.project, this.panelNo, parentId, fc, catalog.items);
      this.selection = { kind: 'device', id: d.id };
    }
    this.changed();
  }

  /** Palette drop: fed from `parentId`, or not connected at a diagram position. */
  place(kind: AddKind, parentId: Uuid | undefined, at?: { x: number; y: number }) {
    const r = placeDevice(this.project, this.panelNo, kind, parentId, catalog.items, at);
    this.selection = r.group ? { kind: 'group', groupNo: r.group.groupNo } : { kind: 'device', id: r.device.id };
    this.changed();
  }

  /** Line from the output of `from` into the input of `to`. */
  connect(from: Uuid, to: Uuid): boolean {
    const ok = setParent(this.project, to, from);
    if (ok) this.changed();
    return ok;
  }

  duplicate(id: Uuid, parentId?: Uuid) {
    const r = duplicateDevice(this.project, id);
    if (!r) return;
    if (parentId !== undefined && parentId !== id) setParent(this.project, r.device.id, parentId);
    this.selection = r.group ? { kind: 'group', groupNo: r.group.groupNo } : { kind: 'device', id: r.device.id };
    this.changed();
  }

  insertIntoLine(childId: Uuid, kind: AddKind) {
    const d = insertIntoLine(this.project, childId, kind, catalog.items);
    if (!d) return;
    this.selection = { kind: 'device', id: d.id };
    this.changed();
  }

  disconnect(id: Uuid) {
    setParent(this.project, id, 'none');
    this.changed();
  }

  removeDevice(id: Uuid) {
    removeDevice(this.project, id);
    this.selection = null;
    this.changed();
  }

  removeGroup(groupNo: number) {
    removeGroup(this.project, this.panelNo, groupNo);
    this.selection = null;
    this.changed();
  }

  levelFor(deviceId: Uuid | undefined, groupNo?: number): 'error' | 'warning' | undefined {
    const hits = this.violations.filter(
      (v) => v.panelNo === this.panelNo && ((deviceId && v.deviceId === deviceId) || (groupNo !== undefined && v.groupNo === groupNo)),
    );
    if (hits.some((v) => v.level === 'error')) return 'error';
    return hits.length ? 'warning' : undefined;
  }
}
