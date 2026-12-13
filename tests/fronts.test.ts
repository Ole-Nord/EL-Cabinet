import { describe, expect, it } from 'vitest';
import { BASE_CATALOG } from '../src/catalog/baseCatalog';
import { layoutBody } from '../src/docs/drawings';
import { deviceFront, FRONT_H, PANEL_M, ROW_PITCH, ROW_TOP } from '../src/docs/fronts';
import type { DeviceParams, FunctionClass, Project } from '../src/model/types';
import { MODULE_MM, placements } from '../src/schema/rails';
import { params } from '../src/schema/topology';
import apartmentJson from './fixtures/apartment.json';

const apartment = () => structuredClone(apartmentJson) as unknown as Project;
const front = (fc: FunctionClass, modules: number, p: DeviceParams = {}) => deviceFront({ fc, modules, params: p, designation: 'QF1', label: 'Кухня' });
/** Outer body rect: the first rect of a front. */
const body = (svg: string) => {
  const m = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(svg)!;
  return { x: Number(m[1]), w: Number(m[3]), h: Number(m[4]) };
};
const texts = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);

describe('device fronts: real proportions (B8)', () => {
  it('body is modules × 17.5 mm wide and 85 mm high', () => {
    for (const m of [1, 2, 3, 4, 5]) {
      const b = body(front('mcb', m, { poles: '1P', curve: 'C', inA: 16 }));
      expect(b.x + b.w + b.x).toBeCloseTo(m * MODULE_MM, 5);
      expect(b.h).toBe(FRONT_H);
    }
  });

  it('terminal numbers: odd at the top, even at the bottom, N for neutral', () => {
    expect(texts(front('mcb', 1, { poles: '1P', curve: 'C', inA: 16 }))).toEqual(expect.arrayContaining(['1', '2', 'C16']));
    expect(texts(front('mcb', 3, { poles: '3P', curve: 'C', inA: 25 }))).toEqual(expect.arrayContaining(['1', '3', '5', '2', '4', '6']));
    expect(texts(front('rcd', 2, { poles: '2P', inA: 40, idnMA: 30, rcdType: 'A' }))).toEqual(expect.arrayContaining(['1', '3', '2', '4', 'T']));
    expect(texts(front('rcbo', 2, { poles: '1P+N', curve: 'C', inA: 16, idnMA: 30 }))).toEqual(expect.arrayContaining(['1', 'N', '2', 'T']));
  });

  it('control terminals A1 / A2 on contactors, impulse relays and timers', () => {
    for (const fc of ['contactor', 'impulseRelay', 'timer'] as FunctionClass[]) {
      expect(texts(front(fc, 1, { poles: '2P', inA: 25 }))).toEqual(expect.arrayContaining(['A1', 'A2']));
    }
    expect(texts(front('mcb', 1, { poles: '1P' }))).not.toContain('A1');
  });

  it('SPD has a PE terminal, meter has a kWh display', () => {
    expect(texts(front('spd', 4, { poles: '3P+N', spdType: '2' }))).toEqual(expect.arrayContaining(['L1', 'L2', 'L3', 'N', 'PE']));
    expect(texts(front('meter', 4, { poles: '3P+N' }))).toContain('kWh');
  });

  it('panel drawing: devices at slot × 17.5 mm, rails 125 mm apart', () => {
    const p = apartment();
    const svg = layoutBody(p, 1, BASE_CATALOG, 'ru').svg;
    for (const pl of placements(p, 1, BASE_CATALOG)) {
      const x = PANEL_M + pl.slot * MODULE_MM;
      const y = PANEL_M + (pl.rail - 1) * ROW_PITCH + ROW_TOP;
      const at = svg.indexOf(`<g transform="translate(${x} ${y})">`);
      expect(at).toBeGreaterThan(-1);
      const b = body(svg.slice(at));
      expect(b.x * 2 + b.w).toBeCloseTo(pl.modules * MODULE_MM, 5);
      expect(params(pl.device, BASE_CATALOG).modules ?? 1).toBe(pl.modules);
    }
  });
});
