<script lang="ts">
  import { combBar, deviceFront, dinRail, FRONT_H, PANEL_M, RAIL_Y, ROW_PITCH, ROW_TOP, topScrewsX } from '../../docs/fronts';
  import { combColor } from '../../docs/drawings';
  // Enclosure front on DIN rails (B8), drawn in millimetres: 1 module = 17.5 mm.
  import { t } from '../../i18n/i18n.svelte';
  import { i18n } from '../../i18n/i18n.svelte';
  import { catalog } from '../../catalog/catalogStore.svelte';
  import { combs, MODULE_MM, moveOnRail, nudgeOnRail, placements, railBox, railCount, railFill, resetRails, terminalBars, type Placed } from '../../schema/rails';
  import { params } from '../../schema/topology';
  import type { Device } from '../../model/types';
  import type { Editor } from './editor.svelte';
  import { num } from './format';

  let { editor }: { editor: Editor } = $props();
  const project = $derived(editor.project);
  const panelNo = $derived(editor.panelNo);
  const panel = $derived(project.panels.find((p) => p.panelNo === panelNo)!);
  const box = $derived(railBox(project, panelNo, catalog.items));
  const placed = $derived(placements(project, panelNo, catalog.items));
  const rails = $derived(railCount(project, panelNo, catalog.items, placed));
  const fill = $derived(railFill(project, panelNo, catalog.items));
  const combList = $derived(combs(project, panelNo, catalog.items, placed));
  const bars = $derived(terminalBars(project, panelNo));
  const enclosures = $derived(catalog.items.filter((i) => i.functionClass === 'enclosure'));
  const selId = $derived(editor.selection?.kind === 'device' ? editor.selection.id : undefined);
  const overflow = $derived(placed.filter((p) => p.overflow));

  // geometry, mm
  // Real proportions (docs/fronts.ts): body 85 mm, rail pitch 125 mm, 1 module = 17.5 mm.
  const M = PANEL_M;
  const ROW = ROW_PITCH;
  const TOP = ROW_TOP; // device top inside a row
  const H = FRONT_H;
  const W = $derived(Math.max(box.modulesPerRow, ...placed.map((p) => p.slot + p.modules)) * MODULE_MM);
  const width = $derived(W + 2 * M);
  const height = $derived(rails * ROW + 2 * M);
  const encW = $derived(box.modulesPerRow * MODULE_MM + 2 * M);
  const encH = $derived((box.known ? box.rows : rails) * ROW + 2 * M);
  const xOf = (slot: number) => M + slot * MODULE_MM;
  const yOf = (rail: number) => M + (rail - 1) * ROW;

  const designation = (d: Device) => editor.designations.get(d.id) ?? '';
  function labelOf(d: Device): string {
    if (d.label) return d.label;
    const g = project.groups.find((x) => x.panelNo === panelNo && x.protectionIds[0] === d.id);
    return g ? g.name : '';
  }

  // drag (mouse / pen only; phone uses the arrows)
  let svgEl = $state<SVGSVGElement>();
  let drag = $state<{ id: string; x0: number; y0: number; rail: number; slot: number; tRail: number; tSlot: number; moved: boolean } | undefined>();
  function toMm(e: PointerEvent) {
    const m = svgEl?.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  }
  function down(e: PointerEvent, p: Placed) {
    e.stopPropagation();
    editor.selection = { kind: 'device', id: p.device.id };
    if (e.pointerType === 'touch' || e.button !== 0) return;
    const pt = toMm(e);
    drag = { id: p.device.id, x0: pt.x, y0: pt.y, rail: p.rail, slot: p.slot, tRail: p.rail, tSlot: p.slot, moved: false };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (!drag) return;
    const pt = toMm(e);
    const tSlot = Math.max(0, drag.slot + Math.round((pt.x - drag.x0) / MODULE_MM));
    const tRail = Math.max(1, drag.rail + Math.round((pt.y - drag.y0) / ROW));
    drag.moved ||= Math.abs(pt.x - drag.x0) > 3 || Math.abs(pt.y - drag.y0) > 3;
    drag.tSlot = tSlot;
    drag.tRail = tRail;
  }
  function up() {
    const d = drag;
    drag = undefined;
    if (!d || !d.moved || (d.tRail === d.rail && d.tSlot === d.slot)) return;
    moveOnRail(project, panelNo, catalog.items, d.id, d.tRail, d.tSlot);
    editor.changed();
  }
  function nudge(dir: 'left' | 'right' | 'up' | 'down') {
    if (!selId) return;
    nudgeOnRail(project, panelNo, catalog.items, selId, dir);
    editor.changed();
  }
  function onKey(e: KeyboardEvent) {
    const el = e.target as HTMLElement | null;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); editor.undo(); }
    else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); editor.redo(); }
    else if (e.key === 'Escape') editor.selection = null;
    else if (selId && e.key.startsWith('Arrow')) {
      e.preventDefault();
      nudge(e.key === 'ArrowLeft' ? 'left' : e.key === 'ArrowRight' ? 'right' : e.key === 'ArrowUp' ? 'up' : 'down');
    }
  }

  // enclosure choice: catalog, custom, none
  const encValue = $derived(panel.enclosureRef ?? (panel.enclosureCustom ? '__custom' : ''));
  function setEnclosure(v: string) {
    if (v === '__custom') { delete panel.enclosureRef; panel.enclosureCustom ??= { rows: Math.max(1, rails), modulesPerRow: box.modulesPerRow }; }
    else if (v) { panel.enclosureRef = v; delete panel.enclosureCustom; }
    else { delete panel.enclosureRef; delete panel.enclosureCustom; }
    editor.changed();
  }
  function setCustom(field: 'rows' | 'modulesPerRow', value: string) {
    const n = num(value);
    if (!panel.enclosureCustom || n === undefined || n < 1 || n > 60) return;
    panel.enclosureCustom[field] = Math.round(n);
    editor.changed();
  }
  const ghost = $derived(drag?.moved ? placed.find((p) => p.device.id === drag!.id) : undefined);
