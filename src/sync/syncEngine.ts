import type { IndexEntry, Project, ProjectIndex, Uuid } from '../model/types';
import {
  allocateProjectNumber,
  claimExistingNumber,
  draftCounter,
  isDraftNumber,
  permanentCounters,
} from '../registry/numbering';
import { NumberConflictError } from '../registry/projectService';
import type { LocalStorageAdapter } from '../storage/localAdapter';
import type { RemoteStorageAdapter } from '../storage/StorageAdapter';
import type { SyncState } from './syncState';

// Two-way sync between the device (IndexedDB, the working copy) and Drive.
//
// - Drive's index.json is the only source of permanent numbers once linked.
// - Projects never synced from this device are registered on Drive: a draft
//   gets a new permanent number; a permanent number issued locally before the
//   link is kept if free on Drive, otherwise replaced (reported as a renumber).
// - A project changed on both sides since the last sync is a conflict: nothing
//   is overwritten, the user picks which version to keep (B2).

export interface Renumbered {
  id: Uuid;
  name: string;
  from: string;
  to: string;
}

export interface Conflict {
  id: Uuid;
  local: Project;
  remote: Project;
  remoteVersion: string;
}

export interface SyncResult {
  uploaded: number;
  downloaded: number;
  deletedLocally: number;
  deletedRemotely: number;
  renumbered: Renumbered[];
  conflicts: Conflict[];
  catalogDownloaded?: boolean;
}

export class SyncEngine {
  constructor(
    private local: LocalStorageAdapter,
    private remote: RemoteStorageAdapter,
    private now: () => Date = () => new Date(),
  ) {}

  async run(): Promise<SyncResult> {
    const result: SyncResult = {
      uploaded: 0,
      downloaded: 0,
      deletedLocally: 0,
      deletedRemotely: 0,
      renumbered: [],
      conflicts: [],
    };
    const state = await this.local.readSyncState();
    const remoteVersions = await this.remote.listProjectVersions();
    const localIndex = await this.local.readIndex();

    const unsynced = localIndex.projects
      .filter((e) => !e.deletedAt && !state.projects[e.id])
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const deletedHere = localIndex.projects.filter((e) => e.deletedAt && state.projects[e.id]);
    // Permanent numbers deleted here before the first sync stay reserved on Drive too.
    const deletedUnsynced = localIndex.projects.filter(
      (e) => e.deletedAt && !state.projects[e.id] && !isDraftNumber(e.number),
    );
    const syncedHere = new Map(localIndex.projects.filter((e) => !e.deletedAt && state.projects[e.id]).map((e) => [e.id, e]));

    // 1. Register new projects and local deletions in Drive's index.json.
    const numbers = await this.remote.updateIndex((idx) => {
      let index = idx;
      const assigned = new Map<Uuid, string>();
      for (const entry of unsynced) {
        const known = index.projects.find((p) => p.id === entry.id);
        if (known) {
          assigned.set(entry.id, known.number); // registered by an interrupted earlier sync
          continue;
        }
        let number = entry.number;
        const claimed = isDraftNumber(number) ? null : claimExistingNumber(index, number);
        if (claimed) {
          index = claimed;
        } else {
          const a = allocateProjectNumber(index, new Date(entry.createdAt));
          index = a.index;
          number = a.number;
        }
        assigned.set(entry.id, number);
        index = { ...index, projects: [...index.projects, { ...entry, number }] };
      }
      for (const entry of deletedUnsynced) {
        if (index.projects.some((p) => p.id === entry.id)) continue;
        const claimed = claimExistingNumber(index, entry.number);
        if (claimed) index = { ...claimed, projects: [...claimed.projects, entry] };
      }
      const stamp = this.now().toISOString();
      index = {
        ...index,
        projects: index.projects.map((p) => {
          if (deletedHere.some((d) => d.id === p.id) && !p.deletedAt) return { ...p, deletedAt: stamp, updatedAt: stamp };
          const mine = syncedHere.get(p.id);
          if (mine && !p.deletedAt && mine.updatedAt > p.updatedAt) return { ...p, name: mine.name, updatedAt: mine.updatedAt };
          return p;
        }),
      };
      return { index, result: assigned };
    });

    // B3: re-read and check that every number we got is ours alone.
    const remoteIndex = await this.remote.readIndex();
    for (const [id, number] of numbers) {
      const owners = remoteIndex.projects.filter((p) => p.number === number);
      if (owners.length !== 1 || owners[0]?.id !== id) throw new NumberConflictError(`Project number ${number} is not unique`);
    }

    // 2. Upload projects new to Drive (with their permanent number).
    for (const entry of unsynced) {
      const number = numbers.get(entry.id);
      const project = await this.local.readProject(entry.id);
      if (!number || !project) continue;
      if (number !== project.number) {
        if (!isDraftNumber(project.number)) result.renumbered.push({ id: project.id, name: project.name, from: project.number, to: number });
        project.number = number;
        await this.local.writeProject(project);
      }
      const version = await this.remote.writeProjectVersioned(project);
      state.projects[project.id] = { remoteVersion: version, syncedUpdatedAt: project.updatedAt };
      result.uploaded += 1;
    }

    // 3. Projects deleted on this device: move the Drive file to trash.
    for (const entry of deletedHere) {
      await this.remote.removeProject(entry.id);
      delete state.projects[entry.id];
      result.deletedRemotely += 1;
    }

    // 4. Everything registered on Drive.
    const localDeleted = new Set(localIndex.projects.filter((e) => e.deletedAt).map((e) => e.id));
    for (const entry of remoteIndex.projects) {
      if (numbers.has(entry.id)) continue; // just uploaded
      const record = state.projects[entry.id];
      const localProject = await this.local.readProject(entry.id);

      if (entry.deletedAt) {
        if (localProject) {
          await this.local.removeProject(entry.id);
          result.deletedLocally += 1;
        }
        delete state.projects[entry.id];
        continue;
      }
      if (localDeleted.has(entry.id)) continue;

      const remoteVersion = remoteVersions.get(entry.id);
      if (remoteVersion === undefined) continue; // registered, file not uploaded yet

      if (!localProject || !record) {
        if (localProject && !record) {
          // Same project on both sides without a sync record (e.g. state lost): compare.
          const remote = await this.remote.readProjectVersioned(entry.id);
          if (remote && remote.project.updatedAt !== localProject.updatedAt) {
            result.conflicts.push({ id: entry.id, local: localProject, remote: remote.project, remoteVersion: remote.version });
            continue;
          }
        }
        await this.download(entry.id, state);
        result.downloaded += 1;
        continue;
      }

      const localChanged = localProject.updatedAt !== record.syncedUpdatedAt;
      // Remote stamp = the project's updatedAt on Drive; equal to ours after the last sync = unchanged.
      const remoteChanged = remoteVersion !== record.syncedUpdatedAt;
      if (localChanged && remoteChanged) {
        const remote = await this.remote.readProjectVersioned(entry.id);
        if (remote) result.conflicts.push({ id: entry.id, local: localProject, remote: remote.project, remoteVersion: remote.version });
      } else if (localChanged) {
        const version = await this.remote.writeProjectVersioned(localProject);
        state.projects[entry.id] = { remoteVersion: version, syncedUpdatedAt: localProject.updatedAt };
        result.uploaded += 1;
      } else if (remoteChanged) {
        await this.download(entry.id, state);
        result.downloaded += 1;
      }
    }

    // 5. User catalog: one file, the newer copy wins (single user, rare edits).
    const [localCat, remoteCat] = await Promise.all([this.local.readCatalog(), this.remote.readCatalog()]);
    if (localCat.updatedAt > remoteCat.updatedAt) await this.remote.writeCatalog(localCat);
    else if (remoteCat.updatedAt > localCat.updatedAt) {
      await this.local.writeCatalog(remoteCat);
      result.catalogDownloaded = true;
    }

    // 6. Local index mirrors Drive's, plus projects created here during this run.
    await this.local.updateIndex((li) => ({ index: mergeIndex(remoteIndex, li, state), result: undefined }));

    state.linked = true;
    state.lastSyncAt = this.now().toISOString();
    await this.local.writeSyncState(state);
    return result;
  }

