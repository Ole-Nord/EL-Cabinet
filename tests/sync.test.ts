import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { NewProjectInput, ProjectIndex } from '../src/model/types';
import { ProjectService } from '../src/registry/projectService';
import { DriveStorageAdapter } from '../src/storage/driveAdapter';
import { LocalStorageAdapter } from '../src/storage/localAdapter';
import { SyncEngine } from '../src/sync/syncEngine';
import { FakeDrive } from './fakeDrive';

const input = (name: string): NewProjectInput => ({
  name,
  address: '',
  client: '',
  earthingSystem: 'TT',
  phases: 3,
  markingProfile: 'gost',
  prefixScheme: 'panelNumber',
  docLanguage: 'ru',
});

let seq = 0;
let clock: Date;
let drive: FakeDrive;

/** One simulated device (PC or phone): own IndexedDB, shared Drive. */
function device() {
  seq += 1;
  const local = new LocalStorageAdapter(`sync-db-${seq}`);
  const remote = new DriveStorageAdapter(drive);
  const engine = new SyncEngine(local, remote, () => clock);
  const service = new ProjectService(local, {
    now: () => clock,
    useDraftNumbers: async () => (await local.readSyncState()).linked,
  });
  return { local, remote, engine, service };
}

const tick = (minutes = 1) => {
  clock = new Date(clock.getTime() + minutes * 60_000);
};

beforeEach(() => {
  clock = new Date('2026-12-13T10:00:00');
  drive = new FakeDrive();
});

describe('Drive layout', () => {
  it('creates /PanelDesigner/ with index.json and projects/<number>.json', async () => {
    const pc = device();
    const p = await pc.service.create(input('Flat'));
    await pc.engine.run();
    expect(drive.livePaths()).toEqual([
      '/PanelDesigner',
      '/PanelDesigner/assets',
      '/PanelDesigner/catalog',
      '/PanelDesigner/index.json',
      '/PanelDesigner/projects',
      `/PanelDesigner/projects/${p.number}.json`,
    ]);
    const index = drive.jsonAt('/PanelDesigner/index.json') as ProjectIndex;
    expect(index.projects.map((e) => e.number)).toEqual(['2026-001']);
  });
});

describe('PC → phone', () => {
  it('a project created on the PC opens on the phone', async () => {
    const pc = device();
    const phone = device();
    const p = await pc.service.create(input('House'));
    await pc.engine.run();
    const r = await phone.engine.run();
    expect(r.downloaded).toBe(1);
    expect((await phone.service.open(p.id))?.name).toBe('House');
    expect((await phone.service.list()).map((e) => e.number)).toEqual(['2026-001']);
  });

  it('edits travel both ways', async () => {
    const pc = device();
    const phone = device();
    const p = await pc.service.create(input('House'));
    await pc.engine.run();
    await phone.engine.run();
    tick();
    await phone.service.update(p.id, { address: 'Riga' });
    expect((await phone.engine.run()).uploaded).toBe(1);
    expect((await pc.engine.run()).downloaded).toBe(1);
    expect((await pc.service.open(p.id))?.address).toBe('Riga');
    // nothing changed: nothing moves
    const idle = await pc.engine.run();
    expect([idle.uploaded, idle.downloaded]).toEqual([0, 0]);
  });
});

