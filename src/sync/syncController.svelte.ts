import { AuthRequiredError } from '../drive/driveApi';
import type { AuthStatus } from '../drive/googleAuth';
import { auth, local, syncEngine } from '../services';
import type { Conflict, Renumbered } from './syncEngine';

const DEBOUNCE_MS = 1500;
const PERIOD_MS = 5 * 60_000;

export const sync = $state({
  auth: auth.status as AuthStatus,
  online: navigator.onLine,
  running: false,
  lastSyncAt: '' as string,
  error: '' as string,
  conflicts: [] as Conflict[],
  renumbered: [] as Renumbered[],
  /** Bumped after each sync that changed local data; the UI reloads lists. */
  revision: 0,
});

let timer: ReturnType<typeof setTimeout> | undefined;
let again = false;

export async function syncNow(): Promise<void> {
  if (sync.auth !== 'signedIn' || !sync.online) return;
  if (sync.running) {
    again = true;
    return;
  }
  sync.running = true;
  sync.error = '';
  try {
    const r = await syncEngine.run();
    sync.conflicts = r.conflicts;
    if (r.renumbered.length) sync.renumbered = [...sync.renumbered, ...r.renumbered];
    sync.lastSyncAt = (await local.readSyncState()).lastSyncAt ?? '';
    sync.revision += 1;
  } catch (e) {
    if (e instanceof AuthRequiredError) auth.markExpired();
    else sync.error = e instanceof Error ? e.message : String(e);
  } finally {
    sync.running = false;
  }
  if (again) {
    again = false;
    void syncNow();
  }
}

/** Call after any local change; syncs shortly after the last one. */
export function scheduleSync(): void {
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), DEBOUNCE_MS);
}

export async function signIn(): Promise<void> {
  sync.error = '';
  try {
    await auth.signIn();
    await syncNow();
  } catch (e) {
    sync.error = e instanceof Error ? e.message : String(e);
  }
}

export function signOut(): void {
  auth.signOut();
}

export async function resolveConflict(conflict: Conflict, keep: 'local' | 'remote'): Promise<void> {
  // Plain copy: IndexedDB cannot store Svelte state proxies.
  await syncEngine.resolve($state.snapshot(conflict) as Conflict, keep);
  sync.conflicts = sync.conflicts.filter((c) => c.id !== conflict.id);
  sync.revision += 1;
  scheduleSync();
}

export function startSync(): () => void {
  const offAuth = auth.onChange((s) => {
    sync.auth = s;
    if (s === 'signedIn') scheduleSync();
  });
  const online = () => {
    sync.online = true;
    scheduleSync();
  };
  const offline = () => (sync.online = false);
  const visible = () => document.visibilityState === 'visible' && scheduleSync();
  window.addEventListener('online', online);
  window.addEventListener('offline', offline);
  document.addEventListener('visibilitychange', visible);
  const period = setInterval(() => void syncNow(), PERIOD_MS);
  void local.readSyncState().then((s) => (sync.lastSyncAt = s.lastSyncAt ?? ''));
  // A token that expired while the app was closed: try a quiet renewal once.
  if (sync.auth === 'expired' && sync.online) void auth.silentRefresh();
  void syncNow();
  return () => {
    offAuth();
    window.removeEventListener('online', online);
    window.removeEventListener('offline', offline);
    document.removeEventListener('visibilitychange', visible);
    clearInterval(period);
  };
}
