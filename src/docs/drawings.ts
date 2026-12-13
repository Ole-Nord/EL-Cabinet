// Drawing documents (B11) as SVG bodies in the document language:
// single-line diagram, panel structure, panel front, plan of load points, labels.
import type { CatalogItem } from '../catalog/types';
import { tr } from '../i18n/dict';
import type { Device, Lang, LoadPoint, Project, Room } from '../model/types';
import { groupCurrent, panelDemandKW, panelLoadKW, round1 } from '../schema/calc';
import { COL_W, layoutPanel } from '../schema/layout';
import { profileCodes, projectDesignations } from '../schema/marking';
import { panelTree } from '../schema/panels';
import { groupColor, kindInfo, pointGroup, DEFAULT_ROOM_H, DEFAULT_ROOM_W } from '../schema/points';
import { combs, MODULE_MM, placements, railBox, railCount, terminalBars } from '../schema/rails';
import { cableOf, feederGroup, groupDevice, params } from '../schema/topology';
import { shortParams } from '../ui/editor/format';
import { ICON_PATHS } from '../ui/plan/icons';
import { clip, esc, fits, fmt, INK, line, rect, text } from './svg';
import { symbolSvg } from './symbols';

/** A drawing in its own units; the sheet scales it into the drawing field. */
export interface Body {
  w: number;
  h: number;
  svg: string;
}

const L = tr;
const units = (lang: Lang) => ({ kw: L(lang, 'doc.unit.kw'), a: L(lang, 'doc.unit.a'), m: L(lang, 'doc.unit.m') });

/** Purpose label of a device: its own label, else the name of its group (B5). */
export function labelOf(project: Project, d: Device): string {
  if (d.label) return d.label;
  const g = project.groups.find((x) => x.panelNo === d.panelNo && x.protectionIds[0] === d.id);
  return g ? g.name : '';
}

// ---------------------------------------------------------------- single-line diagram

