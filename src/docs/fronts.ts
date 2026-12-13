// Own drawings of modular device fronts (B4 "собственный упрощённый SVG по
// шаблону", B8). Drawn "after" typical DIN-rail devices, without photos or
// logos: terminals with screws and terminal numbers top and bottom, the
// 45 mm front with lever, test button, indicator windows, control terminals.
// Units: millimetres, origin at the top left of the device body.
// UNVERIFIED: body height 85 mm, front 45 mm, terminal positions — typical
// dimensions from memory (DIN 43880 style), not from a manufacturer drawing.
import type { DeviceParams, FunctionClass, Poles } from '../model/types';
import { MODULE_MM } from '../schema/rails';
import { esc, r } from './svg';

export const FRONT_H = 85;
/** Raised front (visible through the cover cut-out): 45 mm, centred. */
export const FACE_Y = 20;
export const FACE_H = 45;
/** Centre of the DIN rail relative to the body top. */
export const RAIL_Y = FRONT_H / 2;
/** Panel drawing: margin, rail pitch (UNVERIFIED: 125 mm typical), device top inside a row. */
export const PANEL_M = 14;
export const ROW_PITCH = 125;
export const ROW_TOP = (ROW_PITCH - FRONT_H) / 2;

const BODY = '#e9eae7';
const FACE = '#f7f7f4';
const EDGE = '#8b9197';
const DARK = '#2b2e31';
const FONT = 'Arial, Helvetica, sans-serif';
const MONO = 'Consolas, Menlo, monospace';

export interface FrontInput {
  fc: FunctionClass;
  modules: number;
  params: DeviceParams;
  designation: string;
  label: string;
}

function t(x: number, y: number, s: string, size: number, o: { bold?: boolean; fill?: string; mono?: boolean; anchor?: string; maxW?: number } = {}): string {
  if (!s) return '';
  // shrink to fit the available width
  const k = o.mono ? 0.62 : 0.56;
  const sz = o.maxW ? Math.min(size, o.maxW / Math.max(1, s.length * k)) : size;
  return `<text x="${r(x)}" y="${r(y)}" font-size="${r(sz)}" font-family="${o.mono ? MONO : FONT}" fill="${o.fill ?? DARK}" text-anchor="${o.anchor ?? 'middle'}"${o.bold ? ' font-weight="bold"' : ''}>${esc(s)}</text>`;
}

