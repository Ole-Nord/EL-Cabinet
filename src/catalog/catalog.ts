import { BASE_CATALOG } from './baseCatalog';
import type { CatalogItem, UserCatalogFile } from './types';

/** Base items, replaced by user items with the same id, plus new user items. */
export function mergeCatalog(user: CatalogItem[], base: CatalogItem[] = BASE_CATALOG): CatalogItem[] {
  const byId = new Map(base.map((i) => [i.id, i]));
  for (const u of user) byId.set(u.id, { ...u, user: true });
  return [...byId.values()];
}

export const emptyUserCatalog = (): UserCatalogFile => ({ schemaVersion: 1, updatedAt: '', items: [] });

export function upsertUserItem(file: UserCatalogFile, item: CatalogItem, now: Date): UserCatalogFile {
  const items = file.items.filter((i) => i.id !== item.id);
  return { ...file, updatedAt: now.toISOString(), items: [...items, { ...item, user: true }] };
}

export function removeUserItem(file: UserCatalogFile, id: string, now: Date): UserCatalogFile {
  return { ...file, updatedAt: now.toISOString(), items: file.items.filter((i) => i.id !== id) };
}

export function findItem(catalog: CatalogItem[], id: string | undefined): CatalogItem | undefined {
  return id ? catalog.find((i) => i.id === id) : undefined;
}
