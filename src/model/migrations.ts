import { defaultPanel, defaultSettings } from './defaults';
import { INDEX_SCHEMA_VERSION, SCHEMA_VERSION, type Project, type ProjectIndex } from './types';

/**
 * A migration upgrades raw data from version `from` to `from + 1`.
 * Stage 1 has schema version 1, so the list is empty; later stages append here.
 */
type Migration = (data: Record<string, unknown>) => Record<string, unknown>;

const projectMigrations: Record<number, Migration> = {
  // 1 → 2 (stage 3): project settings, group purpose, panel 1 for single-panel projects.
  1: (d) => {
    const groups = Array.isArray(d.groups) ? (d.groups as Record<string, unknown>[]) : [];
    const panels = Array.isArray(d.panels) ? d.panels : [];
    return {
      ...d,
      settings: d.settings ?? defaultSettings(),
      groups: groups.map((g) => ({ purpose: 'other', protectionIds: [], ...g })),
      panels: panels.length ? panels : [defaultPanel()],
    };
  },
};

export class SchemaTooNewError extends Error {
  constructor(
    public readonly found: number,
    supported: number,
  ) {
    super(`Data schema version ${found} is newer than this app (${supported}). Update the app.`);
  }
}

function runMigrations(
  raw: Record<string, unknown>,
  migrations: Record<number, Migration>,
  target: number,
): Record<string, unknown> {
  let data = { ...raw };
  let version = typeof data.schemaVersion === 'number' ? data.schemaVersion : 1;
  if (version > target) throw new SchemaTooNewError(version, target);
  while (version < target) {
    const step = migrations[version];
    if (!step) throw new Error(`No migration from schema version ${version}`);
    data = step(data);
    version += 1;
    data.schemaVersion = version;
  }
  data.schemaVersion = target;
  return data;
}

export function migrateProject(raw: unknown): Project {
  const data = runMigrations(raw as Record<string, unknown>, projectMigrations, SCHEMA_VERSION);
  // Tolerate files written before collections were added.
  for (const key of ['panels', 'groups', 'devices', 'cables', 'loadPoints', 'rooms']) {
    if (!Array.isArray(data[key])) data[key] = [];
  }
  if (!data.settings) data.settings = defaultSettings();
  if ((data.panels as unknown[]).length === 0) data.panels = [defaultPanel()];
  return data as unknown as Project;
}

export function migrateIndex(raw: unknown): ProjectIndex {
  const data = runMigrations((raw ?? {}) as Record<string, unknown>, {}, INDEX_SCHEMA_VERSION);
  if (typeof data.counters !== 'object' || data.counters === null) data.counters = {};
  if (!Array.isArray(data.projects)) data.projects = [];
  return data as unknown as ProjectIndex;
}
