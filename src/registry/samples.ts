// Reference projects (A5) as starting points: the same data as the test fixtures,
// so the user can open and check them in the app. A copy gets its own number.
import apartment from '../../tests/fixtures/apartment.json';
import house from '../../tests/fixtures/house.json';
import type { NewProjectInput, Project } from '../model/types';

export type SampleId = 'apartment' | 'house';
export const SAMPLES: Record<SampleId, Project> = {
  apartment: apartment as unknown as Project,
  house: house as unknown as Project,
};

export function sampleInput(id: SampleId, name: string): NewProjectInput {
  const s = SAMPLES[id];
  return { name, address: '', client: '', earthingSystem: s.earthingSystem, phases: s.phases, markingProfile: s.markingProfile, prefixScheme: s.prefixScheme, docLanguage: s.docLanguage };
}

/** Copies the sample's content into a freshly created project (keeps its id and number). */
export function fillFromSample(project: Project, id: SampleId): Project {
  const s = structuredClone(SAMPLES[id]);
  return { ...project, earthResistanceOhm: s.earthResistanceOhm, settings: s.settings, panels: s.panels, groups: s.groups, devices: s.devices, cables: s.cables, loadPoints: s.loadPoints, rooms: s.rooms };
}
