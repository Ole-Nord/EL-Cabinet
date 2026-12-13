import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { migrateIndex, migrateProject } from '../model/migrations';
import type { Project, ProjectIndex, Uuid } from '../model/types';
import { emptySyncState, type SyncState } from '../sync/syncState';
import { emptyUserCatalog } from '../catalog/catalog';
import type { UserCatalogFile } from '../catalog/types';
import { CATALOG_PATH, INDEX_PATH, projectPath, type StorageAdapter } from './StorageAdapter';

const SYNC_STATE_PATH = 'sync-state.json';

interface PanelDesignerDB extends DBSchema {
  /** Key = path as on Drive (index.json, projects/<id>.json), value = parsed JSON. */
  files: { key: string; value: unknown };
}

const DB_NAME = 'panel-designer';
const DB_VERSION = 1;

export class LocalStorageAdapter implements StorageAdapter {
  readonly kind = 'local' as const;
  private dbPromise: Promise<IDBPDatabase<PanelDesignerDB>>;

  constructor(dbName: string = DB_NAME) {
    this.dbPromise = openDB<PanelDesignerDB>(dbName, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('files')) db.createObjectStore('files');
      },
    });
  }

  async readIndex(): Promise<ProjectIndex> {
    const db = await this.dbPromise;
    return migrateIndex(await db.get('files', INDEX_PATH));
  }

  async updateIndex<T>(
    mutate: (index: ProjectIndex) => { index: ProjectIndex; result: T },
  ): Promise<T> {
    const db = await this.dbPromise;
    // One readwrite transaction: IndexedDB serialises overlapping readwrite
    // transactions on the same store, so two tabs cannot issue the same number.
    const tx = db.transaction('files', 'readwrite');
    const current = migrateIndex(await tx.store.get(INDEX_PATH));
    const { index, result } = mutate(current);
    await tx.store.put(structuredClone(index), INDEX_PATH);
    await tx.done;
    return result;
  }

  async readProject(id: Uuid): Promise<Project | undefined> {
    const db = await this.dbPromise;
    const raw = await db.get('files', projectPath(id));
    return raw === undefined ? undefined : migrateProject(raw);
  }

  async writeProject(project: Project): Promise<void> {
    const db = await this.dbPromise;
    await db.put('files', structuredClone(project), projectPath(project.id));
  }

  async removeProject(id: Uuid): Promise<void> {
    const db = await this.dbPromise;
    await db.delete('files', projectPath(id));
  }

  async readCatalog(): Promise<UserCatalogFile> {
    const db = await this.dbPromise;
    return ((await db.get('files', CATALOG_PATH)) as UserCatalogFile | undefined) ?? emptyUserCatalog();
  }

  async writeCatalog(file: UserCatalogFile): Promise<void> {
    const db = await this.dbPromise;
    await db.put('files', structuredClone(file), CATALOG_PATH);
  }

  /** Device-local sync bookkeeping (not a Drive file). */
  async readSyncState(): Promise<SyncState> {
    const db = await this.dbPromise;
    const raw = (await db.get('files', SYNC_STATE_PATH)) as SyncState | undefined;
    return raw ? { ...emptySyncState(), ...raw } : emptySyncState();
  }

  async writeSyncState(state: SyncState): Promise<void> {
    const db = await this.dbPromise;
    await db.put('files', structuredClone(state), SYNC_STATE_PATH);
  }
}
