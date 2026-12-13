// Data model, see CLAUDE.md section B3.
// Stage 1 creates only the project shell; panels, groups, devices etc. are
// typed now so later stages extend data instead of reshaping it.

export const SCHEMA_VERSION = 1;

export type Uuid = string;
/** ISO 8601 timestamp. */
export type IsoDate = string;

export type EarthingSystem = 'TN-S' | 'TN-C-S' | 'TT';
export type Phases = 1 | 3;
export type MarkingProfile = 'gost' | 'iec' | 'custom';
/** B7 prefix options: none (QF1), panel number (1QF1), IEC style (+ЩР3-QF1). */
export type PrefixScheme = 'none' | 'panelNumber' | 'iec';
export type Lang = 'ru' | 'en' | 'lv';

export type PanelRole = 'input' | 'main' | 'distribution';
export type GroupPhase = 'L1' | 'L2' | 'L3' | '3ph';

export interface Panel {
  panelNo: number;
  name: string;
  role: PanelRole;
  room?: string;
  enclosureRef?: string;
  parentPanelNo?: number;
  feederCableId?: Uuid;
}

export interface Group {
  panelNo: number;
  groupNo: number;
  name: string;
  phase: GroupPhase;
  loadKW?: number;
  cosPhi?: number;
  protectionIds: Uuid[];
  cableId?: Uuid;
}

export interface Device {
  id: Uuid;
  panelNo: number;
  catalogRef?: string;
  functionClass: string;
  /** Computed from functionClass + marking profile; stored only when pinned. */
  designation?: string;
  designationPinned?: boolean;
  rail?: number;
  slot?: number;
  overrides?: Record<string, string | number | boolean>;
}

export interface Cable {
  id: Uuid;
  designation?: string;
  type: string;
  cores: number;
  sectionMm2: number;
  lengthM?: number;
  from: string;
  to: string;
}

export interface LoadPoint {
  id: Uuid;
  kind: string;
  designation?: string;
  roomId?: Uuid;
  groupRef?: { panelNo: number; groupNo: number };
  x: number;
  y: number;
  /** May be empty: rule R13 warns, nothing blocks. */
  powerKW?: number;
  heightMm?: number;
}

export interface Room {
  id: Uuid;
  name: string;
  backgroundAsset?: string;
  /** Plan scale, mm per pixel. */
  scale?: number;
}

export interface Project {
  id: Uuid;
  /** Permanent number YYYY-NNN, see numbering.ts. */
  number: string;
  name: string;
  address: string;
  client: string;
  earthingSystem: EarthingSystem;
  phases: Phases;
  markingProfile: MarkingProfile;
  prefixScheme: PrefixScheme;
  docLanguage: Lang;
  createdAt: IsoDate;
  updatedAt: IsoDate;
  schemaVersion: number;
  panels: Panel[];
  groups: Group[];
  devices: Device[];
  cables: Cable[];
  loadPoints: LoadPoint[];
  rooms: Room[];
}

/** Fields the user fills in when creating a project. */
export type NewProjectInput = Pick<
  Project,
  | 'name'
  | 'address'
  | 'client'
  | 'earthingSystem'
  | 'phases'
  | 'markingProfile'
  | 'prefixScheme'
  | 'docLanguage'
>;

/** Registry entry in index.json. */
export interface IndexEntry {
  id: Uuid;
  number: string;
  name: string;
  createdAt: IsoDate;
  updatedAt: IsoDate;
  /** Deleted projects stay in the registry so their numbers are never reused. */
  deletedAt?: IsoDate;
}

/** index.json: project registry and per-year number counters. */
export interface ProjectIndex {
  schemaVersion: number;
  /** Last issued sequence number per year, e.g. { "2026": 7 }. */
  counters: Record<string, number>;
  projects: IndexEntry[];
}