export function diagramBody(project: Project, panelNo: number, catalog: CatalogItem[], lang: Lang): Body {
  const lay = layoutPanel(project, panelNo);
  const des = projectDesignations(project);
  const u = units(lang);
  const panel = project.panels.find((p) => p.panelNo === panelNo);
  const es = project.earthingSystem;
  const rText = project.earthResistanceOhm !== undefined ? L(lang, 'earth.r', { r: project.earthResistanceOhm }) : L(lang, 'earth.rUnset');
  const t = (x: number, y: number, s: string, o: Parameters<typeof text>[3] = {}) => text(x, y, s, { size: 10.5, ...o });
  const out: string[] = [];

  // earthing block (B5)
  const e: string[] = [t(0, 10, `${L(lang, 'earth.title')}: ${es}`, { bold: true })];
  const w = (x1: number, y1: number, x2: number, y2: number) => line(x1, y1, x2, y2, 1.6);
  const ground = (x: number, y: number) => w(x - 8, y, x + 8, y) + w(x - 5, y + 4, x + 5, y + 4) + w(x - 2, y + 8, x + 2, y + 8);
  if (es === 'TN-C-S') {
    e.push(t(0, 30, 'PEN'), w(26, 26, 60, 26), `<circle cx="60" cy="26" r="2.5" fill="${INK}"/>`, w(60, 26, 90, 16), t(94, 19, 'N'), w(60, 26, 90, 38), t(94, 42, `PE → ${L(lang, 'earth.gzsh')}`));
    e.push(t(74, 74, `${L(lang, 'earth.split')}; ${L(lang, 'earth.repeat')}, ${rText}`), w(60, 28, 60, 70), ground(60, 70));
  } else if (es === 'TN-S') {
    e.push(t(0, 30, 'N'), w(14, 26, 90, 26), t(0, 48, 'PE'), w(18, 44, 90, 44), t(94, 48, L(lang, 'earth.gzsh')));
  } else {
    e.push(t(0, 30, 'N'), w(14, 26, 90, 26), t(0, 48, 'PE'), w(18, 44, 60, 44), w(60, 44, 60, 64), ground(60, 64));
    e.push(t(74, 48, `${L(lang, 'earth.gzsh')} — ${L(lang, 'earth.conductor')} — ${L(lang, 'earth.electrode')}, ${rText}`));
  }
  out.push(`<g transform="translate(12 12)">${e.join('')}</g>`);

  // supply
  const feeder = panel?.feederCableId ? project.cables.find((c) => c.id === panel.feederCableId) : undefined;
  out.push(rect(lay.inputX - 50, lay.inputY - 62, 100, 26, { rx: 4, sw: 1 }));
  out.push(t(lay.inputX, lay.inputY - 45, L(lang, 'panel.start'), { anchor: 'middle', bold: true }));
  if (feeder) {
    const from = panel?.parentPanelNo !== undefined ? `${des.get(feeder.id) ?? ''} ← ${L(lang, 'doc.panel')} ${panel.parentPanelNo} · ` : '';
    out.push(t(lay.inputX + 56, lay.inputY - 45, `${from}${feeder.type} ${feeder.cores}×${feeder.sectionMm2}${feeder.lengthM ? `, ${feeder.lengthM} ${u.m}` : ''}`));
  }
  out.push(w(lay.inputX, lay.inputY - 36, lay.inputX, lay.inputY - 26));

  for (const s of lay.wires) out.push(w(s[0], s[1], s[2], s[3]));
  for (const n of lay.nodes) {
    if (n.device.detached) continue;
    out.push(`<g transform="translate(${n.x} ${n.y})" color="${INK}">${symbolSvg(n.device.functionClass)}</g>`);
    out.push(text(n.x + 18, n.y - 8, des.get(n.device.id) ?? '', { size: 12, bold: true, mono: true }));
    out.push(t(n.x + 18, n.y + 6, shortParams(n.device.functionClass, params(n.device, catalog))));
    if (n.device.label) out.push(t(n.x + 18, n.y + 19, clip(n.device.label, 20), { italic: true }));
  }
  for (const g of lay.groups) {
    const c = cableOf(project, g.group);
    const i = groupCurrent(g.group);
    const x = g.x - COL_W / 2 + 10;
    out.push(rect(g.x - COL_W / 2 + 4, g.y + 6, COL_W - 8, 112, { rx: 4, stroke: '#8a96a3', sw: 0.8 }));
    out.push(t(x, g.y + 22, `${g.group.groupNo}. ${c ? (des.get(c.id) ?? '') : ''}`, { bold: true }));
    out.push(t(x, g.y + 36, clip(g.group.name || L(lang, 'group.unnamed', { n: g.group.groupNo }), 18)));
    out.push(t(x, g.y + 50, g.group.feedsPanelNo !== undefined ? L(lang, 'doc.feedsPanel', { n: g.group.feedsPanelNo }) : clip(L(lang, `purpose.${g.group.purpose}`), 18)));
    out.push(t(x, g.y + 64, `P ${g.group.loadKW ?? '—'} ${u.kw} · I ${i !== undefined ? round1(i) : '—'} ${u.a}`));
    out.push(t(x, g.y + 78, project.phases === 3 ? (g.group.phase === '3ph' ? '3~' : g.group.phase) : 'L1'));
    if (c) {
      out.push(t(x, g.y + 92, clip(`${c.type} ${c.cores}×${c.sectionMm2}`, 18)));
      out.push(t(x, g.y + 106, c.lengthM !== undefined ? `${c.lengthM} ${u.m}` : `— ${u.m}`));
    }
  }
  // panel totals under the drawing
  const y = lay.height + 4;
  out.push(t(12, y, `${L(lang, 'doc.loadInstalled', { kw: fmt(panelLoadKW(project, panelNo)) })} · ${L(lang, 'doc.loadDemand', { kw: fmt(panelDemandKW(project, panelNo)) })}`));
  return { w: lay.width, h: lay.height + 12, svg: out.join('') };
}

// ---------------------------------------------------------------- panel structure

