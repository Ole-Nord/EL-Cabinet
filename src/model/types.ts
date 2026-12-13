// Data model, see CLAUDE.md section B3.
// Stage 1 creates only the project shell; panels, groups, devices etc. are
// typed now so later stages extend data instead of reshaping it.

/** Project file format version. */
export const SCHEMA_VERSION = 2;
/** index.json format version (separate from projects). */
export const INDEX_SCHEMA_VERSION = 1;

export type Uuid = string;
/** ISO 8601 timestamp. */
export type IsoDate = string;

export type EarthingSystem = 'TN-S' | 'TN-C-S' | 'TT';
export type Phases = 1 | 3;
export type MarkingProfile = 'gost' | 'iec' | 'custom';
/** B7 prefix options: none (QF1), panel number (1QF1), IEC style (+P3-QF1). */
export type PrefixScheme = 'none' | 'panelNumber' | 'iec';
export type Lang = 'ru' | 'en' | 'lv';

export type PanelRole = 'input' | 'main' | 'distribution';
export type GroupPhase = 'L1' | 'L2' | 'L3' | '3ph';

/**
 * Function class of a device: marking letters are generated from it by the
 * marking profile (B7), so a project switches profiles with one click.
 */
export type FunctionClass =
  | 'mcb' // modular circuit breaker
  | 'rcbo' // RCD + breaker (дифавтомат)
  | 'rcd' // residual current device (УЗО)
  | 'switchDisconnector' // main switch (выключатель-разъединитель)
  | 'loadSwitch'
  | 'spd' // surge protective device (УЗИП)
  | 'fuse'
  | 'contactor'
  | 'voltageRelay'
  | 'impulseRelay'
  | 'timer'
  | 'meter'
  | 'pilotLamp'
  | 'terminal'
  | 'busbar'
  | 'enclosure'
  | 'cable'
  | 'socket'
  | 'luminaire'
  | 'lightSwitch'
  | 'motor'
  | 'heater';

export type Poles = '1P' | '1P+N' | '2P' | '3P' | '3P+N' | '4P';
export type Curve = 'B' | 'C' | 'D';
export type RcdType = 'AC' | 'A' | 'F' | 'B';

/** Electrical parameters of a device; catalog values, overridable per device. */
export interface DeviceParams {
  poles?: Poles;
  /** Rated current In, A. */
  inA?: number;
  curve?: Curve;
  /** Breaking capacity Icn, kA. */
  icnKA?: number;
  /** Rated residual current IΔn, mA. */
  idnMA?: number;
  rcdType?: RcdType;
  /** Selective (time-delayed) RCD, "type S". */
  rcdSelective?: boolean;
  /** SPD type 1 / 2 / 1+2. */
  spdType?: '1' | '2' | '1+2';
  /** Width in modules (1 module = 17.5 mm). */
  modules?: number;
}

/** What a group feeds; R4 needs it (bathroom, sockets, outdoor need ≤ 30 mA RCD). */
export type GroupPurpose =
  | 'lighting'
  | 'sockets'
  | 'kitchen'
  | 'stove'
  | 'washer'
  | 'bathroom'
  | 'boiler'
  | 'outdoor'
  /** Other wet-area appliance (dishwasher, underfloor heating in a bathroom…). */
  | 'wet'
  | 'other';

export interface Panel {
  panelNo: number;
  name: string;
  role: PanelRole;
  room?: string;
  /** Catalog id of the enclosure (rows × modules), for R10 and the rail layout (B8). */
  enclosureRef?: string;
  /** Custom enclosure (B8 "или произвольный"): used when enclosureRef is empty. */
  enclosureCustom?: { rows: number; modulesPerRow: number };
  parentPanelNo?: number;
  feederCableId?: Uuid;
  /** Allowed (contracted) power, kW, for R9. Empty: R9 checks only the main switch. */
  allowedPowerKW?: number;
  /** Expected short-circuit current at the input, kA, for R7. Default 6 kA. */
  iscKA?: number;
  /** Demand factor (коэффициент одновременности) for R9 and the feeder load, 0…1. Empty: default. */
  demandFactor?: number;
}

