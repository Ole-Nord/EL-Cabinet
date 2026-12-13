// Reference projects (A5) as starting points: the same data as the test fixtures,
// so the user can open and check them in the app. A copy gets its own number.
import apartment from '../../tests/fixtures/apartment.json';
import house from '../../tests/fixtures/house.json';
import type { NewProjectInput, Project } from '../model/types';
import { fillFrom, inputFrom } from './transfer';

export type SampleId = 'apartment' | 'house';
export const SAMPLES: Record<SampleId, Project> = {
  apartment: apartment as unknown as Project,
  house: house as unknown as Project,
};

export function sampleInput(id: SampleId, name: string): NewProjectInput {
  return inputFrom(SAMPLES[id], name);
}

/** Copies the sample's content into a freshly created project (keeps its id and number). */
export function fillFromSample(project: Project, id: SampleId): Project {
  return fillFrom(project, SAMPLES[id]);
}