  private async download(id: Uuid, state: SyncState): Promise<void> {
    const remote = await this.remote.readProjectVersioned(id);
    if (!remote) return;
    await this.local.writeProject(remote.project);
    state.projects[id] = { remoteVersion: remote.version, syncedUpdatedAt: remote.project.updatedAt };
  }

  /** The user picked a side for a conflict; the other version is overwritten. */
  async resolve(conflict: Conflict, keep: 'local' | 'remote'): Promise<void> {
    const state = await this.local.readSyncState();
    if (keep === 'local') {
      const version = await this.remote.writeProjectVersioned(conflict.local);
      state.projects[conflict.id] = { remoteVersion: version, syncedUpdatedAt: conflict.local.updatedAt };
      await this.remote.updateIndex((idx) => ({
        index: {
          ...idx,
          projects: idx.projects.map((p) =>
            p.id === conflict.id ? { ...p, name: conflict.local.name, updatedAt: conflict.local.updatedAt } : p,
          ),
        },
        result: undefined,
      }));
    } else {
      await this.local.writeProject(conflict.remote);
      state.projects[conflict.id] = { remoteVersion: conflict.remoteVersion, syncedUpdatedAt: conflict.remote.updatedAt };
    }
    const kept = keep === 'local' ? conflict.local : conflict.remote;
    await this.local.updateIndex((li) => ({
      index: {
        ...li,
        projects: li.projects.map((p) => (p.id === conflict.id ? { ...p, name: kept.name, updatedAt: kept.updatedAt } : p)),
      },
      result: undefined,
    }));
    await this.local.writeSyncState(state);
  }
}

/**
 * Local registry after sync: Drive's entries and permanent counters, the
 * device's draft counter, and local projects Drive does not know yet.
 */
export function mergeIndex(remote: ProjectIndex, local: ProjectIndex, state: SyncState): ProjectIndex {
  const remoteIds = new Set(remote.projects.map((p) => p.id));
  const pending: IndexEntry[] = local.projects.filter(
    (p) => !remoteIds.has(p.id) && !state.projects[p.id] && !(p.deletedAt && isDraftNumber(p.number)),
  );
  return {
    schemaVersion: remote.schemaVersion,
    counters: { ...permanentCounters(remote.counters), ...draftCounter(local.counters) },
    projects: [...remote.projects, ...pending],
  };
}
