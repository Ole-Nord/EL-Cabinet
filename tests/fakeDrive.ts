import type { DriveApi, DriveFile } from '../src/drive/driveApi';

interface FakeFile {
  id: string;
  name: string;
  parent: string;
  folder: boolean;
  data?: string;
  version: number;
  trashed: boolean;
  appProperties?: Record<string, string>;
  created: number;
}

/** In-memory Google Drive shared by several simulated devices. */
export class FakeDrive implements DriveApi {
  files = new Map<string, FakeFile>();
  private seq = 0;
  calls = 0;
  /** Called before every update, to simulate another device writing in between. */
  beforeUpdate?: (id: string) => void;

  private meta(f: FakeFile): DriveFile {
    return { id: f.id, name: f.name, version: String(f.version), ...(f.appProperties ? { appProperties: { ...f.appProperties } } : {}) };
  }
  private get(id: string): FakeFile {
    const f = this.files.get(id);
    if (!f) throw new Error(`404 ${id}`);
    return f;
  }
  private add(f: Omit<FakeFile, 'id' | 'version' | 'trashed' | 'created'>): FakeFile {
    this.seq += 1;
    const file: FakeFile = { ...f, id: `f${this.seq}`, version: 1, trashed: false, created: this.seq };
    this.files.set(file.id, file);
    return file;
  }

  async findFolder(name: string, parentId: string) {
    this.calls++;
    const found = [...this.files.values()]
      .filter((f) => f.folder && !f.trashed && f.name === name && f.parent === parentId)
      .sort((a, b) => a.created - b.created);
    return found[0]?.id ?? null;
  }
  async createFolder(name: string, parentId: string) {
    this.calls++;
    return this.add({ name, parent: parentId, folder: true }).id;
  }
  async listFiles(parentId: string) {
    this.calls++;
    return [...this.files.values()].filter((f) => f.parent === parentId && !f.trashed && !f.folder).map((f) => this.meta(f));
  }
  async getFile(id: string) {
    this.calls++;
    return this.meta(this.get(id));
  }
  async readJson(id: string) {
    this.calls++;
    return JSON.parse(this.get(id).data ?? 'null') as unknown;
  }
  async createJson(parentId: string, name: string, data: unknown, appProperties?: Record<string, string>) {
    this.calls++;
    return this.meta(this.add({ name, parent: parentId, folder: false, data: JSON.stringify(data), ...(appProperties ? { appProperties } : {}) }));
  }
  async updateJson(id: string, data: unknown, name?: string, appProperties?: Record<string, string>) {
    this.calls++;
    this.beforeUpdate?.(id);
    const f = this.get(id);
    f.data = JSON.stringify(data);
    if (name) f.name = name;
    if (appProperties) f.appProperties = { ...f.appProperties, ...appProperties };
    f.version += 1;
    return this.meta(f);
  }
  async trash(id: string) {
    this.calls++;
    const f = this.get(id);
    f.trashed = true;
    f.version += 1;
  }

  /** Simulates Drive bumping `version` without any content change. */
  bumpAllVersions() {
    for (const f of this.files.values()) f.version += 3;
  }

  // helpers for assertions
  pathOf(id: string): string {
    const f = this.get(id);
    return f.parent === 'root' ? `/${f.name}` : `${this.pathOf(f.parent)}/${f.name}`;
  }
  livePaths(): string[] {
    return [...this.files.values()].filter((f) => !f.trashed).map((f) => this.pathOf(f.id)).sort();
  }
  jsonAt(path: string): unknown {
    const f = [...this.files.values()].find((x) => !x.trashed && this.pathOf(x.id) === path);
    return f ? (JSON.parse(f.data ?? 'null') as unknown) : undefined;
  }
}
