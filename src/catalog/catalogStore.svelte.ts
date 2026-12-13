import { local } from '../services';
import { BASE_CATALOG } from './baseCatalog';
import { emptyUserCatalog, mergeCatalog, removeUserItem, upsertUserItem } from './catalog';
import { csvToCatalog, type CsvImportResult } from './csv';
import type { CatalogItem, UserCatalogFile } from './types';

export const catalog = $state({
  user: emptyUserCatalog() as UserCatalogFile,
  items: BASE_CATALOG as CatalogItem[],
});

export async function loadCatalog(): Promise<void> {
  catalog.user = await local.readCatalog();
  catalog.items = mergeCatalog(catalog.user.items);
}

async function store(file: UserCatalogFile) {
  await local.writeCatalog(file);
  catalog.user = file;
  catalog.items = mergeCatalog(file.items);
}

export async function saveItem(item: CatalogItem): Promise<void> {
  await store(upsertUserItem($state.snapshot(catalog.user) as UserCatalogFile, item, new Date()));
}

/** Removes a user item, or a user override of a base item (the base item comes back). */
export async function removeItem(id: string): Promise<void> {
  await store(removeUserItem($state.snapshot(catalog.user) as UserCatalogFile, id, new Date()));
}

export async function importCsv(text: string): Promise<CsvImportResult> {
  const result = csvToCatalog(text);
  let file = $state.snapshot(catalog.user) as UserCatalogFile;
  const now = new Date();
  for (const item of result.items) file = upsertUserItem(file, item, now);
  if (result.items.length) await store(file);
  return result;
}