describe('numbers after linking', () => {
  it('a project created after linking is a draft until sync gives a permanent number', async () => {
    const pc = device();
    await pc.engine.run(); // link
    const p = await pc.service.create(input('Offline flat'));
    expect(p.number).toBe('DRAFT-001');
    const r = await pc.engine.run();
    expect(r.renumbered).toEqual([]); // drafts are not reported as renumbered
    expect((await pc.service.open(p.id))?.number).toBe('2026-001');
    expect((await pc.service.list()).map((e) => e.number)).toEqual(['2026-001']);
  });

  it('drafts made offline on two devices get different permanent numbers', async () => {
    const pc = device();
    const phone = device();
    await pc.engine.run();
    await phone.engine.run();
    const a = await pc.service.create(input('A'));
    const b = await phone.service.create(input('B'));
    expect(a.number).toBe('DRAFT-001');
    expect(b.number).toBe('DRAFT-001');
    await pc.engine.run();
    await phone.engine.run();
    await pc.engine.run();
    const numbers = (await pc.service.list()).map((e) => e.number).sort();
    expect(numbers).toEqual(['2026-001', '2026-002']);
  });

  it('keeps numbers issued before linking when free, renumbers collisions', async () => {
    const pc = device();
    const phone = device();
    const p1 = await pc.service.create(input('PC project')); // 2026-001 locally
    const ph1 = await phone.service.create(input('Phone project')); // also 2026-001 locally
    expect([p1.number, ph1.number]).toEqual(['2026-001', '2026-001']);
    await pc.engine.run();
    const r = await phone.engine.run();
    expect(r.renumbered).toEqual([{ id: ph1.id, name: 'Phone project', from: '2026-001', to: '2026-002' }]);
    expect((await phone.service.open(ph1.id))?.number).toBe('2026-002');
    expect((await phone.service.list()).map((e) => e.number)).toEqual(['2026-002', '2026-001']);
  });

  it('numbers deleted before linking stay reserved on Drive', async () => {
    const pc = device();
    await pc.service.create(input('A'));
    const b = await pc.service.create(input('B'));
    await pc.service.delete(b.id); // 2026-002 deleted locally, never synced
    await pc.engine.run();
    const c = await pc.service.create(input('C'));
    await pc.engine.run();
    expect((await pc.service.open(c.id))?.number).toBe('2026-003');
  });

  it('never reuses numbers deleted on another device', async () => {
    const pc = device();
    const phone = device();
    await pc.service.create(input('A'));
    const b = await pc.service.create(input('B'));
    await pc.engine.run();
    await phone.engine.run();
    await phone.service.delete(b.id);
    expect((await phone.engine.run()).deletedRemotely).toBe(1);
    expect((await pc.engine.run()).deletedLocally).toBe(1);
    expect(await pc.service.open(b.id)).toBeUndefined();
    const c = await pc.service.create(input('C'));
    await pc.engine.run();
    expect((await pc.service.open(c.id))?.number).toBe('2026-003');
    expect(drive.livePaths()).not.toContain('/PanelDesigner/projects/2026-002.json');
  });
});

describe('conflicts', () => {
  it('a project changed on both devices is reported, not overwritten', async () => {
    const pc = device();
    const phone = device();
    const p = await pc.service.create(input('House'));
    await pc.engine.run();
    await phone.engine.run();
    tick();
    await pc.service.update(p.id, { client: 'PC client' });
    tick();
    await phone.service.update(p.id, { client: 'Phone client' });
    await pc.engine.run(); // PC uploads first
    const r = await phone.engine.run();
    expect(r.conflicts).toHaveLength(1);
    const conflict = r.conflicts[0]!;
    expect(conflict.local.client).toBe('Phone client');
    expect(conflict.remote.client).toBe('PC client');
    expect((await phone.service.open(p.id))?.client).toBe('Phone client'); // untouched
  });

  it('keep local: the phone version wins everywhere', async () => {
    const pc = device();
    const phone = device();
    const p = await pc.service.create(input('House'));
    await pc.engine.run();
    await phone.engine.run();
    tick();
    await pc.service.update(p.id, { client: 'PC' });
    tick();
    await phone.service.update(p.id, { client: 'Phone' });
    await pc.engine.run();
    const conflict = (await phone.engine.run()).conflicts[0]!;
    await phone.engine.resolve(conflict, 'local');
    expect((await phone.engine.run()).conflicts).toEqual([]);
    await pc.engine.run();
    expect((await pc.service.open(p.id))?.client).toBe('Phone');
  });

  it('keep remote: the Drive version replaces the local one', async () => {
    const pc = device();
    const phone = device();
    const p = await pc.service.create(input('House'));
    await pc.engine.run();
    await phone.engine.run();
    tick();
    await pc.service.update(p.id, { client: 'PC' });
    tick();
    await phone.service.update(p.id, { client: 'Phone' });
    await pc.engine.run();
    const conflict = (await phone.engine.run()).conflicts[0]!;
    await phone.engine.resolve(conflict, 'remote');
    expect((await phone.service.open(p.id))?.client).toBe('PC');
    const again = await phone.engine.run();
    expect([again.conflicts.length, again.uploaded, again.downloaded]).toEqual([0, 0, 0]);
  });
});

