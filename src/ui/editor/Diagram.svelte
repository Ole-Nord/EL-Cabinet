<script lang="ts">
  import { tk, t } from '../../i18n/i18n.svelte';
  import { groupCurrent, round1 } from '../../schema/calc';
  import { arrangeBranch, COL_W, GRID, layoutPanel, moveSubtree, resetDiagram, snap, subtreeIds, type Layout, type Link } from '../../schema/layout';
  import { byId, cableOf, params } from '../../schema/topology';
  import { catalog } from '../../catalog/catalogStore.svelte';
  import { findItem } from '../../catalog/catalog';
  import type { Editor } from './editor.svelte';
  import { allowedNextIn, LINE_KINDS, setParent, type AddKind } from '../../schema/edit';
  import ContextMenu, { type MenuItem } from './ContextMenu.svelte';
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
    if (e.pointerType === 'touch') { startPress(e, kind === 'device' ? { kind: 'device', id: key } : { kind: 'group', groupNo: Number(key) }); return; }
    if (e.button !== 0) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const base = $state.snapshot(layout) as Layout;
    const ids = kind === 'device' ? (e.shiftKey ? subtreeIds(project, key) : [key]) : [];
    drag = { kind, key, x0: e.clientX, y0: e.clientY, ox, oy, base, ids, moved: false };
  }
  function moveDrag(e: PointerEvent) {
    if (!drag) return;
    const dx = (e.clientX - drag.x0) / zoom;
    const dy = (e.clientY - drag.y0) / zoom;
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
    return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom };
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

  // ---- Zoom: Ctrl + wheel, buttons; 100 % = real SVG units.
  let zoom = $state(1);
  const setZoom = (z: number) => (zoom = Math.round(Math.min(2, Math.max(0.4, z)) * 100) / 100);
  function onWheel(e: WheelEvent) {
    if (!e.ctrlKey) return;
    e.preventDefault();
    setZoom(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
  }

  // Wheel listener must be non-passive to stop the page from zooming.
  let wrapEl: HTMLDivElement | undefined = $state();
  $effect(() => {
    const el = wrapEl;
    if (!el) return;
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  // ---- Tooltip on hover (PC).
  let tip = $state<{ x: number; y: number; lines: string[] } | undefined>();
  const des = (id: string | undefined) => (id ? (editor.designations.get(id) ?? '') : '');
  function deviceTip(id: string): string[] {
    const d = byId(project, id);
    if (!d) return [];
    const item = findItem(catalog.items, d.catalogRef);
    const parent = byId(project, d.parentId);
    const viol = editor.violations.filter((v) => v.deviceId === id);
    return [
      `${des(id)} · ${tk(`fc.${d.functionClass}`)}`,
      ...(d.label ? [`«${d.label}»`] : []),
      shortParams(d.functionClass, params(d, catalog.items)) + (item ? ` · ${item.series}` : ''),
      item?.article ? `${t('dev.article')} ${item.article}` : `${t('dev.noArticle')}${item && !item.verified ? ' · ' + t('dev.unverified') : ''}`,
      `${t('dev.feed')}: ${d.detached ? t('dev.feedNone') : parent ? `${des(parent.id)} ${tk(`fc.${parent.functionClass}`)}` : t('dev.feedInput')}`,
      ...viol.slice(0, 3).map((v) => `⚠ ${v.ruleId}: ${tk(v.messageKey, v.params)}`),
    ];
  }
  function linkTip(l: Link): string[] {
    if (l.kind === 'feed') return [`${des(l.from)} → ${des(l.to)}`, t('diagram.linkHint')];
    const g = project.groups.find((x) => x.panelNo === editor.panelNo && x.groupNo === l.groupNo);
    const c = g ? cableOf(project, g) : undefined;
    return [
      `${c ? des(c.id) : ''} · ${t('group.no')} ${l.groupNo}${g?.name ? ` · ${g.name}` : ''}`,
      c ? `${c.type} ${c.cores}×${c.sectionMm2}${c.lengthM !== undefined ? `, ${c.lengthM} м` : ''}` : '',
      t('diagram.linkHint'),
    ].filter(Boolean);
  }
  function showTip(e: PointerEvent, lines: string[]) {
    if (e.pointerType === 'touch' || drag?.moved || wire || menu) return;
    tip = { x: e.clientX + 14, y: e.clientY + 16, lines };
  }
  const hideTip = () => (tip = undefined);

  // ---- Context menu: right click (PC) or long press (phone).
  type Target = { kind: 'device'; id: string } | { kind: 'group'; groupNo: number } | { kind: 'link'; link: Link } | { kind: 'empty'; x: number; y: number };
  let menu = $state<{ x: number; y: number; items: MenuItem[] } | undefined>();
  let hoverLink = $state<Link | undefined>();
  function openMenu(e: { clientX: number; clientY: number; preventDefault?: () => void; stopPropagation?: () => void }, target: Target) {
    e.preventDefault?.();
    e.stopPropagation?.();
    tip = undefined;
    if (target.kind === 'device') editor.selection = { kind: 'device', id: target.id };
    if (target.kind === 'group') editor.selection = { kind: 'group', groupNo: target.groupNo };
    menu = { x: e.clientX, y: e.clientY, items: menuItems(target) };
  }
  let pressTimer: ReturnType<typeof setTimeout> | undefined;
  function startPress(e: PointerEvent, target: Target) {
    const { clientX, clientY } = e;
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => { justDragged = true; openMenu({ clientX, clientY }, target); }, 550);
  }
  const cancelPress = () => clearTimeout(pressTimer);

  const addLabel = (k: string) => (k === 'group' || k === 'groupRcbo' || k === 'rcdInput' || k === 'rcd' ? tk(`add.${k}`) : tk(`fc.${k}`));
  function menuItems(target: Target): MenuItem[] {
    if (target.kind === 'device') {
      const d = byId(project, target.id);
      if (!d) return [];
      const hasKids = project.devices.some((x) => x.parentId === d.id);
      const items: MenuItem[] = [
        { header: true, label: `${des(d.id)} · ${tk(`fc.${d.functionClass}`)}` },
        { label: t('menu.properties'), key: t('menu.dblClick'), action: () => (editor.selection = { kind: 'device', id: d.id }) },
        { label: t('menu.label'), key: 'F2', action: () => editor.focusField('label') },
        { label: t('menu.duplicate'), key: 'Ctrl+D', action: () => editor.duplicate(d.id) },
        { label: t('menu.copy'), key: 'Ctrl+C', action: () => (editor.clipboard = d.id) },
        ...(editor.clipboard ? [{ label: t('menu.pasteBelow'), key: 'Ctrl+V', action: () => editor.duplicate(editor.clipboard!, d.id) }] : []),
      ];
      const next = allowedNextIn(project, d);
      if (next.length) items.push({ header: true, label: t('dev.allowedNext') }, ...next.map((k) => ({ label: '+ ' + addLabel(k), action: () => editor.add(k, d.id) })));
      items.push({ header: true, label: t('menu.diagram') });
      if (hasKids) items.push(
        { label: '↓ ' + t('diagram.branchDown'), checked: d.branchDir === 'down', action: () => { arrangeBranch(project, d.id, 'down'); editor.changed(); } },
        { label: '→ ' + t('diagram.branchRight'), checked: d.branchDir !== 'down', action: () => { arrangeBranch(project, d.id, 'right'); editor.changed(); } },
      );
      if (d.diagram) items.push({ label: t('menu.autoPos'), action: () => { delete d.diagram; editor.changed(); } });
      items.push(
        d.detached || !d.parentId
          ? d.detached
            ? { label: t('menu.connectInput'), action: () => { setParent(project, d.id, 'input'); editor.changed(); } }
            : { label: t('menu.disconnect'), action: () => editor.disconnect(d.id) }
          : { label: t('menu.disconnect'), action: () => editor.disconnect(d.id) },
        { label: t('dev.pin'), checked: !!d.designationPinned, action: () => { d.designationPinned = !d.designationPinned; if (d.designationPinned) d.designation = des(d.id); editor.changed(); } },
        { label: t('dev.delete'), key: 'Del', danger: true, action: () => editor.removeDevice(d.id) },
      );
      return items;
    }
    if (target.kind === 'group') {
      const g = project.groups.find((x) => x.panelNo === editor.panelNo && x.groupNo === target.groupNo);
      if (!g) return [];
      const c = cableOf(project, g);
      const dev = byId(project, g.protectionIds[0]);
      return [
        { header: true, label: `${t('group.no')} ${g.groupNo}${g.name ? ' · ' + g.name : ''}` },
        { label: t('menu.properties'), key: t('menu.dblClick'), action: () => (editor.selection = { kind: 'group', groupNo: g.groupNo }) },
        { label: t('menu.rename'), key: 'F2', action: () => editor.focusField('name') },
        ...(dev ? [{ label: t('menu.duplicateGroup'), key: 'Ctrl+D', action: () => editor.duplicate(dev.id) }] : []),
        { label: t('group.rcdWaived'), checked: !!g.rcdWaived, action: () => { if (g.rcdWaived) delete g.rcdWaived; else g.rcdWaived = true; editor.changed(); } },
        ...(c ? sectionItems(c) : []),
        ...(g.diagram ? [{ label: t('menu.autoPos'), action: () => { delete g.diagram; editor.changed(); } }] : []),
        { label: t('group.delete'), danger: true, action: () => editor.removeGroup(g.groupNo) },
      ];
    }
    if (target.kind === 'link') {
      const l = target.link;
      if (l.kind === 'cable') {
        const g = project.groups.find((x) => x.panelNo === editor.panelNo && x.groupNo === l.groupNo);
        const c = g ? cableOf(project, g) : undefined;
        return [
          { header: true, label: linkTip(l)[0]! },
          { label: t('menu.cableProps'), action: () => (editor.selection = { kind: 'group', groupNo: l.groupNo }) },
          ...(c ? sectionItems(c) : []),
        ];
      }
      return [
        { header: true, label: `${des(l.from)} → ${des(l.to)}` },
        { header: true, label: t('menu.insertInLine') },
        ...LINE_KINDS.map((k) => ({ label: '+ ' + addLabel(k), action: () => editor.insertIntoLine(l.to, k) })),
        { header: true, label: t('menu.line') },
        { label: t('menu.selectFed'), action: () => (editor.selection = { kind: 'device', id: l.to }) },
        { label: t('menu.disconnectLine'), danger: true, action: () => editor.disconnect(l.to) },
      ];
    }
    const at = { x: snap(target.x), y: snap(target.y) };
    return [
      { header: true, label: t('menu.addHere') },
      ...(['group', 'rcd', 'switchDisconnector', 'meter', 'contactor', 'spd'] as AddKind[]).map((k) => ({ label: '+ ' + addLabel(k), action: () => editor.place(k, undefined, at) })),
      ...(editor.clipboard ? [{ label: t('menu.paste'), key: 'Ctrl+V', action: () => editor.duplicate(editor.clipboard!) }] : []),
      { header: true, label: t('menu.diagram') },
      { label: t('diagram.autoLayout'), action: () => { resetDiagram(project, editor.panelNo); editor.changed(); } },
      { label: t('menu.zoom100'), action: () => setZoom(1) },
      ...(editor.canUndo ? [{ label: t('menu.undo'), key: 'Ctrl+Z', action: () => editor.undo() }] : []),
    ];
  }
  function sectionItems(c: { sectionMm2: number; cores: number }): MenuItem[] {
    return [
      { header: true, label: t('group.section') },
      ...project.settings.cableTable.map((r) => ({ label: `${c.cores}×${r.sectionMm2} (≤ ${r.maxBreakerA} A)`, checked: c.sectionMm2 === r.sectionMm2, action: () => { c.sectionMm2 = r.sectionMm2; editor.changed(); } })),
    ];
  }
  function emptyMenu(e: MouseEvent) {
    const pt = svgPoint(e);
    openMenu(e, { kind: 'empty', x: pt.x, y: pt.y });
  }

  // ---- Double click: open the label (device) or the name (group) for typing.
  function dbl(target: Target) {
    if (target.kind === 'device') { editor.selection = { kind: 'device', id: target.id }; editor.focusField('label'); }
    else if (target.kind === 'group') { editor.selection = { kind: 'group', groupNo: target.groupNo }; editor.focusField('name'); }
    else if (target.kind === 'link') editor.selection = target.link.kind === 'feed' ? { kind: 'device', id: target.link.to } : { kind: 'group', groupNo: target.link.groupNo };
  }

  // ---- Keys (PC): Del, Esc, Ctrl+Z/Y, Ctrl+D, Ctrl+C/V, F2, arrows move by the grid.
  function onKey(e: KeyboardEvent) {
    const el = e.target as HTMLElement | null;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
    const mod = e.ctrlKey || e.metaKey;
    const s = editor.selection;
    const devId = s?.kind === 'device' ? s.id : undefined;
    const groupDev = s?.kind === 'group' ? project.groups.find((g) => g.panelNo === editor.panelNo && g.groupNo === s.groupNo)?.protectionIds[0] : undefined;
    const k = e.key.toLowerCase();
    if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); editor.undo(); }
    else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); editor.redo(); }
    else if (mod && k === 'd' && (devId || groupDev)) { e.preventDefault(); editor.duplicate((devId ?? groupDev)!); }
    else if (mod && k === 'c' && (devId || groupDev)) { editor.clipboard = devId ?? groupDev; }
    else if (mod && k === 'v' && editor.clipboard) { e.preventDefault(); editor.duplicate(editor.clipboard, devId); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && s) {
      e.preventDefault();
      if (devId) editor.removeDevice(devId);
      else if (s.kind === 'group') editor.removeGroup(s.groupNo);
    } else if (e.key === 'Escape') { menu = undefined; editor.selection = null; }
    else if (e.key === 'F2' && s) { e.preventDefault(); editor.focusField(s.kind === 'group' ? 'name' : 'label'); }
    else if (devId && e.key.startsWith('Arrow')) {
      e.preventDefault();
      const dx = e.key === 'ArrowLeft' ? -GRID : e.key === 'ArrowRight' ? GRID : 0;
      const dy = e.key === 'ArrowUp' ? -GRID : e.key === 'ArrowDown' ? GRID : 0;
      moveSubtree(project, layout, e.shiftKey ? subtreeIds(project, devId) : [devId], dx, dy);
      editor.changed();
    }
  }

  function clip(s: string, n: number) {
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }
</script>

