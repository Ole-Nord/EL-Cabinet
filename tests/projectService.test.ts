import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrateProject, SchemaTooNewError } from '../src/model/migrations';
import type { NewProjectInput } from '../src/model/types';
import { ProjectService } from '../src/registry/projectService';
import { LocalStorageAdapter } from '../src/storage/localAdapter';

const input = (name: string): NewProjectInput => ({
  name,
  address: '',
  client: '',
  earthingSystem: 'TN-C-S',
  phases: 1,
  markingProfile: 'gost',
  prefixScheme: 'none',
  docLanguage: 'ru',
});

let dbSeq = 0;
let clock: Date;
let storage: LocalStorageAdapter;
let service: ProjectService;

beforeEach(() => {
  dbSeq += 1;
  clock = new Date('2026-12-13T10:00:00');
  storage = new LocalStorageAdapter(`test-db-${dbSeq}`);
  service = new ProjectService(storage, { now: () => clock });
});

describe('ProjectService with IndexedDB', () => {
  it('creates projects with consecutive numbers and stores them', async () => {
    const a = await service.create(input('A'));
    const b = await service.create(input('B'));
    expect([a.number, b.number]).toEqual(['2026-001', '2026-002']);
    expect((await service.open(a.id))?.name).toBe('A');
    expect((await service.list()).map((e) => e.number)).toEqual(['2026-002', '2026-001']);
  });

  it('keeps deleted numbers reserved', async () => {
    await service.create(input('A'));
    const b = await service.create(input('B'));
    await service.delete(b.id);
    expect(await service.open(b.id)).toBeUndefined();
    expect((await service.list()).map((e) => e.number)).toEqual(['2026-001']);
    const c = await service.create(input('C'));
    expect(c.number).toBe('2026-003');
  });

  it('starts a new sequence after New Year', async () => {
    await service.create(input('A'));
    clock = new Date('2027-01-01T09:00:00');
    expect((await service.create(input('B'))).number).toBe('2027-001');
  });

  it('gives unique numbers to parallel creates', async () => {
    const created = await Promise.all(Array.from({ length: 20 }, (_, i) => service.create(input(`P${i}`))));
    const numbers = new Set(created.map((p) => p.number));
    expect(numbers.size).toBe(20);
  });

  it('survives reopening the database (persistence)', async () => {
    await service.create(input('A'));
    const again = new ProjectService(new LocalStorageAdapter(`test-db-${dbSeq}`), { now: () => clock });
    expect((await again.create(input('B'))).number).toBe('2026-002');
  });
});

describe('migrations', () => {
  it('fills missing collections on old files', () => {
    const p = migrateProject({ id: 'x', number: '2026-001', schemaVersion: 1 });
    expect(p.panels).toHaveLength(1);
    expect(p.loadPoints).toEqual([]);
  });
  it('refuses files from a newer app version', () => {
    expect(() => migrateProject({ schemaVersion: 999 })).toThrow(SchemaTooNewError);
  });
});

describe('two app instances (two tabs) on one database', () => {
  it('never issue the same number', async () => {
    const name = `test-db-shared-${Date.now()}`;
    const s1 = new ProjectService(new LocalStorageAdapter(name), { now: () => clock });
    const s2 = new ProjectService(new LocalStorageAdapter(name), { now: () => clock });
    const created = await Promise.all(
      Array.from({ length: 10 }, (_, i) => (i % 2 ? s1 : s2).create(input(`P${i}`))),
    );
    expect(new Set(created.map((p) => p.number)).size).toBe(10);
  });
});

describe('migration 1 → 2 (stage 3)', () => {
  it('adds settings, panel 1 and group purpose to stage 1–2 files', () => {
    const p = migrateProject({ id: 'x', number: '2026-001', schemaVersion: 1, panels: [], groups: [{ groupNo: 1, name: 'g' }] });
    expect(p.schemaVersion).toBe(2);
    expect(p.panels).toEqual([{ panelNo: 1, name: 'Щит 1', role: 'main' }]);
    expect(p.settings.cableTable[0]).toEqual({ sectionMm2: 1.5, maxBreakerA: 10 });
    expect(p.groups[0]?.purpose).toBe('other');
  });
});
