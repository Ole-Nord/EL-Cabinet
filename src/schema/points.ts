// Load points on the room plan (B9, stage 6): kinds, designations XS2.3.1,
// group load from points, rooms.
import type { FunctionClass, Group, LoadPoint, PointKind, Project, Room, Uuid } from '../model/types';
import { profileCodes } from './marking';

export interface KindInfo {
  kind: PointKind;
  /** Function class for the letter code of the marking profile (B7). */
  fc: FunctionClass;
  /** Default mounting height, mm. UNVERIFIED: typical values from memory. */
  heightMm: number;
  /** A load value is expected (R13). A light switch carries no load. */
  load: boolean;
  /** Load suggested in the survey, kW. UNVERIFIED: typical values from memory. */
  typicalKW?: number;
}

// UNVERIFIED: heights and typical loads below are common practice, not a norm.
export const POINT_KINDS: KindInfo[] = [
  { kind: 'socket', fc: 'socket', heightMm: 300, load: true, typicalKW: 0.3 },
  { kind: 'socket2', fc: 'socket', heightMm: 300, load: true, typicalKW: 0.6 },
  { kind: 'light', fc: 'luminaire', heightMm: 2500, load: true, typicalKW: 0.05 },
  { kind: 'switch', fc: 'lightSwitch', heightMm: 900, load: false },
  { kind: 'stove', fc: 'heater', heightMm: 600, load: true, typicalKW: 7 },
  { kind: 'oven', fc: 'heater', heightMm: 600, load: true, typicalKW: 3.5 },
  { kind: 'fridge', fc: 'socket', heightMm: 300, load: true, typicalKW: 0.2 },
  { kind: 'dishwasher', fc: 'socket', heightMm: 300, load: true, typicalKW: 2 },
  { kind: 'washer', fc: 'socket', heightMm: 1000, load: true, typicalKW: 2 },
  { kind: 'tv', fc: 'socket', heightMm: 1100, load: true, typicalKW: 0.2 },
  { kind: 'fan', fc: 'motor', heightMm: 2200, load: true, typicalKW: 0.1 },
  { kind: 'boiler', fc: 'heater', heightMm: 1600, load: true, typicalKW: 2 },
  { kind: 'pump', fc: 'motor', heightMm: 300, load: true, typicalKW: 0.75 },
  { kind: 'floorHeating', fc: 'heater', heightMm: 300, load: true, typicalKW: 1 },
  { kind: 'ac', fc: 'socket', heightMm: 2200, load: true, typicalKW: 1 },
  { kind: 'ev', fc: 'socket', heightMm: 1200, load: true, typicalKW: 11 },
  { kind: 'outdoorLight', fc: 'luminaire', heightMm: 2200, load: true, typicalKW: 0.03 },
];

export function kindInfo(kind: PointKind): KindInfo {
  return POINT_KINDS.find((k) => k.kind === kind) ?? POINT_KINDS[0]!;
}

export const DEFAULT_ROOM_W = 6;
export const DEFAULT_ROOM_H = 4;

const newId = () => crypto.randomUUID();

export function addRoom(project: Project, name: string): Room {
  const room: Room = { id: newId(), name, widthM: DEFAULT_ROOM_W, heightM: DEFAULT_ROOM_H };
  project.rooms.push(room);
  return project.rooms[project.rooms.length - 1]!;
}

/** Removes a room with its points. */
export function removeRoom(project: Project, id: Uuid): void {
  project.rooms = project.rooms.filter((r) => r.id !== id);
  project.loadPoints = project.loadPoints.filter((p) => p.roomId !== id);
}

export function addPoint(project: Project, roomId: Uuid, kind: PointKind, x: number, y: number, groupRef?: { panelNo: number; groupNo: number }): LoadPoint {
  const point: LoadPoint = { id: newId(), kind, roomId, x, y, heightMm: kindInfo(kind).heightMm, ...(groupRef ? { groupRef } : {}) };
  project.loadPoints.push(point);
  return project.loadPoints[project.loadPoints.length - 1]!;
}

export function pointGroup(project: Project, p: LoadPoint): Group | undefined {
  const r = p.groupRef;
  return r ? project.groups.find((g) => g.panelNo === r.panelNo && g.groupNo === r.groupNo) : undefined;
}

/**
 * Designations of load points (B7): code + panel.group.number, e.g. XS2.3.1,
 * EL2.5.2; numbered per code inside each group in the order of placing.
 * A point without a group gets 0.0 (XS0.0.1) until it is assigned (R12).
 */
export function pointDesignations(project: Project): Map<Uuid, string> {
  const codes = profileCodes(project);
  const out = new Map<Uuid, string>();
  const counters = new Map<string, number>();
  for (const p of project.loadPoints) {
    if (p.designation && p.designation.trim()) { out.set(p.id, p.designation.trim()); continue; }
    const code = codes[kindInfo(p.kind).fc] || 'X';
    const g = pointGroup(project, p);
    const where = g ? `${g.panelNo}.${g.groupNo}` : '0.0';
    const key = `${code}${where}`;
    const n = (counters.get(key) ?? 0) + 1;
    counters.set(key, n);
    out.set(p.id, `${code}${where}.${n}`);
  }
  return out;
}

/** Points of a group that carry load. */
export function groupPoints(project: Project, g: Group): LoadPoint[] {
  return project.loadPoints.filter((p) => p.groupRef?.panelNo === g.panelNo && p.groupRef.groupNo === g.groupNo && kindInfo(p.kind).load);
}

/**
 * B9 "мощность точек суммируется в нагрузку группы": a group with load points
 * takes its load from them (empty values count as 0 and give R13); a group
 * without points keeps the load typed in by hand. Feeder groups are not touched.
 */
export function syncGroupLoads(project: Project): void {
  for (const g of project.groups) {
    if (g.feedsPanelNo !== undefined) continue;
    const pts = groupPoints(project, g);
    if (!pts.length) continue;
    g.loadKW = Math.round(pts.reduce((s, p) => s + (p.powerKW ?? 0), 0) * 1000) / 1000;
  }
}

/** Group fed by points: its load field is read-only in the UI. */
export function loadFromPoints(project: Project, g: Group): boolean {
  return g.feedsPanelNo === undefined && groupPoints(project, g).length > 0;
}

/** Stable colour of a group on the plan (B9 "окрашена в цвет группы"). */
export function groupColor(panelNo: number, groupNo: number): string {
  return `hsl(${(groupNo * 47 + panelNo * 113) % 360} 65% 42%)`;
}
