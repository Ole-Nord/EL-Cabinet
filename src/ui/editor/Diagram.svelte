<script lang="ts">
  import { tk, t } from '../../i18n/i18n.svelte';
  import { groupCurrent, round1 } from '../../schema/calc';
  import { COL_W, GRID, layoutPanel, moveSubtree, snap, subtreeIds, type Layout } from '../../schema/layout';
  import { cableOf, params } from '../../schema/topology';
  import { catalog } from '../../catalog/catalogStore.svelte';
  import type { Editor } from './editor.svelte';
  import type { AddKind } from '../../schema/edit';
  import { shortParams } from './format';
  import Symbol from './Symbol.svelte';

  let { editor }: { editor: Editor } = $props();

  const project = $derived(editor.project);
  const layout = $derived(layoutPanel(project, editor.panelNo));
  const panel = $derived(project.panels.find((p) => p.panelNo === editor.panelNo));
  const feeder = $derived(panel?.feederCableId ? project.cables.find((c) => c.id === panel.feederCableId) : undefined);
  const sel = $derived(editor.selection);
  const es = $derived(project.earthingSystem);
  const rText = $derived(project.earthResistanceOhm !== undefined ? t('earth.r', { r: project.earthResistanceOhm }) : t('earth.rUnset'));

  // Dragging (PC only, B1): mouse/pen moves a device or a group label on the grid;
  // Shift + drag moves the device with everything below it. Positions are written
  // live (wires follow), saved once on release.
  type Drag = { kind: 'device' | 'group'; key: string; x0: number; y0: number; ox: number; oy: number; base: Layout; ids: string[]; moved: boolean };
  let drag: Drag | undefined;
  let dragging = $state(false);
  let justDragged = false;

  function startDrag(e: PointerEvent, kind: 'device' | 'group', key: string, ox: number, oy: number) {
    if (e.pointerType === 'touch' || e.button !== 0) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const base = $state.snapshot(layout) as Layout;
    const ids = kind === 'device' ? (e.shiftKey ? subtreeIds(project, key) : [key]) : [];
    drag = { kind, key, x0: e.clientX, y0: e.clientY, ox, oy, base, ids, moved: false };
  }
  function moveDrag(e: PointerEvent) {
    if (!drag) return;
    const dx = e.clientX - drag.x0;
    const dy = e.clientY - drag.y0;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    dragging = true;
    const sx = snap(drag.ox + dx) - drag.ox;
    const sy = snap(drag.oy + dy) - drag.oy;
    if (drag.kind === 'device') moveSubtree(project, drag.base, drag.ids, sx, sy);
    else {
      const g = project.groups.find((x) => x.panelNo === editor.panelNo && String(x.groupNo) === drag!.key);
      if (g) g.diagram = { x: drag.ox + sx, y: drag.oy + sy };
    }
  }
  function up() {
    if (!drag) return;
    justDragged = drag.moved;
    if (drag?.moved) editor.changed();
    drag = undefined;
    dragging = false;
  }
  function select(s: typeof editor.selection) {
    // A finished drag is not a click.
    if (justDragged) { justDragged = false; return; }
    editor.selection = s;
  }

  // Palette drop (PC): onto a device = fed from it, onto empty space = not connected (R14).
  let svgEl: SVGSVGElement | undefined = $state();
  const svgPoint = (e: { clientX: number; clientY: number }) => {
    const r = svgEl!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const deviceAt = (e: { clientX: number; clientY: number }) =>
    (document.elementFromPoint(e.clientX, e.clientY)?.closest('g.dev') as SVGGElement | null)?.dataset.id;
  function onDragOver(e: DragEvent) {
    if (e.dataTransfer?.types.includes('application/x-panel-kind')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }
  }
  function onDrop(e: DragEvent) {
    const kind = e.dataTransfer?.getData('application/x-panel-kind');
    if (!kind) return;
    e.preventDefault();
    const target = deviceAt(e);
    const pt = svgPoint(e);
    editor.place(kind as AddKind, target, target ? undefined : { x: snap(pt.x), y: snap(pt.y) });
  }

  // Wiring (PC): drag from a device's output port (bottom) to another device's input.
  let wire = $state<{ from: string; x1: number; y1: number; x2: number; y2: number } | undefined>();
  function startWire(e: PointerEvent, from: string, x: number, y: number) {
    if (e.pointerType === 'touch' || e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    wire = { from, x1: x, y1: y, x2: x, y2: y };
  }
  function moveWire(e: PointerEvent) {
    if (!wire) return;
    const pt = svgPoint(e);
    wire.x2 = pt.x;
    wire.y2 = pt.y;
  }
  function endWire(e: PointerEvent) {
    if (!wire) return;
    e.stopPropagation();
    const to = deviceAt(e);
    const from = wire.from;
    wire = undefined;
    justDragged = true; // the click that follows is not a selection
    if (to && to !== from) {
      if (editor.connect(from, to)) editor.selection = { kind: 'device', id: to };
      else wireError = true;
      setTimeout(() => (wireError = false), 1600);
    }
  }
  let wireError = $state(false);

  function clip(s: string, n: number) {
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }
</script>

<div class="diagram-wrap" ondragover={onDragOver} ondrop={onDrop} role="application">
  {#if wireError}<p class="wire-err">{t('diagram.wireError')}</p>{/if}
  <svg bind:this={svgEl} width={layout.width} height={layout.height} viewBox="0 0 {layout.width} {layout.height}" role="img" aria-label={t('tab.diagram')} class:dragging>
    <defs>
      <pattern id="grid" width={GRID} height={GRID} patternUnits="userSpaceOnUse"><circle cx="0" cy="0" r="0.7" class="gdot" /></pattern>
    </defs>
    <rect x="0" y="0" width={layout.width} height={layout.height} fill="url(#grid)" class="grid" />
    <!-- Earthing block (B5) -->
    <g class="earth" transform="translate(12 12)">
      <text x="0" y="10" class="t-small b">{t('earth.title')}: {es}</text>
      {#if es === 'TN-C-S'}
        <text x="0" y="30" class="t-small">PEN</text>
        <line x1="26" y1="26" x2="60" y2="26" /><circle cx="60" cy="26" r="2.5" class="dot" />
        <line x1="60" y1="26" x2="90" y2="16" /><text x="94" y="19" class="t-small">N</text>
        <line x1="60" y1="26" x2="90" y2="38" /><text x="94" y="42" class="t-small">PE → {t('earth.gzsh')}</text>
        <text x="74" y="74" class="t-small">{t('earth.split')}; {t('earth.repeat')}, {rText}</text>
        <line x1="60" y1="28" x2="60" y2="70" /><line x1="52" y1="70" x2="68" y2="70" /><line x1="55" y1="74" x2="65" y2="74" /><line x1="58" y1="78" x2="62" y2="78" />
      {:else if es === 'TN-S'}
        <text x="0" y="30" class="t-small">N</text><line x1="14" y1="26" x2="90" y2="26" />
        <text x="0" y="48" class="t-small">PE</text><line x1="18" y1="44" x2="90" y2="44" /><text x="94" y="48" class="t-small">{t('earth.gzsh')}</text>
      {:else}
        <text x="0" y="30" class="t-small">N</text><line x1="14" y1="26" x2="90" y2="26" />
        <text x="0" y="48" class="t-small">PE</text><line x1="18" y1="44" x2="60" y2="44" />
        <line x1="60" y1="44" x2="60" y2="64" /><line x1="52" y1="64" x2="68" y2="64" /><line x1="55" y1="68" x2="65" y2="68" /><line x1="58" y1="72" x2="62" y2="72" />
        <text x="74" y="48" class="t-small">{t('earth.gzsh')} — {t('earth.conductor')} — {t('earth.electrode')}, {rText}</text>
        <text x="74" y="66" class="t-small warn">{t('earth.ttNote')}</text>
      {/if}
    </g>

    <!-- Supply / feeder -->
    <g
      class="hit"
      class:selected={sel?.kind === 'start'}
      role="button"
      tabindex="0"
      onclick={() => (editor.selection = { kind: 'start' })}
      onkeydown={(e) => e.key === 'Enter' && (editor.selection = { kind: 'start' })}
    >
      <rect x={layout.inputX - 50} y={layout.inputY - 62} width="100" height="26" rx="4" class="box" />
      <text x={layout.inputX} y={layout.inputY - 45} text-anchor="middle" class="t-small b">{t('panel.start')}</text>
      {#if feeder}
        <text x={layout.inputX + 56} y={layout.inputY - 45} class="t-small">{feeder.type} {feeder.cores}×{feeder.sectionMm2}{feeder.lengthM ? `, ${feeder.lengthM} м` : ''}</text>
      {/if}
      <line x1={layout.inputX} y1={layout.inputY - 36} x2={layout.inputX} y2={layout.inputY - 26} class="wire" />
    </g>

    {#each layout.wires as w, i (i)}
      <line x1={w[0]} y1={w[1]} x2={w[2]} y2={w[3]} class="wire" />
    {/each}

    {#each layout.nodes as n (n.device.id)}
      {@const p = params(n.device, catalog.items)}
      {@const level = editor.levelFor(n.device.id)}
      <g
        data-id={n.device.id}
        class:detached={!!n.device.detached}
        class="hit dev"
        class:selected={sel?.kind === 'device' && sel.id === n.device.id}
        class:error={level === 'error'}
        class:warning={level === 'warning'}
        role="button"
        tabindex="0"
        onpointerdown={(e) => startDrag(e, 'device', n.device.id, n.x, n.y)}
        onpointermove={moveDrag}
        onpointerup={up}
        onclick={() => select({ kind: 'device', id: n.device.id })}
        onkeydown={(e) => e.key === 'Enter' && (editor.selection = { kind: 'device', id: n.device.id })}
      >
        <rect x={n.x - 22} y={n.y - 28} width="44" height="56" class="halo" />
        <Symbol fc={n.device.functionClass} x={n.x} y={n.y} />
        <text x={n.x + 18} y={n.y - 8} class="t-des">{editor.designations.get(n.device.id) ?? ''}</text>
        <text x={n.x + 18} y={n.y + 6} class="t-small">{shortParams(n.device.functionClass, p)}</text>
        {#if n.device.label}<text x={n.x + 18} y={n.y + 19} class="t-label">{clip(n.device.label, 20)}</text>{/if}
        {#if level}<circle cx={n.x - 16} cy={n.y - 20} r="5" class="badge" />{/if}
        <circle cx={n.x} cy={n.y - 26} r="3.5" class="port in" />
        <circle
          cx={n.x}
          cy={n.y + 26}
          r="4.5"
          class="port out"
          role="button"
          tabindex="-1"
          aria-label={t('diagram.wireHint')}
          onpointerdown={(e) => startWire(e, n.device.id, n.x, n.y + 26)}
          onpointermove={moveWire}
          onpointerup={endWire}
        ><title>{t('diagram.wireHint')}</title></circle>
      </g>
    {/each}

    {#each layout.groups as g (g.group.groupNo)}
      {@const cable = cableOf(project, g.group)}
      {@const i = groupCurrent(g.group)}
      {@const level = editor.levelFor(undefined, g.group.groupNo)}
      <g
        class="hit grp"
        class:selected={sel?.kind === 'group' && sel.groupNo === g.group.groupNo}
        class:error={level === 'error'}
        class:warning={level === 'warning'}
        role="button"
        tabindex="0"
        onpointerdown={(e) => startDrag(e, 'group', String(g.group.groupNo), g.x, g.y)}
        onpointermove={moveDrag}
        onpointerup={up}
        onclick={() => select({ kind: 'group', groupNo: g.group.groupNo })}
        onkeydown={(e) => e.key === 'Enter' && (editor.selection = { kind: 'group', groupNo: g.group.groupNo })}
      >
        <rect x={g.x - COL_W / 2 + 4} y={g.y + 6} width={COL_W - 8} height="112" rx="4" class="box" />
        <text x={g.x - COL_W / 2 + 10} y={g.y + 22} class="t-small b">{g.group.groupNo}. {cable ? (editor.designations.get(cable.id) ?? '') : ''}</text>
        <text x={g.x - COL_W / 2 + 10} y={g.y + 36} class="t-small">{clip(g.group.name || t('group.unnamed', { n: g.group.groupNo }), 18)}</text>
        <text x={g.x - COL_W / 2 + 10} y={g.y + 50} class="t-small">{clip(tk(`purpose.${g.group.purpose}`), 18)}</text>
        <text x={g.x - COL_W / 2 + 10} y={g.y + 64} class="t-small">P {g.group.loadKW ?? '—'} кВт · I {i !== undefined ? round1(i) : '—'} А</text>
        <text x={g.x - COL_W / 2 + 10} y={g.y + 78} class="t-small">{project.phases === 3 ? g.group.phase : 'L1'}</text>
        {#if cable}
          <text x={g.x - COL_W / 2 + 10} y={g.y + 92} class="t-small">{clip(`${cable.type} ${cable.cores}×${cable.sectionMm2}`, 18)}</text>
          <text x={g.x - COL_W / 2 + 10} y={g.y + 106} class="t-small">{cable.lengthM !== undefined ? `${cable.lengthM} м` : '— м'}</text>
        {/if}
        {#if level}<circle cx={g.x + COL_W / 2 - 12} cy={g.y + 18} r="5" class="badge" />{/if}
      </g>
    {/each}
    {#if wire}<line x1={wire.x1} y1={wire.y1} x2={wire.x2} y2={wire.y2} class="wire-draft" />{/if}
  </svg>
</div>

<style>
  .diagram-wrap { overflow: auto; background: #fff; border: 1px solid var(--line); border-radius: 8px; max-height: 70vh; }
  svg { display: block; color: #1d232b; }
  .wire, .earth line { stroke: #1d232b; stroke-width: 1.6; }
  .earth .dot { fill: #1d232b; }
  .t-small { font-size: 10.5px; fill: #1d232b; font-family: system-ui, sans-serif; }
  .t-des { font-size: 12px; font-weight: 700; fill: #1f4e79; font-family: ui-monospace, monospace; }
  .b { font-weight: 600; }
  .warn { fill: #9a5b00; }
  .box { fill: #fafbfc; stroke: #c9d0d8; }
  .halo { fill: transparent; stroke: none; }
  .hit { cursor: pointer; outline: none; }
  .hit:hover .halo, .hit:hover .box { stroke: #1f4e79; stroke-dasharray: 3 2; }
  .selected .halo, .selected .box { stroke: #1f4e79; stroke-width: 2; fill: #e7eef6; }
  .badge { fill: #9a5b00; }
  .gdot { fill: #c9d0d8; }
  .t-label { font-size: 10.5px; font-style: italic; fill: #3d4a57; font-family: system-ui, sans-serif; }
  .port { fill: #fff; stroke: #8a96a3; stroke-width: 1.2; opacity: 0; transition: opacity 0.1s; }
  .port.out { cursor: crosshair; }
  .hit:hover .port, .selected .port, .detached .port { opacity: 1; }
  .detached { opacity: 0.55; }
  .detached .halo { stroke: #8a96a3; stroke-dasharray: 3 2; }
  .wire-draft { stroke: #1f4e79; stroke-width: 1.6; stroke-dasharray: 4 3; pointer-events: none; }
  .diagram-wrap { position: relative; }
  .wire-err { position: sticky; top: 0; left: 0; margin: 0; padding: 4px 8px; background: #fde8e7; color: #b3261e; font-size: 13px; z-index: 1; }
  @media (hover: none) { .port { display: none; } }
  .grid { pointer-events: none; }
  .dev, .grp { cursor: grab; }
  .dragging .dev, .dragging .grp { cursor: grabbing; }
  .error .badge { fill: #b3261e; }
</style>