const rc = (x: number, y: number, w: number, h: number, fill: string, stroke = 'none', sw = 0.3, rx = 0) =>
  `<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;

/** Screw terminal: opening, screw head with a cross slot. */
function screw(cx: number, cy: number, d: number): string {
  const s = d / 2;
  return (
    rc(cx - s * 1.15, cy - s * 1.15, s * 2.3, s * 2.3, '#d5d8da', EDGE, 0.25, 0.6) +
    `<circle cx="${r(cx)}" cy="${r(cy)}" r="${r(s)}" fill="#bfc5ca" stroke="#5f666d" stroke-width="0.3"/>` +
    `<line x1="${r(cx - s * 0.7)}" y1="${r(cy)}" x2="${r(cx + s * 0.7)}" y2="${r(cy)}" stroke="#4a5056" stroke-width="0.45"/>` +
    `<line x1="${r(cx)}" y1="${r(cy - s * 0.7)}" x2="${r(cx)}" y2="${r(cy + s * 0.7)}" stroke="#4a5056" stroke-width="0.45"/>`
  );
}

function poleCount(p: Poles | undefined, fallback: number): number {
  switch (p) {
    case '1P': return 1;
    case '1P+N': case '2P': return 2;
    case '3P': return 3;
    case '3P+N': case '4P': return 4;
    default: return Math.max(1, fallback);
  }
}

/** Terminal numbers top / bottom per pole (EN 60947 style: odd in, even out; N for neutral). */
function terminalNames(fc: FunctionClass, poles: Poles | undefined, n: number): { top: string[]; bottom: string[] } {
  const hasN = poles === '1P+N' || poles === '3P+N';
  if (fc === 'meter') {
    const ph = n === 2 ? ['L'] : ['L1', 'L2', 'L3'];
    return { top: [...ph, 'N'].slice(0, n), bottom: [...ph.map((p) => p + "'"), 'N'].slice(0, n) };
  }
  if (fc === 'spd') {
    const ph = n <= 2 ? ['L'] : ['L1', 'L2', 'L3'];
    return { top: [...ph, 'N'].slice(0, n), bottom: [] };
  }
  if (fc === 'voltageRelay') return { top: ['L', 'N'].slice(0, n), bottom: ["L'", 'N'].slice(0, n) };
  const top: string[] = [];
  const bottom: string[] = [];
  for (let i = 0; i < n; i++) {
    if (hasN && i === n - 1) { top.push('N'); bottom.push('N'); continue; }
    top.push(String(2 * i + 1));
    bottom.push(String(2 * i + 2));
  }
  return { top, bottom };
}

const CONTROL = new Set<FunctionClass>(['contactor', 'impulseRelay', 'timer']);

/** SVG markup of one device front, w = modules × 17.5 mm, h = 85 mm. */
export function deviceFront(d: FrontInput): string {
  const w = Math.max(1, d.modules) * MODULE_MM;
  const p = d.params;
  const n = Math.min(poleCount(p.poles, d.modules), Math.max(1, d.modules * 2));
  const pitch = w / n;
  const cx = (i: number) => pitch * (i + 0.5);
  const screwD = Math.min(5.2, pitch * 0.55);
  const out: string[] = [];

  // body: terminal shoulders and the raised 45 mm front
  out.push(rc(0.25, 0, w - 0.5, FRONT_H, BODY, EDGE, 0.4, 1.6));
  out.push(rc(0.9, FACE_Y, w - 1.8, FACE_H, FACE, EDGE, 0.3, 1));
  for (let i = 1; i < d.modules; i++) out.push(`<line x1="${r(i * MODULE_MM)}" y1="1" x2="${r(i * MODULE_MM)}" y2="${FACE_Y}" stroke="#c4c8cc" stroke-width="0.3"/><line x1="${r(i * MODULE_MM)}" y1="${FACE_Y + FACE_H}" x2="${r(i * MODULE_MM)}" y2="${FRONT_H - 1}" stroke="#c4c8cc" stroke-width="0.3"/>`);

  // power terminals
  const names = terminalNames(d.fc, p.poles, n);
  const ctrl = CONTROL.has(d.fc);
  names.top.forEach((name, i) => { out.push(screw(cx(i), 10, screwD), t(cx(i), 17.6, name, 2.4, { maxW: pitch - 0.6, fill: '#3d4a57' })); });
  names.bottom.forEach((name, i) => { out.push(screw(cx(i), 75, screwD), t(cx(i), 69.2, name, 2.4, { maxW: pitch - 0.6, fill: '#3d4a57' })); });
  if (d.fc === 'spd') out.push(screw(w / 2, 75, Math.min(5.2, w * 0.3)), t(w / 2, 69.2, 'PE', 2.4, { fill: '#2e7d32', bold: true }));
  // control (coil) terminals A1 / A2: small screws at the outer edge
  if (ctrl) {
    const x = w - 2.6;
    out.push(screw(x, 3.6, 2.6), t(x - 3.4, 4.6, 'A1', 1.9, { fill: '#9a3412', bold: true }));
    out.push(screw(x, 81.4, 2.6), t(x - 3.4, 82.4, 'A2', 1.9, { fill: '#9a3412', bold: true }));
  }

  // own mark (user decision 13.12: no manufacturer logos, "Ole Nord" allowed)
  out.push(`<text x="1.4" y="4.6" font-size="${r(Math.min(2.1, (w - (ctrl ? 8 : 2.8)) / 8.6))}" font-family="${FONT}" font-weight="bold" font-style="italic" fill="#5b6774">Ole Nord</text>`);

  // label holder with the designation (Latin) at the top of the front
  out.push(rc(1.8, FACE_Y + 1.2, w - 3.6, 5.6, '#fff', '#b9bec3', 0.25, 0.5));
  out.push(t(w / 2, FACE_Y + 5.4, d.designation, 4, { bold: true, mono: true, maxW: w - 4.4 }));
  const face = (y: number) => FACE_Y + y;

  const lever = (y: number, h: number, colour = DARK) => {
    // one handle per pole tied with a bar (multi-pole devices switch together)
    const hw = Math.min(6.4, pitch * 0.55);
    let s = '';
    if (n > 1) s += rc(cx(0) - hw / 2, face(y + h * 0.35), cx(n - 1) - cx(0) + hw, h * 0.3, '#4a4e52', 'none', 0, 0.6);
    for (let i = 0; i < n; i++) s += rc(cx(i) - hw / 2, face(y), hw, h, colour, '#111', 0.25, 1.2) + rc(cx(i) - hw / 2 + 0.8, face(y) + 0.8, hw - 1.6, h * 0.28, '#5b6066', 'none', 0, 0.6);
    return s + t(Math.min(w - 1.2, cx(n - 1) + hw / 2 + 1.6), face(y + 2.4), 'I', 2.2, { fill: '#b3261e', bold: true }) + t(Math.min(w - 1.2, cx(n - 1) + hw / 2 + 1.6), face(y + h), 'O', 2.2, { fill: '#2e7d32', bold: true });
  };
  const testBtn = (x: number, y: number) => rc(x - 2.2, face(y), 4.4, 4.4, '#d9dde0', '#444', 0.3, 0.8) + t(x, face(y + 3.3), 'T', 2.8, { bold: true });
  const inA = p.inA !== undefined ? `${p.inA}A` : '';

  switch (d.fc) {
    case 'mcb':
    case 'rcbo': {
      out.push(t(w / 2, face(12), `${p.curve ?? ''}${p.inA ?? ''}`, 4.6, { bold: true, maxW: w - 2 }));
      out.push(lever(14, 14));
      // contact position indicator and Icn in a box (6000)
      out.push(rc(2.2, face(13.5), 2.2, 3.4, '#c62828'));
      if (p.icnKA) out.push(rc(w / 2 - 4.6, face(31), 9.2, 4.2, 'none', DARK, 0.3), t(w / 2, face(34.2), String(p.icnKA * 1000), 2.6, { maxW: 8.6 }));
      if (d.fc === 'rcbo') out.push(t(w / 2, face(39.5), `${p.idnMA ?? ''}mA ${p.rcdType ?? ''}`, 2.4, { maxW: w - 2 }), testBtn(w - 4, 30.5));
      break;
    }
    case 'rcd': {
      out.push(t(w / 2, face(11.8), `${inA} ${p.idnMA ?? ''}mA`, 3.4, { bold: true, maxW: w - 2 }));
      out.push(lever(14, 14));
      out.push(rc(2.2, face(13.5), 2.2, 3.4, '#c62828'));
      out.push(testBtn(w - 4.4, 31), t(w / 2 - 2, face(35), `${p.rcdType ?? ''}${p.rcdSelective ? ' S' : ''}`, 3, { bold: true, maxW: w - 10 }));
      break;
    }
    case 'switchDisconnector':
    case 'loadSwitch': {
      out.push(t(w / 2, face(11.8), inA, 4, { bold: true, maxW: w - 2 }));
      out.push(lever(13.5, 17, '#3a3f44'));
      out.push(t(w / 2, face(38), 'I-ON  O-OFF', 2.2, { maxW: w - 2, fill: '#555' }));
      break;
    }
    case 'contactor': {
      out.push(t(w / 2, face(11.8), `${inA} 230V~`, 2.8, { bold: true, maxW: w - 2 }));
      // manual override switch 0 / Auto / I and status window
      out.push(rc(w / 2 - Math.min(6, w / 2 - 1.5), face(15), Math.min(12, w - 3), 8, '#d4d8db', '#555', 0.3, 1));
      out.push(rc(w / 2 - 1.3, face(15.6), 2.6, 6.8, DARK, 'none', 0, 0.6));
      out.push(t(w / 2, face(27.5), '0 AUTO I', 2, { maxW: w - 2, fill: '#555' }));
      out.push(rc(w / 2 - 2.5, face(30), 5, 3.2, '#9e9e9e', '#555', 0.25), t(w / 2, face(38.5), d.params.poles === '4P' ? '4NO' : '2NO', 2.2, { maxW: w - 2, fill: '#555' }));
      break;
    }
    case 'impulseRelay': {
      out.push(t(w / 2, face(11.8), `TL ${inA}`, 2.8, { bold: true, maxW: w - 2 }));
      out.push(`<circle cx="${r(w / 2)}" cy="${r(face(21))}" r="${r(Math.min(5, w / 2 - 1.5))}" fill="${DARK}"/>`, `<circle cx="${r(w / 2)}" cy="${r(face(21))}" r="${r(Math.min(3, w / 2 - 3))}" fill="#4f5458"/>`);
      out.push(t(w / 2, face(32), '230V~', 2.2, { maxW: w - 2, fill: '#555' }));
      break;
    }
    case 'timer': {
      const R = Math.min(5.5, w / 2 - 1.5);
      out.push(t(w / 2, face(11.8), 'MIN', 2.8, { bold: true }));
      out.push(`<circle cx="${r(w / 2)}" cy="${r(face(21))}" r="${r(R)}" fill="#dfe3e6" stroke="#444" stroke-width="0.35"/>`);
      for (let k = 0; k < 7; k++) { const a = (-120 + k * 40) * Math.PI / 180; out.push(`<line x1="${r(w / 2 + Math.sin(a) * R * 1.05)}" y1="${r(face(21) - Math.cos(a) * R * 1.05)}" x2="${r(w / 2 + Math.sin(a) * R * 1.25)}" y2="${r(face(21) - Math.cos(a) * R * 1.25)}" stroke="#444" stroke-width="0.3"/>`); }
      out.push(`<line x1="${r(w / 2)}" y1="${r(face(21))}" x2="${r(w / 2 + R * 0.6)}" y2="${r(face(21) - R * 0.6)}" stroke="${DARK}" stroke-width="0.8"/>`);
      out.push(t(w / 2, face(33), '0,5–20', 2, { maxW: w - 2, fill: '#555' }));
      break;
    }
    case 'voltageRelay': {
      out.push(rc(2, face(9), w - 4, 8, '#1f2a24', '#111', 0.3, 0.8), t(w / 2, face(15.2), '230', 5, { fill: '#6ee7a0', mono: true, bold: true, maxW: w - 6 }));
      out.push(`<circle cx="${r(w / 2 - 3.5)}" cy="${r(face(23))}" r="1.8" fill="#9aa1a7" stroke="#444" stroke-width="0.3"/><circle cx="${r(w / 2 + 3.5)}" cy="${r(face(23))}" r="1.8" fill="#9aa1a7" stroke="#444" stroke-width="0.3"/>`);
      out.push(t(w / 2, face(30), 'U<  U>', 2.4, { maxW: w - 2, fill: '#555' }), t(w / 2, face(35), `${inA || '63A'}`, 2.4, { maxW: w - 2 }));
      break;
    }
    case 'meter': {
      out.push(rc(1.8, face(9), w - 3.6, 9, '#c9dcc4', '#555', 0.3, 0.8));
      out.push(t(w / 2, face(15.6), n > 2 ? '012345.6' : '0123.4', 4.4, { mono: true, bold: true, maxW: w - 5 }));
      out.push(t(w - 3, face(21.5), 'kWh', 2.2, { anchor: 'end', fill: '#555' }));
      out.push(`<circle cx="3.6" cy="${r(face(21))}" r="1" fill="#e53935"/>`);
      out.push(t(w / 2, face(27), n > 2 ? '3×230/400V' : '230V', 2.2, { maxW: w - 2, fill: '#555' }));
      out.push(t(w / 2, face(31.5), '1000 imp/kWh', 2, { maxW: w - 2, fill: '#555' }));
      break;
    }
    case 'spd': {
      // plug-in cartridges with a status window each
      for (let i = 0; i < n; i++) {
        const cw = pitch - 1.6;
        out.push(rc(cx(i) - cw / 2, face(8.5), cw, 26, '#5c6166', '#222', 0.3, 0.8));
        out.push(rc(cx(i) - cw / 2 + 1, face(11), cw - 2, 4.2, '#43a047', 'none', 0, 0.5));
      }
      out.push(t(w / 2, face(39.5), `T${p.spdType ?? ''}`, 3.2, { bold: true }));
      break;
    }
    default:
      out.push(rc(2.5, face(10), w - 5, 10, '#e2e4e6', '#999', 0.3));
      if (inA) out.push(t(w / 2, face(26), inA, 3, { bold: true, maxW: w - 2 }));
  }

  // purpose label (Cyrillic allowed) at the bottom of the front
  if (d.label) out.push(t(w / 2, face(FACE_H - 1.8), d.label, 2.6, { maxW: w - 2, fill: '#3d4a57' }));
  return out.join('');
}

/** DIN rail TS35 (35 mm) with mounting slots, drawn behind the devices. */
export function dinRail(x: number, yCentre: number, length: number, fill = '#c9ced3'): string {
  const out = [rc(x, yCentre - 17.5, length, 35, fill, '#8d949b', 0.4)];
  out.push(rc(x, yCentre - 12.5, length, 25, '#dde1e4', 'none', 0));
  for (let s = x + 6; s < x + length - 12; s += 25) out.push(rc(s, yCentre - 3, 12, 6, '#a9b0b6', 'none', 0, 3));
  return out.join('');
}

/** Comb busbar over the top terminals of the breakers it feeds (x: screw centres). */
export function combBar(colour: string, poles: string, screwsX: number[]): string {
  if (!screwsX.length) return '';
  const x0 = Math.min(...screwsX) - 4;
  const x1 = Math.max(...screwsX) + 4;
  const out = [rc(x0, 2.2, x1 - x0, 3.6, colour, '#333', 0.25, 0.8)];
  for (const sx of screwsX) out.push(`<line x1="${r(sx)}" y1="5.8" x2="${r(sx)}" y2="8.2" stroke="${colour}" stroke-width="1.6"/>`);
  out.push(t(x0 + 1.4, 5, poles, 2.6, { anchor: 'start', fill: '#fff', bold: true }));
  return out.join('');
}

/** X centres of the top power screws of a device, relative to its left edge. */
export function topScrewsX(fc: FunctionClass, modules: number, poles: Poles | undefined): number[] {
  const w = Math.max(1, modules) * MODULE_MM;
  const n = Math.min(poleCount(poles, modules), Math.max(1, modules * 2));
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push((w / n) * (i + 0.5));
  return out;
}