export function structureBody(project: Project, catalog: CatalogItem[], lang: Lang): Body {
  const des = projectDesignations(project);
  const u = units(lang);
  const nodes = panelTree(project);
  const BW = 150;
  const BH = 46;
  const DX = 190;
  const DY = 70;
  const out: string[] = [];
  const pos = new Map<number, { x: number; y: number }>();
  nodes.forEach((n, i) => pos.set(n.panel.panelNo, { x: 10 + n.depth * DX, y: 10 + i * DY }));
  for (const n of nodes) {
    const p = n.panel;
    const { x, y } = pos.get(p.panelNo)!;
    const parent = p.parentPanelNo !== undefined ? pos.get(p.parentPanelNo) : undefined;
    if (parent) {
      const px = parent.x + 20;
      out.push(line(px, parent.y + BH, px, y + BH / 2, 1.2), line(px, y + BH / 2, x, y + BH / 2, 1.2));
      const fg = feederGroup(project, p.panelNo);
      const cab = p.feederCableId ? project.cables.find((c) => c.id === p.feederCableId) : undefined;
      const dev = fg ? groupDevice(project, fg) : undefined;
      const parts = [
        cab ? des.get(cab.id) ?? '' : '',
        dev ? `${des.get(dev.id) ?? ''} ${shortParams(dev.functionClass, params(dev, catalog))}` : '',
        cab ? `${cab.type} ${cab.cores}×${cab.sectionMm2}${cab.lengthM !== undefined ? `, ${cab.lengthM} ${u.m}` : ''}` : '',
      ].filter(Boolean);
      out.push(text(px + 6, y + BH / 2 - 4, parts.join(' · '), { size: 9 }));
    }
    out.push(rect(x, y, BW, BH, { rx: 3, sw: 1.2 }));
    out.push(text(x + 6, y + 14, clip(`[${p.panelNo}] ${p.name}`, 26), { size: 11, bold: true }));
    out.push(text(x + 6, y + 27, clip(`${L(lang, `panel.role.${p.role}`)}${p.room ? ` · ${p.room}` : ''}`, 30), { size: 9 }));
    out.push(text(x + 6, y + 39, `P ${fmt(panelLoadKW(project, p.panelNo))} / ${fmt(panelDemandKW(project, p.panelNo))} ${u.kw}`, { size: 9 }));
  }
  const maxDepth = Math.max(0, ...nodes.map((n) => n.depth));
  const w = 20 + maxDepth * DX + BW + 220;
  const h = 20 + nodes.length * DY;
  out.push(text(10, h + 4, L(lang, 'doc.structure.legend', { kw: u.kw }), { size: 8, fill: '#3d4a57' }));
  return { w, h: h + 10, svg: out.join('') };
}

// ---------------------------------------------------------------- panel front (layout)

const LEVER = new Set(['mcb', 'rcbo', 'rcd', 'switchDisconnector', 'loadSwitch']);
const combColor = (i: number) => `hsl(${(i * 67 + 200) % 360} 70% 45%)`;

