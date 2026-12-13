import type { UserCatalogFile } from '../catalog/types';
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

  /** catalog/catalog.json (user catalog items). */
  readCatalog(): Promise<UserCatalogFile>;
  writeCatalog(file: UserCatalogFile): Promise<void>;
}

export const INDEX_PATH = 'index.json';
export const CATALOG_PATH = 'catalog/catalog.json';
export const projectPath = (id: Uuid): string => `projects/${id}.json`;

/** A remote store that also reports file versions, for sync (stage 2). */
export interface RemoteStorageAdapter extends StorageAdapter {
  /** projectId → remote stamp (the project's updatedAt as stored remotely), for all project files. */
  listProjectVersions(): Promise<Map<Uuid, string>>;
  readProjectVersioned(id: Uuid): Promise<{ project: Project; version: string } | undefined>;
  /** Creates or updates the project file; returns the new remote version. */
  writeProjectVersioned(project: Project): Promise<string>;
}
