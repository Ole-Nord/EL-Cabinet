import type { Project, ProjectIndex, Uuid } from '../model/types';

/**
 * Storage layer (B2). Implementations: `local` (IndexedDB, stage 1) and
 * `drive` (Google Drive, stage 2). The app talks only to this interface.
 *
 * Paths mirror the Drive folder /PanelDesigner/: index.json, projects/…
 */
export interface StorageAdapter {
  readonly kind: 'local' | 'drive';

  /** Reads index.json; returns an empty registry when none exists yet. */
  readIndex(): Promise<ProjectIndex>;

  /**
   * Read-modify-write of index.json as one atomic step.
   * `mutate` must be synchronous; its `result` is returned to the caller.
   */
  updateIndex<T>(mutate: (index: ProjectIndex) => { index: ProjectIndex; result: T }): Promise<T>;

  readProject(id: Uuid): Promise<Project | undefined>;
  writeProject(project: Project): Promise<void>;
  removeProject(id: Uuid): Promise<void>;
}

export const INDEX_PATH = 'index.json';
export const projectPath = (id: Uuid): string => `projects/${id}.json`;
