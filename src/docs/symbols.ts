import type { FunctionClass } from '../model/types';

// Simplified single-line symbols after GOST 2.755 (user decision 13.12: always GOST,
// no IEC/GOST toggle), as SVG markup centred on (0, 0), leads at y = ±26.
// One source for the editor (Symbol.svelte) and the output documents.
// UNVERIFIED: shapes drawn from memory, not checked against GOST 2.755.

const S = 'stroke="currentColor" stroke-width="1.6" fill="none"';
const D = 'stroke="currentColor" stroke-width="1" stroke-dasharray="2 2" fill="none"';
const l = (x1: number, y1: number, x2: number, y2: number, a = S) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${a}/>`;

const SWITCHING = new Set<FunctionClass>(['mcb', 'rcbo', 'rcd', 'switchDisconnector', 'loadSwitch', 'contactor']);

export function symbolSvg(fc: FunctionClass): string {
  if (SWITCHING.has(fc)) {
    let s = l(0, -26, 0, -10) + l(0, 14, 0, 26) + l(0, 14, -10, -8);
    if (fc === 'mcb' || fc === 'rcbo') s += l(-4, -14, 4, -6) + l(4, -14, -4, -6);
    else if (fc === 'switchDisconnector') s += l(-5, -10, 5, -10) + `<circle cx="0" cy="-10" r="2.2" ${S}/>`;
    else if (fc === 'loadSwitch') s += `<circle cx="0" cy="-10" r="2.2" ${S}/>`;
    else if (fc === 'contactor') s += `<path d="M -5 -10 A 5 5 0 0 0 5 -10" ${S}/>`;
    if (fc === 'rcd' || fc === 'rcbo') s += `<ellipse cx="0" cy="19" rx="8" ry="3.5" ${S}/>` + l(8, 19, 14, 19, D) + l(14, 19, 14, 0, D) + l(14, 0, -5, 0, D);
    return s;
  }
  if (fc === 'spd') {
    return l(0, -26, 0, -12) + `<rect x="-7" y="-12" width="14" height="22" ${S}/>` + l(-7, 10, 7, -12) + l(0, 10, 0, 18) + l(-8, 18, 8, 18) + l(-5, 21, 5, 21) + l(-2, 24, 2, 24);
  }
  const letter = fc === 'meter' ? 'kWh' : fc === 'voltageRelay' ? 'U' : fc === 'timer' ? 't' : fc === 'impulseRelay' ? 'K' : fc === 'fuse' ? '' : '?';
  let s = l(0, -26, 0, -12) + l(0, 12, 0, 26) + `<rect x="-14" y="-12" width="28" height="24" ${S}/>`;
  if (letter) s += `<text x="0" y="4" text-anchor="middle" font-size="10" font-family="Arial, Helvetica, sans-serif" fill="currentColor">${letter}</text>`;
  if (fc === 'fuse') s += l(0, -12, 0, 12);
  return s;
}