</script>

<svelte:window onkeydown={onKey} />
<div class="rail-view">
  <div class="tools">
    <button class="ghost tb" title="Ctrl+Z" disabled={!editor.canUndo} onclick={() => editor.undo()}>↶</button>
    <button class="ghost tb" title="Ctrl+Y" disabled={!editor.canRedo} onclick={() => editor.redo()}>↷</button>
    <button class="ghost small-btn" onclick={() => { resetRails(project, panelNo); editor.changed(); }}>{t('layout.auto')}</button>
    <label class="enc">{t('layout.enclosure')}
      <select value={encValue} onchange={(e) => setEnclosure(e.currentTarget.value)}>
        <option value="">{t('panel.noEnclosure')}</option>
        {#each enclosures as e (e.id)}<option value={e.id}>{e.names[i18n.lang]}</option>{/each}
        <option value="__custom">{t('layout.custom')}</option>
      </select>
    </label>
    {#if panel.enclosureCustom && !panel.enclosureRef}
      <label class="num-in">{t('layout.rows')}<input inputmode="numeric" value={panel.enclosureCustom.rows} onchange={(e) => setCustom('rows', e.currentTarget.value)} /></label>
      <label class="num-in">{t('layout.perRow')}<input inputmode="numeric" value={panel.enclosureCustom.modulesPerRow} onchange={(e) => setCustom('modulesPerRow', e.currentTarget.value)} /></label>
    {/if}
    <span class="arrows">
      <button class="ghost tb" title={t('layout.left')} disabled={!selId} onclick={() => nudge('left')}>←</button>
      <button class="ghost tb" title={t('layout.up')} disabled={!selId} onclick={() => nudge('up')}>↑</button>
      <button class="ghost tb" title={t('layout.down')} disabled={!selId} onclick={() => nudge('down')}>↓</button>
      <button class="ghost tb" title={t('layout.right')} disabled={!selId} onclick={() => nudge('right')}>→</button>
    </span>
  </div>

  <p class="small fill" class:warn={fill.capacity > 0 && fill.fill > 0.8}>
    {#if fill.capacity}
      {t('layout.fill', { used: fill.used, capacity: fill.capacity, fill: Math.round(fill.fill * 100), free: fill.free })}{#if fill.fill > 0.8}; {t('layout.reserveLow')}{/if}
    {:else}
      {t('layout.used', { used: fill.used })}. {t('layout.noEnclosure', { n: box.modulesPerRow })}
    {/if}
  </p>
  {#if overflow.length}<p class="small overflow">{t('layout.overflow', { list: overflow.map((p) => designation(p.device)).join(', ') })}</p>{/if}
  <p class="small muted pc-only">{t('layout.hintPc')}</p>
  <p class="small muted phone-only">{t('layout.hintPhone')}</p>

  {#if placed.length === 0}
    <p class="muted">{t('layout.empty')}</p>
  {:else}
    <div class="svg-wrap">
      <svg bind:this={svgEl} viewBox="0 0 {width} {height}" style:max-width="{width * 3.2}px" role="img" aria-label={t('tab.layout')}
        onpointermove={move} onpointerup={up} onpointercancel={() => (drag = undefined)} onpointerdown={() => (editor.selection = null)}>
        <rect x="2" y="2" width={encW - 4} height={encH - 4} rx="6" class="enclosure" class:custom={!box.known} />
        {#each Array.from({ length: rails }, (_, i) => i + 1) as r (r)}
          {@html dinRail(M - 6, yOf(r) + TOP + RAIL_Y, box.modulesPerRow * MODULE_MM + 12, box.known && r > box.rows ? '#f0c4bf' : undefined)}
          <text x="3" y={yOf(r) + TOP + RAIL_Y + 2} class="rail-no">{r}</text>
        {/each}
        {#each placed as p (p.device.id)}
          {@const d = p.device}
          {@const w = p.modules * MODULE_MM}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <g transform="translate({xOf(p.slot)} {yOf(p.rail) + TOP})" class="dev" class:sel={selId === d.id} class:over={p.overflow}
            class:lifted={drag?.moved && drag.id === d.id} onpointerdown={(e) => down(e, p)} data-id={d.id}>
            {@html deviceFront({ fc: d.functionClass, modules: p.modules, params: params(d, catalog.items), designation: designation(d), label: labelOf(d) })}
            <rect width={w} height={H} rx="1.6" class="body" />
          </g>
        {/each}
        {#each combList as c, i (c.feederId + '-' + c.rail + '-' + c.slot)}
          {@const xs = placed.filter((p) => c.deviceIds.includes(p.device.id) && p.device.id !== c.feederId).flatMap((p) => topScrewsX(p.device.functionClass, p.modules, params(p.device, catalog.items).poles).map((x) => xOf(p.slot) + x))}
          <g transform="translate(0 {yOf(c.rail) + TOP})" class="comb">{@html combBar(combColor(i), c.poles, xs)}</g>
        {/each}
        {#if ghost && drag}
          <rect x={xOf(drag.tSlot) + 0.4} y={yOf(drag.tRail) + TOP} width={ghost.modules * MODULE_MM - 0.8} height={H} rx="1.5" class="ghost-box" />
        {/if}
      </svg>
    </div>
  {/if}

  <div class="summary small">
    <p><b>{t('layout.combs')}:</b>
      {#if combList.length === 0}{t('layout.noCombs')}{/if}
    </p>
    {#if combList.length}
      <ul>{#each combList as c, i (i)}<li><span class="sw" style:background={combColor(i)}></span>{t('layout.comb', { poles: c.poles, modules: c.modules, feeder: editor.designations.get(c.feederId) ?? '?', rail: c.rail })}</li>{/each}</ul>
    {/if}
    <p><b>{t('layout.terminals')}:</b></p>
    <ul>
      {#each bars as b, i (i)}
        <li>{b.kind === 'PE' ? t('layout.termPE', { n: b.clamps }) : b.feederId ? t('layout.termN', { feeder: editor.designations.get(b.feederId) ?? '?', n: b.clamps }) : t('layout.termNInput', { n: b.clamps })}</li>
      {/each}
    </ul>
  </div>
</div>

<style>
  .rail-view { display: grid; gap: 6px; min-width: 0; }
  .tools { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .tb { min-width: 34px; padding: 4px 8px; }
  .enc, .num-in { display: flex; gap: 4px; align-items: center; font-size: .85rem; }
  .num-in input { width: 52px; }
  .arrows { display: inline-flex; gap: 2px; }
  .fill { margin: 0; }
  .fill.warn { color: #9a5b00; font-weight: 600; }
  .overflow { color: #b3261e; margin: 0; }
  .svg-wrap { overflow-x: auto; border: 1px solid var(--line); border-radius: 8px; background: #fafafa; }
  svg { width: 100%; height: auto; display: block; touch-action: pan-y; user-select: none; }
  .enclosure { fill: #fff; stroke: #777; stroke-width: 1.2; }
  .enclosure.custom { stroke-dasharray: 6 4; }
  .rail-no { font-size: 7px; fill: #888; }
  .comb { opacity: .9; pointer-events: none; }
  .dev { cursor: grab; }
  .dev .body { fill: transparent; stroke: none; }
  .dev.sel .body { stroke: var(--accent, #1a73e8); stroke-width: 1.6; }
  .dev.over .body { stroke: #b3261e; stroke-width: 1.4; fill: rgba(179, 38, 30, .12); }
  .dev.lifted { opacity: .35; }
  .ghost-box { fill: none; stroke: var(--accent, #1a73e8); stroke-width: 1.2; stroke-dasharray: 3 2; pointer-events: none; }
  .summary ul { margin: 0 0 6px; padding-left: 18px; }
  .summary p { margin: 4px 0; }
  .sw { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 6px; vertical-align: middle; }
  .phone-only { display: none; }
  @media (max-width: 699px) { .pc-only { display: none; } .phone-only { display: block; } }
</style>