export interface Group {
  panelNo: number;
  groupNo: number;
  name: string;
  purpose: GroupPurpose;
  phase: GroupPhase;
  loadKW?: number;
  cosPhi?: number;
  /** Protective devices of the group (MCB or RCBO), ids from devices. */
  protectionIds: Uuid[];
  cableId?: Uuid;
  /** Designer's decision to leave the group without an RCD (e.g. client's request): silences R4, listed in checks. */
  rcdWaived?: boolean;
  /** Position of the group label on the single-line diagram set by dragging. Empty: under its device. */
  diagram?: DiagramPos;
  /** Feeder group: this breaker and cable feed another panel (B7 W1-2). Load = that panel's load. */
  feedsPanelNo?: number;
}

export type BranchDir = 'right' | 'down';

/** Diagram coordinates in SVG units, snapped to the grid. */
export interface DiagramPos {
  x: number;
  y: number;
}

export interface Device {
  id: Uuid;
  panelNo: number;
  catalogRef?: string;
  functionClass: FunctionClass;
  /**
   * Upstream device in the single-line chain (B5): feeder → meter → main switch
   * → SPD → input RCD → group RCDs → group breakers. Empty = first after the feeder.
   */
  parentId?: Uuid;
  /** Placed on the diagram but fed from nothing (dropped on empty space or disconnected). R14. */
  detached?: boolean;
  /** Free-text purpose label, e.g. "Ввод", "Кух. розетки 1". Not a designation: any script allowed. */
  label?: string;
  /** Generated from functionClass + marking profile; stored only when pinned. */
  designation?: string;
  designationPinned?: boolean;
  /** Rail layout (B8): DIN rail number, 1 = top. Empty: auto layout. */
  rail?: number;
  /** Rail layout (B8): first module on the rail, 0 = leftmost. */
  slot?: number;
  /** Position on the single-line diagram set by dragging (PC). Empty: auto layout. */
  diagram?: DiagramPos;
  /** How the direct children of this device are arranged: a row to the right (default) or a column down. */
  branchDir?: BranchDir;
  /** Values that differ from the catalog item. */
  overrides?: DeviceParams;
}

export interface Cable {
  id: Uuid;
  panelNo?: number;
  groupNo?: number;
  designation?: string;
  type: string;
  cores: number;
  sectionMm2: number;
  lengthM?: number;
  from: string;
  to: string;
}

/** One row of the "cable section → max breaker" table (Cu), for R1. */
export interface CableRatingRow {
  sectionMm2: number;
  maxBreakerA: number;
}

export interface ProjectSettings {
  cableTable: CableRatingRow[];
  /** Codes of the custom marking profile (B7 «Свой»); missing classes fall back to GOST. Latin only (B10). */
  customCodes?: Partial<Record<FunctionClass, string>>;
  /** Author in the title block of output documents (B11). */
  author?: string;
}

/** Load point kinds on the plan (B9 icons MVP). */
export type PointKind =
  | 'socket'
  | 'socket2'
  | 'light'
  | 'switch'
  | 'stove'
  | 'oven'
  | 'fridge'
  | 'dishwasher'
  | 'washer'
  | 'tv'
  | 'fan'
  | 'boiler'
  | 'pump'
  | 'floorHeating'
  | 'ac'
  | 'ev'
  | 'outdoorLight';

export interface LoadPoint {
  id: Uuid;
  kind: PointKind;
  /** Pinned designation; empty = generated (XS2.3.1). */
  designation?: string;
  roomId?: Uuid;
  groupRef?: { panelNo: number; groupNo: number };
  /** Position on the room plan, metres from the top-left corner. */
  x: number;
  y: number;
  /** May be empty: rule R13 warns, nothing blocks. */
  powerKW?: number;
  heightMm?: number;
}

export interface Room {
  id: Uuid;
  name: string;
  /** Background image (photo or scan of the plan) as a data URL, downscaled. */
  backgroundAsset?: string;
  /** Plan size, metres (default 6 × 4). */
  widthM?: number;
  heightM?: number;
  /** Plan scale, mm per pixel of the background image. */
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
  /** Earth electrode / repeated earthing resistance, Ohm (TN-C-S, TT). */
  earthResistanceOhm?: number;
  settings: ProjectSettings;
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