/** Front of the panel in millimetres (1 module = 17.5 mm, B8). */
export function layoutBody(project: Project, panelNo: number, catalog: CatalogItem[], lang: Lang): Body {
  const M = 14;
  const ROW = 128;
  const TOP = 22;
  const H = 86;
  const des = projectDesignations(project);
  const box = railBox(project, panelNo, catalog);
  const placed = placements(project, panelNo, catalog);
  const rails = railCount(project, panelNo, catalog, placed);
  const combList = combs(project, panelNo, catalog, placed);
  const W = Math.max(box.modulesPerRow, ...placed.map((p) => p.slot + p.modules)) * MODULE_MM;
  const xOf = (slot: number) => M + slot * MODULE_MM;
  const yOf = (rail: number) => M + (rail - 1) * ROW;
  const encW = box.modulesPerRow * MODULE_MM + 2 * M;
  const encH = (box.known ? box.rows : rails) * ROW + 2 * M;
  const out: string[] = [rect(2, 2, encW - 4, encH - 4, { rx: 6, sw: 1.2, fill: '#f4f6f8', ...(box.known ? {} : { dash: '6 4' }) })];
  for (let r = 1; r <= rails; r++) {
    out.push(rect(M - 6, yOf(r) + TOP + 25, box.modulesPerRow * MODULE_MM + 12, 35, { fill: '#d7dde3', stroke: '#9aa5b1', sw: 0.6 }));
    out.push(text(5, yOf(r) + TOP + 47, r, { size: 7, fill: '#6b7785' }));
  }
  combList.forEach((c, i) => {
    out.push(rect(xOf(c.slot) + 1, yOf(c.rail) + 6, c.modules * MODULE_MM - 2, 9, { rx: 2, fill: combColor(i), stroke: 'none' }));
    out.push(text(xOf(c.slot) + 3, yOf(c.rail) + 13.2, c.poles, { size: 6, fill: '#fff', bold: true }));
  });
  for (const p of placed) {
    const d = p.device;
    const w = p.modules * MODULE_MM - 0.8;
    const x0 = xOf(p.slot) + 0.4;
    const y0 = yOf(p.rail) + TOP;
    const g: string[] = [rect(0, 0, w, H, { rx: 1.5, fill: '#fff', stroke: '#5b6774', sw: 0.6 })];
    const dn = des.get(d.id) ?? '';
    g.push(text(w / 2, 11, dn, { size: Math.min(7, (w - 1.5) / Math.max(1, dn.length * 0.62)), bold: true, anchor: 'middle', mono: true }));
    if (LEVER.has(d.functionClass)) g.push(rect(3, 32, w - 6, 15, { rx: 2, fill: '#2b3440', stroke: 'none' }));
    else if (d.functionClass === 'meter') g.push(rect(3, 20, w - 6, 14, { rx: 1, fill: '#cfe3d4', stroke: '#5b6774', sw: 0.4 }));
    else g.push(rect(4, 22, w - 8, 10, { rx: 1, fill: '#e8ecef', stroke: '#5b6774', sw: 0.4 }));
    g.push(text(w / 2, 60, clip(shortParams(d.functionClass, params(d, catalog)), Math.floor(w / 2.6)), { size: 5.5, anchor: 'middle' }));
    g.push(text(w / 2, 76, clip(labelOf(project, d), Math.floor(w / 2.2)), { size: 5, anchor: 'middle', fill: '#3d4a57' }));
    out.push(`<g transform="translate(${x0} ${y0})">${g.join('')}</g>`);
  }
  // summary: combs and terminals
  let y = encH + 12;
  const lines: string[] = [];
  combList.forEach((c) => lines.push(L(lang, 'layout.comb', { poles: c.poles, modules: c.modules, feeder: des.get(c.feederId) ?? '?', rail: c.rail })));
  for (const b of terminalBars(project, panelNo)) {
    lines.push(b.kind === 'PE' ? L(lang, 'layout.termPE', { n: b.clamps }) : b.feederId ? L(lang, 'layout.termN', { feeder: des.get(b.feederId) ?? '?', n: b.clamps }) : L(lang, 'layout.termNInput', { n: b.clamps }));
  }
  for (const s of lines) { out.push(text(M, y, s, { size: 7 })); y += 10; }
  const width = Math.max(W + 2 * M, encW, 200);
  return { w: width, h: y, svg: out.join('') };
}

// ---------------------------------------------------------------- plan of load points

/** Point glyph: Material Symbols icon in a circle, or a simplified GOST-style symbol. */
export function pointGlyph(p: Pick<LoadPoint, 'kind'>, color: string, ugo: boolean, code: string): string {
  const s = `stroke="${color}" stroke-width="2.5"`;
  if (!ugo) {
    return `<circle r="17" fill="#fff" stroke="${color}" stroke-width="3"/><g transform="translate(-12 -12) scale(0.025) translate(0 960)" fill="${color}">${ICON_PATHS[p.kind].map((d) => `<path d="${d}"/>`).join('')}</g>`;
  }
  if (p.kind === 'socket' || p.kind === 'socket2') {
    return `<path d="M -12 2 A 12 12 0 0 1 12 2 Z" fill="#fff" ${s}/><line x1="0" y1="-10" x2="0" y2="-18" ${s}/>${p.kind === 'socket2' ? `<line x1="-6" y1="-9" x2="-6" y2="-17" ${s}/>` : ''}`;
  }
  if (p.kind === 'light' || p.kind === 'outdoorLight') {
    return `<circle r="11" fill="#fff" ${s}/><line x1="-8" y1="-8" x2="8" y2="8" ${s}/><line x1="-8" y1="8" x2="8" y2="-8" ${s}/>`;
  }
  if (p.kind === 'switch') return `<circle r="5" fill="#fff" ${s}/><line x1="3" y1="-4" x2="12" y2="-15" ${s}/>`;
  return `<circle r="14" fill="#fff" ${s}/>${text(0, 4, code, { size: 11, bold: true, anchor: 'middle', fill: color })}`;
}

