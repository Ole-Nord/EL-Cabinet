<script lang="ts">
  // Load point plan (B9): rooms, background, icons / symbols, placing with a load survey.
  import { t, tk } from '../../i18n/i18n.svelte';
  import type { LoadPoint, PointKind, Room } from '../../model/types';
  import { addPoint, addRoom, DEFAULT_ROOM_H, DEFAULT_ROOM_W, groupColor, kindInfo, POINT_KINDS, pointGroup, removeRoom } from '../../schema/points';
  import { profileCodes } from '../../schema/marking';
  import type { Editor } from '../editor/editor.svelte';
  import { num } from '../editor/format';
  import { ICON_PATHS } from './icons';

  let { editor }: { editor: Editor } = $props();
  const project = $derived(editor.project);
  const S = 100; // SVG units per metre

  let roomId = $state<string | undefined>(undefined);
  const room = $derived<Room | undefined>(project.rooms.find((r) => r.id === roomId) ?? project.rooms[0]);
  const W = $derived((room?.widthM ?? DEFAULT_ROOM_W) * S);
  const H = $derived((room?.heightM ?? DEFAULT_ROOM_H) * S);
  const points = $derived(room ? project.loadPoints.filter((p) => p.roomId === room.id) : []);
  const pointSel = $derived(editor.selection?.kind === 'point' ? project.loadPoints.find((p) => p.id === (editor.selection as { id: string }).id) : undefined);
  const codes = $derived(profileCodes(project));
  const groups = $derived([...project.groups].filter((g) => g.feedsPanelNo === undefined).sort((a, b) => a.panelNo - b.panelNo || a.groupNo - b.groupNo));

  let placing = $state<PointKind | undefined>();
  let currentGroup = $state('');
  let ugo = $state(false);
  let surveying = $state<string | undefined>();

  // keep a room selected when one is selected through a check
  $effect(() => {
    if (pointSel?.roomId && pointSel.roomId !== room?.id) roomId = pointSel.roomId;
  });

  const ref = (v: string) => (v ? { panelNo: Number(v.split('.')[0]), groupNo: Number(v.split('.')[1]) } : undefined);
  const refValue = (p: LoadPoint) => (p.groupRef ? `${p.groupRef.panelNo}.${p.groupRef.groupNo}` : '');
  const colorOf = (p: LoadPoint) => {
    const g = pointGroup(project, p);
    return g ? groupColor(g.panelNo, g.groupNo) : '#888';
  };

  function newRoom() {
    const r = addRoom(project, t('plan.roomName', { n: project.rooms.length + 1 }));
    roomId = r.id;
    editor.selection = null;
    editor.changed();
  }

  let svgEl = $state<SVGSVGElement>();
  function toM(e: PointerEvent | MouseEvent) {
    const m = svgEl?.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max);
    return { x: Math.round(clamp(p.x / S, W / S) * 10) / 10, y: Math.round(clamp(p.y / S, H / S) * 10) / 10 };
  }
  function planClick(e: MouseEvent) {
    if (!room || !placing) { if (!drag) editor.selection = null; return; }
    const at = toM(e);
    const p = addPoint(project, room.id, placing, at.x, at.y, ref(currentGroup));
    placing = undefined;
    editor.changed();
    editor.selection = { kind: 'point', id: p.id };
    surveying = p.id; // B9: the survey opens right after placing
  }

  // drag points with mouse / pen
  let drag = $state<{ id: string; moved: boolean } | undefined>();
  function down(e: PointerEvent, p: LoadPoint) {
    e.stopPropagation();
    editor.selection = { kind: 'point', id: p.id };
    if (e.pointerType === 'touch' || e.button !== 0 || placing) return;
    drag = { id: p.id, moved: false };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (!drag) return;
    const p = project.loadPoints.find((x) => x.id === drag!.id);
    if (!p) return;
    const at = toM(e);
    if (at.x !== p.x || at.y !== p.y) { p.x = at.x; p.y = at.y; drag.moved = true; }
  }
  function up(e: PointerEvent) {
    if (drag?.moved) { editor.changed(); e.stopPropagation(); }
    setTimeout(() => (drag = undefined));
  }

  function setPower(p: LoadPoint, v: string) {
    const n = num(v);
    if (n === undefined || n < 0) delete p.powerKW;
    else p.powerKW = n;
    editor.changed();
  }
  function removePoint(p: LoadPoint) {
    project.loadPoints = project.loadPoints.filter((x) => x.id !== p.id);
    editor.selection = null;
    surveying = undefined;
    editor.changed();
  }

  // background: downscaled to 1600 px JPEG so the project file stays small
  async function setBackground(file: File | undefined) {
    if (!file || !room) return;
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
      const k = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      room.backgroundAsset = c.toDataURL('image/jpeg', 0.8);
      editor.changed();
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  function onKey(e: KeyboardEvent) {
    const el = e.target as HTMLElement | null;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA')) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); editor.undo(); }
    else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); editor.redo(); }
    else if (e.key === 'Escape') { placing = undefined; editor.selection = null; }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && pointSel) { e.preventDefault(); removePoint(pointSel); }
  }
  // focus the load field when the survey opens
  $effect(() => {
    if (surveying) queueMicrotask(() => (document.getElementById('point-load') as HTMLInputElement | null)?.focus());
  });
