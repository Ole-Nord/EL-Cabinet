import { catalog } from '../../catalog/catalogStore.svelte';
import type { FunctionClass, Project, Uuid } from '../../model/types';
import { evaluate, type Violation } from '../../rules/evaluate';
import { addDevice, addGroup, insertInSeries, IN_SERIES, placeDevice, removeDevice, removeGroup, setParent, type AddKind } from '../../schema/edit';
import { projectDesignations } from '../../schema/marking';
import { projects } from '../../services';
import { scheduleSync } from '../../sync/syncController.svelte';

export type Selection =
  | { kind: 'device'; id: Uuid }
  | { kind: 'group'; groupNo: number }
  | { kind: 'start' }
  | null;

const SAVE_DELAY_MS = 600;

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

  constructor(initial: Project, private onSaved: (p: Project) => void) {
    this.project = $state.snapshot(initial) as Project;
  }

  /** A newer copy arrived by sync: take it unless local edits are waiting. */
  external(p: Project) {
    if (!this.pending && p.updatedAt > this.project.updatedAt) this.project = $state.snapshot(p) as Project;
  }

  /** Call after every change of `project`. */
  changed() {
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