describe('DriveStorageAdapter.updateIndex', () => {
  it('retries when index.json changes between read and write', async () => {
    const pc = device();
    await pc.engine.run(); // creates index.json
    // another device bumps the index between our read and our write
    let reads = 0;
    const original = drive.readJson.bind(drive);
    drive.readJson = async (id: string) => {
      reads += 1;
      if (reads === 2) {
        drive.readJson = original;
        const other = new DriveStorageAdapter(drive);
        await other.updateIndex((idx) => ({ index: { ...idx, counters: { ...idx.counters, '2026': 5 } }, result: undefined }));
      }
      return original(id);
    };
    const n = await pc.remote.updateIndex((idx) => ({
      index: { ...idx, counters: { ...idx.counters, '2026': (idx.counters['2026'] ?? 0) + 1 } },
      result: (idx.counters['2026'] ?? 0) + 1,
    }));
    expect(n).toBe(6); // re-applied on top of the other device's write
  });
});

describe('Drive version changes without edits (bug from the field, 2026-12-13)', () => {
  it('one device: create, sync, Drive bumps versions, edit, sync → upload, no conflict', async () => {
    const phone = device();
    await phone.engine.run(); // linked
    const p = await phone.service.create(input('Новый'));
    await phone.engine.run(); // draft → 2026-001 uploaded
    drive.bumpAllVersions(); // Drive post-processing changes `version`
    tick();
    await phone.service.update(p.id, { address: 'Rīga' });
    const r = await phone.engine.run();
    expect(r.conflicts).toEqual([]);
    expect(r.uploaded).toBe(1);
  });

  it('two devices: version bumps alone are not a remote change', async () => {
    const pc = device();
    const phone = device();
    const p = await pc.service.create(input('House'));
    await pc.engine.run();
    await phone.engine.run();
    drive.bumpAllVersions();
    tick();
    await phone.service.update(p.id, { client: 'X' });
    const r = await phone.engine.run();
    expect([r.conflicts.length, r.uploaded, r.downloaded]).toEqual([0, 1, 0]);
    const idle = await pc.engine.run();
    expect(idle.downloaded).toBe(1);
    expect(idle.conflicts).toEqual([]);
  });

  it('index.json writes are not blocked by version bumps', async () => {
    const pc = device();
    await pc.engine.run();
    drive.bumpAllVersions();
    await pc.service.create(input('A'));
    await expect(pc.engine.run()).resolves.toBeDefined();
  });
});

describe('upgrade from the first stage-2 build', () => {
  it('files without updatedAt property and old version-based records do not raise conflicts', async () => {
    const phone = device();
    const p = await phone.service.create(input('Old'));
    await phone.engine.run();
    // simulate the old build: no updatedAt property on the file, record holds a Drive version
    for (const f of drive.files.values()) if (f.appProperties?.updatedAt) delete f.appProperties.updatedAt;
    const st = await phone.local.readSyncState();
    st.projects[p.id] = { remoteVersion: '1', syncedUpdatedAt: st.projects[p.id]!.syncedUpdatedAt };
    await phone.local.writeSyncState(st);
    drive.bumpAllVersions();
    tick();
    await phone.service.update(p.id, { client: 'Y' });
    const r = await phone.engine.run();
    expect([r.conflicts.length, r.uploaded]).toEqual([0, 1]);
  });
});

describe('user catalog sync', () => {
  it('a catalog item added on the PC reaches the phone', async () => {
    const pc = device();
    const phone = device();
    await pc.local.writeCatalog({ schemaVersion: 1, updatedAt: clock.toISOString(), items: [] });
    const { BASE_CATALOG } = await import('../src/catalog/baseCatalog');
    await pc.local.writeCatalog({ schemaVersion: 1, updatedAt: '2026-12-13T10:05:00.000Z', items: [{ ...BASE_CATALOG[0]!, article: 'X1', user: true }] });
    await pc.engine.run();
    const r = await phone.engine.run();
    expect(r.catalogDownloaded).toBe(true);
    expect((await phone.local.readCatalog()).items[0]?.article).toBe('X1');
  });
});
