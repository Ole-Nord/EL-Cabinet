import type { IsoDate, Uuid } from '../model/types';

/** What the device last agreed with Drive about one project. */
export interface ProjectSyncRecord {
  /** Remote stamp right after the last upload/download (kept for diagnostics). */
  remoteVersion: string;
  /** Local project.updatedAt right after the last upload/download. */
  syncedUpdatedAt: IsoDate;
}

export interface SyncState {
  /** True once this device has synced with Drive: new projects then get draft numbers. */
  linked: boolean;
  lastSyncAt?: IsoDate;
  projects: Record<Uuid, ProjectSyncRecord>;
}

export const emptySyncState = (): SyncState => ({ linked: false, projects: {} });
