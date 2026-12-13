import type { DeviceParams, FunctionClass, Lang } from '../model/types';

export type Series = 'Resi9' | 'Easy9' | 'Acti9';
export const SERIES: readonly Series[] = ['Resi9', 'Easy9', 'Acti9'];

/** Catalog item (B4). Articles are never guessed: unknown = '' and verified=false. */
export interface CatalogItem {
  /** Stable id inside the app (not a Schneider article). */
  id: string;
  /** Schneider article; empty until checked against se.com. */
  article: string;
  series: Series;
  functionClass: FunctionClass;
  params: DeviceParams;
  /** Enclosures only: rows × modules per row. */
  enclosure?: { rows: number; modulesPerRow: number };
  names: Record<Lang, string>;
  datasheetUrl: string;
  verified: boolean;
  verifiedAt?: string;
  /** Where the data comes from: 'memory' for the starter set, or a URL / note. */
  source: string;
  svgFront?: string;
  /** Added by the user (form or CSV), stored in catalog/catalog.json. */
  user?: boolean;
}

/** catalog/catalog.json: user items and overrides of base items. */
export interface UserCatalogFile {
  schemaVersion: 1;
  updatedAt: string;
  items: CatalogItem[];
}
