import {
  SCHEMA_VERSION,
  type IndexEntry,
  type NewProjectInput,
  type Project,
  type Uuid,
} from '../model/types';
import { defaultPanel, defaultSettings } from '../model/defaults';
import type { StorageAdapter } from '../storage/StorageAdapter';
import { activeEntries, allocateDraftNumber, allocateProjectNumber } from './numbering';

export class NumberConflictError extends Error {}

export interface ServiceOptions {
  now?: () => Date;
  newId?: () => Uuid;
  /** Stage 2: once Drive is linked, new projects get a draft number until sync. */
  useDraftNumbers?: () => Promise<boolean>;
}

/** Project fields editable from the project card. */
export type ProjectPatch = Partial<Pick<Project, 'name' | 'address' | 'client'>>;

export class ProjectService {
  private now: () => Date;
  private newId: () => Uuid;
  private useDraftNumbers: () => Promise<boolean>;

  constructor(
    private storage: StorageAdapter,
    opts: ServiceOptions = {},
  ) {
    this.now = opts.now ?? (() => new Date());
    this.newId = opts.newId ?? (() => crypto.randomUUID());
    this.useDraftNumbers = opts.useDraftNumbers ?? (async () => false);
  }

  async list(): Promise<IndexEntry[]> {
    return activeEntries(await this.storage.readIndex());
  }

  /**
   * B3: read index.json, advance the counter, write it, re-read and check
   * that the number belongs to this project only.
   */
  async create(input: NewProjectInput): Promise<Project> {
    const now = this.now();
    const stamp = now.toISOString();
    const id = this.newId();
    const draft = await this.useDraftNumbers();

    const number = await this.storage.updateIndex((index) => {
      const allocated = draft ? allocateDraftNumber(index) : allocateProjectNumber(index, now);
      const entry: IndexEntry = { id, number: allocated.number, name: input.name, createdAt: stamp, updatedAt: stamp };
      return {
        index: { ...allocated.index, projects: [...allocated.index.projects, entry] },
        result: allocated.number,
      };
    });

    const check = await this.storage.readIndex();
    const owners = check.projects.filter((p) => p.number === number);
    if (owners.length !== 1 || owners[0]?.id !== id) {
      throw new NumberConflictError(`Project number ${number} is not unique`);
    }

    const project: Project = {
      id,
      number,
      ...input,
      createdAt: stamp,
      updatedAt: stamp,
      schemaVersion: SCHEMA_VERSION,
      settings: defaultSettings(),
      panels: [defaultPanel()],
      groups: [],
      devices: [],
      cables: [],
      loadPoints: [],
      rooms: [],
    };
    await this.storage.writeProject(project);
    return project;
  }

  async open(id: Uuid): Promise<Project | undefined> {
    return this.storage.readProject(id);
  }

  /** Saves edited card fields; bumps updatedAt so sync uploads the change. */
  async update(id: Uuid, patch: ProjectPatch): Promise<Project | undefined> {
    const project = await this.storage.readProject(id);
    if (!project) return undefined;
    const stamp = this.now().toISOString();
    const next: Project = { ...project, ...patch, updatedAt: stamp };
    await this.storage.writeProject(next);
    await this.storage.updateIndex((index) => ({
      index: {
        ...index,
        projects: index.projects.map((p) => (p.id === id ? { ...p, name: next.name, updatedAt: stamp } : p)),
      },
      result: undefined,
    }));
    return next;
  }

  /** Saves the whole project (editor); bumps updatedAt and the registry entry. Returns the saved copy. */
  async save(project: Project): Promise<Project> {
    const stamp = this.now().toISOString();
    const next: Project = { ...project, updatedAt: stamp };
    await this.storage.writeProject(next);
    await this.storage.updateIndex((index) => ({
      index: {
        ...index,
        projects: index.projects.map((p) => (p.id === project.id ? { ...p, name: next.name, updatedAt: stamp } : p)),
      },
      result: undefined,
    }));
    return next;
  }

  /** Marks the project deleted in the registry (number stays reserved) and removes its file. */
  async delete(id: Uuid): Promise<void> {
    const stamp = this.now().toISOString();
    await this.storage.updateIndex((index) => ({
      index: {
        ...index,
        projects: index.projects.map((p) => (p.id === id ? { ...p, deletedAt: stamp, updatedAt: stamp } : p)),
      },
      result: undefined,
    }));
    await this.storage.removeProject(id);
  }
}