<svelte:window onkeydown={onKey} />
<div class="diagram-wrap" bind:this={wrapEl} ondragover={onDragOver} ondrop={onDrop} role="application">
  <div class="tools">
    <button class="ghost tb" title="Ctrl+Z" disabled={!editor.canUndo} onclick={() => editor.undo()}>↶</button>
    <button class="ghost tb" title="Ctrl+Y" disabled={!editor.canRedo} onclick={() => editor.redo()}>↷</button>
    <button class="ghost tb" title={t('menu.zoomOut')} onclick={() => setZoom(zoom / 1.2)}>−</button>
    <button class="ghost tb zoom" title={t('menu.zoom100')} onclick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
    <button class="ghost tb" title={t('menu.zoomIn')} onclick={() => setZoom(zoom * 1.2)}>+</button>
  </div>
  {#if wireError}<p class="wire-err">{t('diagram.wireError')}</p>{/if}
  <svg bind:this={svgEl} width={layout.width * zoom} height={layout.height * zoom} oncontextmenu={emptyMenu}
    onpointerdown={(e) => { if (e.pointerType === 'touch' && e.target === e.currentTarget.querySelector('.grid')) { const pt = svgPoint(e); startPress(e, { kind: 'empty', x: pt.x, y: pt.y }); } }}
    onpointerup={cancelPress} onpointercancel={cancelPress} viewBox="0 0 {layout.width} {layout.height}" role="img" aria-label={t('tab.diagram')} class:dragging>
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
        <text x={layout.inputX + 56} y={layout.inputY - 45} class="t-small">{panel?.parentPanelNo !== undefined ? `${editor.designations.get(feeder.id) ?? ''} ← ${t('panel.select').toLowerCase()} ${panel.parentPanelNo} · ` : ''}{feeder.type} {feeder.cores}×{feeder.sectionMm2}{feeder.lengthM ? `, ${feeder.lengthM} м` : ''}</text>
      {/if}
      <line x1={layout.inputX} y1={layout.inputY - 36} x2={layout.inputX} y2={layout.inputY - 26} class="wire" />
    </g>

    {#each layout.links as l, i (i)}
      <g
        class="link"
        class:hot={hoverLink === l}
        role="button"
        tabindex="-1"
        onpointerenter={(e) => { hoverLink = l; showTip(e, linkTip(l)); }}
        onpointermove={(e) => showTip(e, linkTip(l))}
        onpointerleave={() => { hoverLink = undefined; hideTip(); cancelPress(); }}
        onpointerdown={(e) => e.pointerType === 'touch' && startPress(e, { kind: 'link', link: l })}
        onpointerup={cancelPress}
        oncontextmenu={(e) => openMenu(e, { kind: 'link', link: l })}
        ondblclick={() => dbl({ kind: 'link', link: l })}
      >
        {#each l.segs as w, j (j)}
          <line x1={w[0]} y1={w[1]} x2={w[2]} y2={w[3]} class="wire" />
          <line x1={w[0]} y1={w[1]} x2={w[2]} y2={w[3]} class="wire-hit" />
        {/each}
      </g>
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
        onpointermove={(e) => { moveDrag(e); showTip(e, deviceTip(n.device.id)); }}
        onpointerleave={() => { hideTip(); cancelPress(); }}
        onpointerup={(e) => { cancelPress(); up(); }}
        oncontextmenu={(e) => openMenu(e, { kind: 'device', id: n.device.id })}
        ondblclick={() => dbl({ kind: 'device', id: n.device.id })}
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
        onpointerleave={cancelPress}
        onpointerup={() => { cancelPress(); up(); }}
        oncontextmenu={(e) => openMenu(e, { kind: 'group', groupNo: g.group.groupNo })}
        ondblclick={() => dbl({ kind: 'group', groupNo: g.group.groupNo })}
        onclick={() => select({ kind: 'group', groupNo: g.group.groupNo })}
        onkeydown={(e) => e.key === 'Enter' && (editor.selection = { kind: 'group', groupNo: g.group.groupNo })}
      >
        <rect x={g.x - COL_W / 2 + 4} y={g.y + 6} width={COL_W - 8} height="112" rx="4" class="box" />
        <text x={g.x - COL_W / 2 + 10} y={g.y + 22} class="t-small b">{g.group.groupNo}. {cable ? (editor.designations.get(cable.id) ?? '') : ''}</text>
        <text x={g.x - COL_W / 2 + 10} y={g.y + 36} class="t-small">{clip(g.group.name || t('group.unnamed', { n: g.group.groupNo }), 18)}</text>
        {#if g.group.feedsPanelNo !== undefined}
          <text x={g.x - COL_W / 2 + 10} y={g.y + 50} class="t-small b feed">{t('diagram.toPanel', { n: g.group.feedsPanelNo })}</text>
        {:else}
          <text x={g.x - COL_W / 2 + 10} y={g.y + 50} class="t-small">{clip(tk(`purpose.${g.group.purpose}`), 18)}</text>
        {/if}
        <text x={g.x - COL_W / 2 + 10} y={g.y + 64} class="t-small">P {g.group.loadKW ?? '—'} кВт · I {i !== undefined ? round1(i) : '—'} А</text>
        <text x={g.x - COL_W / 2 + 10} y={g.y + 78} class="t-small">{project.phases === 3 ? (g.group.phase === '3ph' ? '3ф' : g.group.phase) : 'L1'}</text>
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
{#if tip}
  <div class="tip" style="left: {tip.x}px; top: {tip.y}px">{#each tip.lines as line, i (i)}<div class:b={i === 0}>{line}</div>{/each}</div>
{/if}
{#if menu}<ContextMenu x={menu.x} y={menu.y} items={menu.items} onclose={() => (menu = undefined)} />{/if}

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
  .wire-hit { stroke: transparent; stroke-width: 10; cursor: context-menu; }
  .link.hot .wire { stroke: #1f4e79; stroke-width: 2.6; }
  .tools { position: sticky; top: 0; left: 0; z-index: 2; display: flex; gap: 4px; padding: 4px; background: rgba(255, 255, 255, 0.9); width: max-content; border-bottom-right-radius: 6px; }
  .tb { padding: 2px 8px; min-width: 30px; font-size: 14px; }
  .tb.zoom { min-width: 52px; font-size: 12px; }
  .tip { position: fixed; z-index: 30; pointer-events: none; background: #1d232b; color: #fff; font-size: 12px; line-height: 1.4; padding: 6px 8px; border-radius: 6px; max-width: 340px; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.2); }
  .tip .b { font-weight: 600; }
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
  .feed { fill: #1f4e79; }
</style>
