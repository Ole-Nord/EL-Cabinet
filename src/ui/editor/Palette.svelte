<script lang="ts">
  import { catalog } from '../../catalog/catalogStore.svelte';
  import { SERIES } from '../../catalog/types';
  import { t, tk } from '../../i18n/i18n.svelte';
  import type { FunctionClass } from '../../model/types';
  import { allowedNext, allowedNextIn, fitsPhases, type AddKind } from '../../schema/edit';
  import { byId } from '../../schema/topology';
  import type { Editor } from './editor.svelte';

  // Palette of device types (B5, 3b). Click: add below the selected device (or
  // at the panel start / not connected). Drag onto the diagram (PC): drop on a
  // device to feed it from that device, on empty space to leave it unconnected.
  let { editor }: { editor: Editor } = $props();

  interface Entry { kind: AddKind | 'enclosure'; fc: FunctionClass; label: string }
  const SECTIONS: { key: string; kinds: (AddKind | 'enclosure')[] }[] = [
    { key: 'input', kinds: ['meter', 'switchDisconnector', 'loadSwitch', 'mcb', 'fuse'] },
    { key: 'protection', kinds: ['group', 'groupRcbo', 'rcd', 'rcdInput'] },
    { key: 'surge', kinds: ['spd', 'voltageRelay'] },
    { key: 'control', kinds: ['contactor', 'impulseRelay', 'timer', 'pilotLamp'] },
    { key: 'terminals', kinds: ['terminal'] },
    { key: 'enclosure', kinds: ['enclosure'] },
  ];
  const fcOf = (k: AddKind | 'enclosure'): FunctionClass => (k === 'group' ? 'mcb' : k === 'groupRcbo' ? 'rcbo' : k === 'rcdInput' ? 'rcd' : (k as FunctionClass));
  const labelOf = (k: AddKind | 'enclosure') =>
    k === 'group' || k === 'groupRcbo' || k === 'rcdInput' || k === 'rcd' ? tk(`add.${k}`) : k === 'mcb' ? t('palette.mainMcb') : tk(`fc.${k}`);

  // Open on PC, folded on the phone (there it is the «add device» list).
  const wide = typeof window !== 'undefined' && window.matchMedia?.('(min-width: 1000px)').matches;
  let query = $state('');
  let series = $state('');

  /** A type is offered when the catalog has a fitting item (series, 1ф/3ф) or it needs none. */
  function available(k: AddKind | 'enclosure'): boolean {
    const fc = fcOf(k);
    const items = catalog.items.filter((i) => i.functionClass === fc);
    if (!items.length) return k === 'fuse' || k === 'loadSwitch' || k === 'pilotLamp' ? false : true;
    return items.some((i) => (!series || i.series === series) && fitsPhases(i.params.poles, editor.project.phases));
  }

  const sections = $derived(
    SECTIONS.map((s) => ({
      key: s.key,
      entries: s.kinds
        .filter(available)
        .map((k): Entry => ({ kind: k, fc: fcOf(k), label: labelOf(k) }))
        .filter((e) => !query || e.label.toLowerCase().includes(query.toLowerCase())),
    })).filter((s) => s.entries.length),
  );

  const sel = $derived(editor.selection);
  const selected = $derived(sel?.kind === 'device' ? byId(editor.project, sel.id) : undefined);
  const next = $derived(new Set<string>(sel?.kind === 'start' ? allowedNext(undefined) : selected ? allowedNextIn(editor.project, selected) : []));

  function click(e: Entry) {
    if (e.kind === 'enclosure') { editor.selection = { kind: 'start' }; return; }
    if (sel?.kind === 'start') editor.add(e.kind, undefined);
    else if (selected) editor.add(e.kind, selected.id);
    else editor.place(e.kind, undefined);
  }
  function dragStart(ev: DragEvent, e: Entry) {
    if (e.kind === 'enclosure' || !ev.dataTransfer) return;
    ev.dataTransfer.setData('application/x-panel-kind', e.kind);
    ev.dataTransfer.effectAllowed = 'copy';
  }
</script>

<aside class="palette card">
  <details open={wide}>
    <summary><b>{t('palette.title')}</b></summary>
    <input class="search" type="search" placeholder={t('palette.search')} bind:value={query} />
    <select bind:value={series} aria-label={t('dev.series')}>
      <option value="">{t('catalog.all')}</option>
      {#each SERIES as s (s)}<option value={s}>{s}</option>{/each}
    </select>
    {#if editor.project.phases === 1}<p class="small muted">{t('palette.onePhase')}</p>{/if}
    {#each sections as s (s.key)}
      <h4>{tk(`palette.${s.key}`)}</h4>
      <ul>
        {#each s.entries as e (e.kind)}
          <li>
            <button
              class="item"
              class:next={next.has(e.kind)}
              draggable={e.kind !== 'enclosure'}
              ondragstart={(ev) => dragStart(ev, e)}
              onclick={() => click(e)}
              title={t('palette.hint')}
            >{e.label}</button>
          </li>
        {/each}
      </ul>
    {/each}
    <p class="small muted">{selected || sel?.kind === 'start' ? t('palette.nextHint') : t('palette.hint')}</p>
  </details>
</aside>

<style>
  .palette { padding: 10px; font-size: 14px; }
  .search, select { width: 100%; margin: 6px 0 0; }
  h4 { margin: 10px 0 4px; font-size: 12px; text-transform: uppercase; color: #5a6470; letter-spacing: 0.03em; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  .item { width: 100%; text-align: left; background: #fafbfc; border: 1px solid #d5dbe1; border-radius: 6px; padding: 6px 8px; cursor: grab; }
  .item:hover { border-color: #1f4e79; }
  .item.next { border-color: #1f4e79; background: #e7eef6; font-weight: 600; }
  summary { cursor: pointer; }
</style>
