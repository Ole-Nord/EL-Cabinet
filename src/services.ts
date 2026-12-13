import { ProjectService } from './registry/projectService';
import { LocalStorageAdapter } from './storage/localAdapter';
import type { StorageAdapter } from './storage/StorageAdapter';

// Stage 1: local storage only. Stage 2 adds the Drive adapter behind the same interface.
export const storage: StorageAdapter = new LocalStorageAdapter();
export const projects = new ProjectService(storage);
