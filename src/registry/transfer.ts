// Project export / import as JSON (B11 "Проект целиком"). An imported project
// gets a new number from the registry like any new project (B3: numbers are
// never assigned by hand), its content is copied from the file.
import { migrateProject } from '../model/migrations';
import type { NewProjectInput, Project } from '../model/types';

export function projectToJson(project: Project): string {
  return JSON.stringify(project, null, 2);
}

/** Parses and upgrades a project file; throws on anything that is not a project. */
export function parseProjectJson(text: string): Project {
  const raw: unknown = JSON.parse(text);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('not a project');
  const r = raw as Record<string, unknown>;
  if (typeof r.name !== 'string' || !Array.isArray(r.panels)) throw new Error('not a project');
  return migrateProject(raw);
}

export function inputFrom(source: Project, name = source.name): NewProjectInput {
  return {
    name,
    address: source.address ?? '',
    client: source.client ?? '',
    earthingSystem: source.earthingSystem,
    phases: source.phases,
    markingProfile: source.markingProfile,
    prefixScheme: source.prefixScheme,
    docLanguage: source.docLanguage,
  };
}

/** Copies the content of `source` into a freshly created project (keeps its id and number). */
export function fillFrom(project: Project, source: Project): Project {
  const s = structuredClone(source);
  return {
    ...project,
    ...(s.earthResistanceOhm !== undefined ? { earthResistanceOhm: s.earthResistanceOhm } : {}),
    settings: s.settings,
    panels: s.panels,
    groups: s.groups,
    devices: s.devices,
    cables: s.cables,
    loadPoints: s.loadPoints,
    rooms: s.rooms,
  };
}
