import { GOOGLE_CLIENT_ID } from './config';
import { HttpDriveApi } from './drive/driveApi';
import { GoogleAuth } from './drive/googleAuth';
import { ProjectService } from './registry/projectService';
import { DriveStorageAdapter } from './storage/driveAdapter';
import { LocalStorageAdapter } from './storage/localAdapter';
import { SyncEngine } from './sync/syncEngine';

// The app works on the local copy; Drive is synced in the background (stage 2).
export const local = new LocalStorageAdapter();
export const auth = new GoogleAuth(GOOGLE_CLIENT_ID);
export const drive = new DriveStorageAdapter(new HttpDriveApi(() => auth.getToken(), () => auth.markExpired()));
export const syncEngine = new SyncEngine(local, drive);
export const projects = new ProjectService(local, {
  useDraftNumbers: async () => (await local.readSyncState()).linked,
});
