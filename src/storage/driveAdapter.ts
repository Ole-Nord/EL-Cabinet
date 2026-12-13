import type { DriveApi, DriveFile } from '../drive/driveApi';
import { emptyUserCatalog } from '../catalog/catalog';
import type { UserCatalogFile } from '../catalog/types';
import { migrateIndex, migrateProject } from '../model/migrations';
import type { Project, ProjectIndex, Uuid } from '../model/types';
import type { RemoteStorageAdapter } from './StorageAdapter';

// Google Drive layout (B3):
//   /PanelDesigner/index.json
//   /PanelDesigner/projects/<number>.json   (appProperties: projectId = uuid, updatedAt)
//
// Change detection uses the project's own updatedAt (copied to appProperties so
// a folder listing shows it), not Drive's `version`: Drive bumps `version` on
// changes we did not make (server-side processing), which caused false conflicts.
//   /PanelDesigner/catalog/, /PanelDesigner/assets/   (used from stage 3)

export const ROOT_FOLDER = 'PanelDesigner';
const INDEX_NAME = 'index.json';
const CATALOG_NAME = 'catalog.json';
const SUBFOLDERS = ['projects', 'catalog', 'assets'] as const;

export class IndexWriteConflictError extends Error {
  constructor() {
    super('index.json kept changing on Drive; try again');
  }
}

interface Folders {
  root: string;
  projects: string;
  catalog: string;
  assets: string;
}

export class DriveStorageAdapter implements RemoteStorageAdapter {
  readonly kind = 'drive' as const;
  private folders?: Promise<Folders>;
  /** projectId → Drive file, refreshed by listProjectVersions. */
  private projectFiles = new Map<Uuid, DriveFile>();

  constructor(private api: DriveApi) {}

  private ensureFolders(): Promise<Folders> {
    this.folders ??= (async () => {
      const root = (await this.api.findFolder(ROOT_FOLDER, 'root')) ?? (await this.api.createFolder(ROOT_FOLDER, 'root'));
      const ids: Record<string, string> = { root };
      for (const name of SUBFOLDERS) {
        ids[name] = (await this.api.findFolder(name, root)) ?? (await this.api.createFolder(name, root));
      }
      return ids as unknown as Folders;
    })().catch((e: unknown) => {
      this.folders = undefined;
      throw e;
    });
    return this.folders;
  }

  private async indexFile(): Promise<DriveFile | undefined> {
    const { root } = await this.ensureFolders();
    const files = await this.api.listFiles(root);
    return files.find((f) => f.name === INDEX_NAME);
  }

  async readIndex(): Promise<ProjectIndex> {
    const file = await this.indexFile();
    return migrateIndex(file ? await this.api.readJson(file.id) : undefined);
  }

  /**
   * Optimistic read-modify-write: the write goes ahead only if index.json still
   * has the content we read; otherwise apply `mutate` again to the new content.
   * Content, not Drive's `version`, which can change without an edit.
   */
  async updateIndex<T>(mutate: (index: ProjectIndex) => { index: ProjectIndex; result: T }): Promise<T> {
    const { root } = await this.ensureFolders();
    for (let attempt = 0; attempt < 5; attempt++) {
      const file = await this.indexFile();
      const current = migrateIndex(file ? await this.api.readJson(file.id) : undefined);
      const { index, result } = mutate(current);
      if (file && JSON.stringify(index) === JSON.stringify(current)) return result; // nothing to write
      if (!file) {
        await this.api.createJson(root, INDEX_NAME, index);
        return result;
      }
      const latest = JSON.stringify(migrateIndex(await this.api.readJson(file.id)));
      if (latest !== JSON.stringify(current)) continue;
      await this.api.updateJson(file.id, index);
      return result;
    }
    throw new IndexWriteConflictError();
  }

  async listProjectVersions(): Promise<Map<Uuid, string>> {
    const { projects } = await this.ensureFolders();
    const files = await this.api.listFiles(projects);
    this.projectFiles = new Map();
    for (const f of files) {
      const id = f.appProperties?.projectId;
      if (id) this.projectFiles.set(id, f);
    }
    const out = new Map<Uuid, string>();
    for (const [id, f] of this.projectFiles) {
      // Files written before 2026-12-13 have no updatedAt property: read it from the content.
      const stamp = f.appProperties?.updatedAt ?? migrateProject(await this.api.readJson(f.id)).updatedAt;
      out.set(id, stamp);
    }
    return out;
  }

  private async fileFor(id: Uuid): Promise<DriveFile | undefined> {
    if (!this.projectFiles.has(id)) await this.listProjectVersions();
    return this.projectFiles.get(id);
  }

  async readProjectVersioned(id: Uuid): Promise<{ project: Project; version: string } | undefined> {
    const file = await this.fileFor(id);
    if (!file) return undefined;
    const project = migrateProject(await this.api.readJson(file.id));
    return { project, version: project.updatedAt };
  }

  async readProject(id: Uuid): Promise<Project | undefined> {
    return (await this.readProjectVersioned(id))?.project;
  }

  async writeProjectVersioned(project: Project): Promise<string> {
    const { projects } = await this.ensureFolders();
    const name = `${project.number}.json`;
    const props = { projectId: project.id, updatedAt: project.updatedAt };
    const existing = await this.fileFor(project.id);
    const file = existing
      ? await this.api.updateJson(existing.id, project, existing.name === name ? undefined : name, props)
      : await this.api.createJson(projects, name, project, props);
    this.projectFiles.set(project.id, file);
    return project.updatedAt;
  }

  async writeProject(project: Project): Promise<void> {
    await this.writeProjectVersioned(project);
  }

  private async catalogFile(): Promise<DriveFile | undefined> {
    const { catalog } = await this.ensureFolders();
    return (await this.api.listFiles(catalog)).find((f) => f.name === CATALOG_NAME);
  }

  async readCatalog(): Promise<UserCatalogFile> {
    const file = await this.catalogFile();
    return file ? ((await this.api.readJson(file.id)) as UserCatalogFile) : emptyUserCatalog();
  }

  async writeCatalog(data: UserCatalogFile): Promise<void> {
    const { catalog } = await this.ensureFolders();
    const file = await this.catalogFile();
    if (file) await this.api.updateJson(file.id, data);
    else await this.api.createJson(catalog, CATALOG_NAME, data);
  }

  /** Moves the file to Drive's trash (recoverable for 30 days). */
  async removeProject(id: Uuid): Promise<void> {
    const file = await this.fileFor(id);
    if (!file) return;
    await this.api.trash(file.id);
    this.projectFiles.delete(id);
  }
}

