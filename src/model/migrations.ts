import { SCHEMA_VERSION, type Project, type ProjectIndex } from './types';

/**
 * A migration upgrades raw data from version `from` to `from + 1`.
 * Stage 1 has schema version 1, so the list is empty; later stages append here.
 */
type Migration = (data: Record<string, unknown>) => Record<string, unknown>;

const projectMigrations: Record<number, Migration> = {
  // 1: (d) => ({ ...d, newField: default, schemaVersion: 2 }),
};

export class SchemaTooNewError extends Error {
  constructor(public readonly found: number) {
    super(`Data schema version ${found} is newer than this app (${SCHEMA_VERSION}). Update the app.`);
  }
}

function runMigrations(
  raw: Record<string, unknown>,
  migrations: Record<number, Migration>,
): Record<string, unknown> {
  let data = { ...raw };
  let version = typeof data.schemaVersion === 'number' ? data.schemaVersion : 1;
  if (version > SCHEMA_VERSION) throw new SchemaTooNewError(version);
  while (version < SCHEMA_VERSION) {
    const step = migrations[version];
    if (!step) throw new Error(`No migration from schema version ${version}`);
    data = step(data);
    version += 1;
    data.schemaVersion = version;
  }
  data.schemaVersion = SCHEMA_VERSION;
  return data;
}

export function migrateProject(raw: unknown): Project {
  const data = runMigrations(raw as Record<string, unknown>, projectMigrations);
  // Tolerate files written before collections were added.
  for (const key of ['panels', 'groups', 'devices', 'cables', 'loadPoints', 'rooms']) {
    if (!Array.isArray(data[key])) data[key] = [];
  }
  return data as unknown as Project;
}

export function migrateIndex(raw: unknown): ProjectIndex {
  const data = runMigrations((raw ?? {}) as Record<string, unknown>, {});
  if (typeof data.counters !== 'object' || data.counters === null) data.counters = {};
  if (!Array.isArray(data.projects)) data.projects = [];
  return data as unknown as ProjectIndex;
}