/** Plan of one room, 100 units per metre, with a legend of groups. */
export function planBody(project: Project, room: Room, ugo: boolean, lang: Lang): Body {
  const S = 100;
  const W = (room.widthM ?? DEFAULT_ROOM_W) * S;
  const H = (room.heightM ?? DEFAULT_ROOM_H) * S;
  const des = projectDesignations(project);
  const codes = profileCodes(project);
  const out: string[] = [];
  if (room.backgroundAsset) out.push(`<image href="${esc(room.backgroundAsset)}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none" opacity="0.6"/>`);
  for (let x = 100; x < W; x += 100) out.push(line(x, 0, x, H, 0.6, '#dfe4e9'));
  for (let y = 100; y < H; y += 100) out.push(line(0, y, W, y, 0.6, '#dfe4e9'));
  out.push(rect(0, 0, W, H, { sw: 4 }));
  out.push(text(0, -8, `${room.name} · ${room.widthM ?? DEFAULT_ROOM_W} × ${room.heightM ?? DEFAULT_ROOM_H} ${L(lang, 'doc.unit.m')}`, { size: 14, bold: true }));
  const points = project.loadPoints.filter((p) => p.roomId === room.id);
  const used = new Map<string, { color: string; label: string }>();
  for (const p of points) {
    const g = pointGroup(project, p);
    const color = g ? groupColor(g.panelNo, g.groupNo) : '#8a96a3';
    if (g) used.set(`${g.panelNo}.${g.groupNo}`, { color, label: `${g.panelNo}.${g.groupNo} ${g.name}` });
    out.push(`<g transform="translate(${p.x * S} ${p.y * S})">${pointGlyph(p, color, ugo, codes[kindInfo(p.kind).fc])}${text(0, 32, des.get(p.id) ?? '', { size: 10, anchor: 'middle', bold: true })}${p.powerKW !== undefined ? text(0, 44, `${p.powerKW} ${L(lang, 'doc.unit.kw')}`, { size: 9, anchor: 'middle', fill: '#3d4a57' }) : ''}</g>`);
  }
  // legend under the plan
  let y = H + 40;
  out.push(text(0, y, L(lang, 'doc.plan.legend'), { size: 12, bold: true }));
  for (const [, v] of [...used].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))) {
    y += 18;
    out.push(rect(0, y - 10, 14, 10, { fill: v.color, stroke: 'none' }), text(20, y - 1, v.label, { size: 11 }));
  }
  if (points.some((p) => !pointGroup(project, p))) {
    y += 18;
    out.push(rect(0, y - 10, 14, 10, { fill: '#8a96a3', stroke: 'none' }), text(20, y - 1, L(lang, 'doc.plan.noGroup'), { size: 11 }));
  }
  return { w: Math.max(W, 400) + 40, h: y + 50, svg: `<g transform="translate(20 30)">${out.join('')}</g>` };
}

// ---------------------------------------------------------------- labels for stickers

export interface LabelCell {
  des: string;
  label: string;
  /** Width in mm = modules × 17.5. */
  w: number;
}

/** Sticker cells of a panel, rail by rail (B11 "Лист маркировки для наклеек"). */
export function labelRows(project: Project, panelNo: number, catalog: CatalogItem[]): LabelCell[][] {
  const des = projectDesignations(project);
  const placed = placements(project, panelNo, catalog);
  const rows: LabelCell[][] = [];
  for (const p of [...placed].sort((a, b) => a.rail - b.rail || a.slot - b.slot)) {
    (rows[p.rail - 1] ??= []).push({ des: des.get(p.device.id) ?? '', label: labelOf(project, p.device), w: p.modules * MODULE_MM });
  }
  return rows.filter(Boolean);
}

/** One rail of sticker cells drawn at the origin, wrapped to a width (mm). */
export function labelBlock(cells: LabelCell[], width: number, title: string): { svg: string; h: number } {
  const CELL_H = 12;
  const out: string[] = [text(0, 3.5, title, { size: 3, fill: '#6b7785' })];
  let x = 0;
  let y = 5;
  for (const c of cells) {
    const w = Math.min(c.w, width);
    if (x > 0 && x + w > width + 0.01) { x = 0; y += CELL_H; }
    out.push(rect(x, y, w, CELL_H, { sw: 0.15, stroke: '#6b7785', dash: '1 1' }));
    out.push(text(x + w / 2, y + 4.6, clip(c.des, fits(w - 1, 3.4)), { size: 3.4, bold: true, anchor: 'middle', mono: true }));
    out.push(text(x + w / 2, y + 9.4, clip(c.label, fits(w - 1, 2.6)), { size: 2.6, anchor: 'middle' }));
    x += w;
  }
  return { svg: out.join(''), h: y + CELL_H + 4 };
}