</script>

<svelte:window onkeydown={onKey} />
<div class="plan">
  <aside class="side card">
    <div class="row between"><b>{t('plan.rooms')}</b><button class="ghost small-btn" onclick={newRoom}>{t('plan.addRoom')}</button></div>
    {#if project.rooms.length === 0}<p class="small muted">{t('plan.noRooms')}</p>{/if}
    <ul class="rooms">
      {#each project.rooms as r (r.id)}
        <li><button class="link" class:cur={r.id === room?.id} onclick={() => { roomId = r.id; editor.selection = null; }}>{r.name}</button>
          <span class="small muted">{project.loadPoints.filter((p) => p.roomId === r.id).length}</span></li>
      {/each}
    </ul>
    {#if room}
      <b class="small">{t('plan.palette')}</b>
      <label class="small">{t('plan.currentGroup')}
        <select bind:value={currentGroup}>
          <option value="">{t('plan.noGroup')}</option>
          {#each groups as g (g.panelNo + '.' + g.groupNo)}<option value="{g.panelNo}.{g.groupNo}">{g.panelNo}.{g.groupNo} {g.name}</option>{/each}
        </select>
      </label>
      <div class="kinds">
        {#each POINT_KINDS as k (k.kind)}
          <button class="kind" class:on={placing === k.kind} title={tk(`kind.${k.kind}`)} onclick={() => (placing = placing === k.kind ? undefined : k.kind)}>
            <svg viewBox="0 -960 960 960" width="22" height="22" aria-hidden="true">{#each ICON_PATHS[k.kind] as d, i (i)}<path {d} />{/each}</svg>
            <span>{tk(`kind.${k.kind}`)}</span>
          </button>
        {/each}
      </div>
      <p class="small muted">{t('plan.paletteHint')}</p>
    {/if}
  </aside>

  <section class="canvas">
    {#if room}
      <div class="tools">
        <button class="ghost tb" title="Ctrl+Z" disabled={!editor.canUndo} onclick={() => editor.undo()}>↶</button>
        <button class="ghost tb" title="Ctrl+Y" disabled={!editor.canRedo} onclick={() => editor.redo()}>↷</button>
        <span class="small">{t('plan.view')}:</span>
        <button class="ghost small-btn" class:on={!ugo} onclick={() => (ugo = false)}>{t('plan.icons')}</button>
        <button class="ghost small-btn" class:on={ugo} onclick={() => (ugo = true)}>{t('plan.ugo')}</button>
        {#if placing}<span class="placing">{t('plan.placing', { kind: tk(`kind.${placing}`) })} <button class="link" onclick={() => (placing = undefined)}>{t('plan.cancel')}</button></span>{/if}
      </div>
      {#if ugo}<p class="small muted">{t('plan.ugoNote')}</p>{/if}
      <div class="svg-wrap" class:placing={!!placing}>
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
        <svg bind:this={svgEl} viewBox="-20 -20 {W + 40} {H + 40}" role="application" aria-label={t('tab.plan')} onclick={planClick} onpointermove={move} onpointerup={up}>
          <rect x="0" y="0" width={W} height={H} class="room" />
          {#if room.backgroundAsset}<image href={room.backgroundAsset} x="0" y="0" width={W} height={H} preserveAspectRatio="none" opacity="0.6" />{/if}
          {#each Array.from({ length: Math.floor(W / 50) - 0 }, (_, i) => (i + 1) * 50) as x (x)}{#if x < W}<line x1={x} y1="0" x2={x} y2={H} class="grid" class:m={x % 100 === 0} />{/if}{/each}
          {#each Array.from({ length: Math.floor(H / 50) }, (_, i) => (i + 1) * 50) as y (y)}{#if y < H}<line x1="0" y1={y} x2={W} y2={y} class="grid" class:m={y % 100 === 0} />{/if}{/each}
          <text x="0" y="-6" class="dim">{room.name} · {room.widthM ?? DEFAULT_ROOM_W} × {room.heightM ?? DEFAULT_ROOM_H} м</text>
          {#each points as p (p.id)}
            {@const c = colorOf(p)}
            {@const des = editor.designations.get(p.id) ?? ''}
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <g transform="translate({p.x * S} {p.y * S})" class="pt" class:sel={pointSel?.id === p.id} onpointerdown={(e) => down(e, p)} onclick={(e) => e.stopPropagation()} data-id={p.id}>
              {#if !ugo}
                <circle r="17" fill="#fff" stroke={c} stroke-width="3" />
                <g transform="translate(-12 -12) scale(0.025) translate(0 960)" fill={c}>{#each ICON_PATHS[p.kind] as d, i (i)}<path {d} />{/each}</g>
              {:else if p.kind === 'socket' || p.kind === 'socket2'}
                <path d="M -12 2 A 12 12 0 0 1 12 2 Z" fill="#fff" stroke={c} stroke-width="2.5" />
                <line x1="0" y1="-10" x2="0" y2="-18" stroke={c} stroke-width="2.5" />
                {#if p.kind === 'socket2'}<line x1="-6" y1="-9" x2="-6" y2="-17" stroke={c} stroke-width="2.5" />{/if}
              {:else if p.kind === 'light' || p.kind === 'outdoorLight'}
                <circle r="11" fill="#fff" stroke={c} stroke-width="2.5" />
                <line x1="-8" y1="-8" x2="8" y2="8" stroke={c} stroke-width="2.5" /><line x1="-8" y1="8" x2="8" y2="-8" stroke={c} stroke-width="2.5" />
              {:else if p.kind === 'switch'}
                <circle r="5" fill="#fff" stroke={c} stroke-width="2.5" /><line x1="3" y1="-4" x2="12" y2="-15" stroke={c} stroke-width="2.5" />
              {:else}
                <circle r="14" fill="#fff" stroke={c} stroke-width="2.5" />
                <text y="4" class="code" fill={c}>{codes[kindInfo(p.kind).fc]}</text>
              {/if}
              <text y="32" class="des">{des}</text>
            </g>
          {/each}
        </svg>
      </div>
      <p class="small muted">{t('plan.dragHint')}</p>
    {:else}
      <p class="muted">{t('plan.noRooms')}</p>
    {/if}
  </section>

  <aside class="insp card">
    {#if pointSel}
      {@const info = kindInfo(pointSel.kind)}
      {#if surveying === pointSel.id}<p class="survey-h">{t('point.survey')}</p>{/if}
      <h3>{t('point.title', { des: editor.designations.get(pointSel.id) ?? '' })}</h3>
      <div class="form">
        {#if info.load}
          <label>{t('point.load')}
            <input id="point-load" inputmode="decimal" value={pointSel.powerKW ?? ''} placeholder={info.typicalKW !== undefined ? t('point.typical', { kw: info.typicalKW }) : ''}
              oninput={(e) => setPower(pointSel, e.currentTarget.value)} onkeydown={(e) => e.key === 'Enter' && (surveying = undefined)} /></label>
          <span class="small muted">{t('point.loadHint')}</span>
        {:else}
          <p class="small muted">{t('point.noLoad')}</p>
        {/if}
        <label>{t('point.group')}
          <select value={refValue(pointSel)} onchange={(e) => { const r = ref(e.currentTarget.value); if (r) pointSel.groupRef = r; else delete pointSel.groupRef; editor.changed(); }}>
            <option value="">{t('plan.noGroup')}</option>
            {#each groups as g (g.panelNo + '.' + g.groupNo)}<option value="{g.panelNo}.{g.groupNo}">{g.panelNo}.{g.groupNo} {g.name}</option>{/each}
          </select>
        </label>
        <div class="grid2">
          <label>{t('point.kind')}
            <select value={pointSel.kind} onchange={(e) => { pointSel.kind = e.currentTarget.value as PointKind; editor.changed(); }}>
              {#each POINT_KINDS as k (k.kind)}<option value={k.kind}>{tk(`kind.${k.kind}`)}</option>{/each}
            </select>
          </label>
          <label>{t('point.heightMm')}<input inputmode="numeric" value={pointSel.heightMm ?? ''} oninput={(e) => { const v = num(e.currentTarget.value); if (v === undefined) delete pointSel.heightMm; else pointSel.heightMm = v; editor.changed(); }} /></label>
        </div>
        {#if surveying === pointSel.id}
          <div class="row end">
            <button class="ghost" onclick={() => (surveying = undefined)}>{t('point.skip')}</button>
            <button class="primary" onclick={() => (surveying = undefined)}>{t('point.done')}</button>
          </div>
        {/if}
        <div class="row end"><button class="ghost danger" onclick={() => removePoint(pointSel)}>{t('point.delete')}</button></div>
      </div>
    {:else if room}
      <h3>{t('plan.room')}</h3>
      <div class="form">
        <label>{t('panel.name')}<input value={room.name} oninput={(e) => { room.name = e.currentTarget.value; editor.changed(); }} /></label>
        <div class="grid2">
          <label>{t('plan.width')}<input inputmode="decimal" value={room.widthM ?? DEFAULT_ROOM_W} oninput={(e) => { const v = num(e.currentTarget.value); if (v && v > 0 && v <= 100) { room.widthM = v; editor.changed(); } }} /></label>
          <label>{t('plan.height')}<input inputmode="decimal" value={room.heightM ?? DEFAULT_ROOM_H} oninput={(e) => { const v = num(e.currentTarget.value); if (v && v > 0 && v <= 100) { room.heightM = v; editor.changed(); } }} /></label>
        </div>
        <label>{t('plan.background')}<input type="file" accept="image/*" onchange={(e) => setBackground(e.currentTarget.files?.[0])} /></label>
        <span class="small muted">{t('plan.backgroundHint')}</span>
        {#if room.backgroundAsset}<button class="ghost small-btn" onclick={() => { delete room.backgroundAsset; editor.changed(); }}>{t('plan.removeBackground')}</button>{/if}
        <div class="row end"><button class="ghost danger" onclick={() => { if (confirm(t('plan.deleteRoomConfirm', { name: room.name }))) { removeRoom(project, room.id); roomId = undefined; editor.changed(); } }}>{t('plan.deleteRoom')}</button></div>
      </div>
    {/if}
  </aside>
</div>

<style>
  .plan { display: grid; gap: 10px; }
  @media (min-width: 1000px) { .plan { grid-template-columns: 230px minmax(0, 1fr) 300px; align-items: start; } }
  .side, .insp { display: grid; gap: 8px; align-content: start; }
  .between { justify-content: space-between; }
  .rooms { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
  .rooms li { display: flex; justify-content: space-between; gap: 6px; }
  .rooms .cur { font-weight: 700; }
  .kinds { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
  .kind { display: flex; align-items: center; gap: 4px; padding: 4px; font-size: .75rem; text-align: left; min-height: 34px; background: #fff; }
  .kind svg { flex: none; fill: #333; width: 22px; height: 22px; }
  .kind span { min-width: 0; overflow-wrap: anywhere; }
  .kind.on, .on { border-color: #1f4e79; background: #e7eef6; }
  .tools { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-bottom: 6px; }
  .tb { min-width: 34px; padding: 4px 8px; }
  .small-btn { min-height: 32px; padding: 4px 10px; font-size: .85rem; }
  .placing { color: #1f4e79; font-weight: 600; font-size: .85rem; }
  .svg-wrap { border: 1px solid var(--line); border-radius: 8px; background: #fafafa; overflow: auto; }
  .svg-wrap.placing { cursor: crosshair; outline: 2px solid #1f4e79; }
  svg { width: 100%; height: auto; display: block; touch-action: pan-y pinch-zoom; user-select: none; }
  .room { fill: #fff; stroke: #555; stroke-width: 3; }
  .grid { stroke: #e6e6e6; stroke-width: 1; }
  .grid.m { stroke: #d0d0d0; }
  .dim { font-size: 13px; fill: #666; }
  .pt { cursor: grab; }
  .pt.sel circle:first-child, .pt.sel path:first-child { filter: drop-shadow(0 0 4px #1f4e79); }
  .des { font-size: 11px; text-anchor: middle; fill: #222; font-weight: 600; }
  .code { font-size: 11px; text-anchor: middle; font-weight: 700; }
  .survey-h { margin: 0; color: #1f4e79; font-weight: 700; }
  h3 { margin: 0; font-size: 1rem; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
</style>
