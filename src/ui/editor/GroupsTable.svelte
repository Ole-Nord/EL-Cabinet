<script lang="ts">
  import { catalog } from '../../catalog/catalogStore.svelte';
  import { t, tk } from '../../i18n/i18n.svelte';
  import type { GroupPhase, GroupPurpose } from '../../model/types';
  import { demandFactor, groupCurrent, panelDemandKW, panelLoadKW, round1 } from '../../schema/calc';
  import { cableOf, groupDevice, panelGroups, params } from '../../schema/topology';
  import { groupPoints, loadFromPoints } from '../../schema/points';
  import type { Editor } from './editor.svelte';
  import { num, shortParams } from './format';

  // B5 phone view: the group table with editable parameters instead of the canvas.
  let { editor, onopen }: { editor: Editor; onopen: (groupNo: number) => void } = $props();
  const project = $derived(editor.project);
  const groups = $derived(panelGroups(project, editor.panelNo));
  const PURPOSES: GroupPurpose[] = ['lighting', 'sockets', 'kitchen', 'stove', 'washer', 'bathroom', 'boiler', 'wet', 'outdoor', 'other'];
  const PHASES: GroupPhase[] = ['L1', 'L2', 'L3', '3ph'];
</script>

{#if groups.length === 0}
  <p class="muted">{t('group.empty')}</p>
{:else}
  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th>{t('group.no')}</th><th>{t('group.name')}</th><th>{t('group.purpose')}</th>
          {#if project.phases === 3}<th>{t('group.phase')}</th>{/if}
          <th>{t('group.load')}</th><th>{t('group.current')}</th><th>{t('group.protection')}</th><th>{t('group.cable')}</th><th>{t('group.length')}</th>
        </tr>
      </thead>
      <tbody>
        {#each groups as g (g.groupNo)}
          {@const d = groupDevice(project, g)}
          {@const c = cableOf(project, g)}
          {@const i = groupCurrent(g)}
          {@const level = editor.levelFor(d?.id, g.groupNo)}
          <tr class:error={level === 'error'} class:warning={level === 'warning'}>
            <td><button class="link num" onclick={() => onopen(g.groupNo)}>{g.groupNo}</button></td>
            <td><input value={g.name} placeholder={t('group.unnamed', { n: g.groupNo })} oninput={(e) => { g.name = e.currentTarget.value; if (c) c.to = g.name; editor.changed(); }} /></td>
            <td>
              <select value={g.purpose} onchange={(e) => { g.purpose = e.currentTarget.value as GroupPurpose; editor.changed(); }}>
                {#each PURPOSES as p (p)}<option value={p}>{tk(`purpose.${p}`)}</option>{/each}
              </select>
            </td>
            {#if project.phases === 3}
              <td>
                <select value={g.phase} onchange={(e) => { g.phase = e.currentTarget.value as GroupPhase; editor.changed(); }}>
                  {#each PHASES as p (p)}<option value={p}>{p === '3ph' ? '3ф' : p}</option>{/each}
                </select>
              </td>
            {/if}
            <td><input class="short" inputmode="decimal" disabled={g.feedsPanelNo !== undefined || loadFromPoints(project, g)} title={loadFromPoints(project, g) ? t('group.loadFromPoints', { n: groupPoints(project, g).length }) : undefined} value={g.loadKW ?? ''} oninput={(e) => { const v = num(e.currentTarget.value); if (v === undefined) delete g.loadKW; else g.loadKW = v; editor.changed(); }} /></td>
            <td class="num">{i !== undefined ? round1(i) : '—'}</td>
            <td class="num">{d ? `${editor.designations.get(d.id) ?? ''} ${shortParams(d.functionClass, params(d, catalog.items))}` : '—'}</td>
            <td>
              {#if c}
                <select class="short" value={String(c.sectionMm2)} onchange={(e) => { c.sectionMm2 = Number(e.currentTarget.value); editor.changed(); }}>
                  {#each project.settings.cableTable as r (r.sectionMm2)}<option value={String(r.sectionMm2)}>{c.cores}×{r.sectionMm2}</option>{/each}
                </select>
              {/if}
            </td>
            <td>{#if c}<input class="short" inputmode="decimal" value={c.lengthM ?? ''} oninput={(e) => { const v = num(e.currentTarget.value); if (v === undefined) delete c.lengthM; else c.lengthM = v; editor.changed(); }} />{/if}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <p class="small">{t('panel.loadBoth', { installed: round1(panelLoadKW(project, editor.panelNo)), demand: round1(panelDemandKW(project, editor.panelNo)), k: demandFactor(project, editor.panelNo) })}</p>
{/if}

<style>
  .table-wrap { overflow-x: auto; background: #fff; border: 1px solid var(--line); border-radius: 8px; }
  table { border-collapse: collapse; width: 100%; font-size: .85rem; }
  th, td { padding: 4px 6px; border-bottom: 1px solid var(--line); text-align: left; white-space: nowrap; }
  th { background: #f0f2f5; font-weight: 600; }
  td input, td select { min-height: 34px; padding: 4px 6px; min-width: 140px; }
  td .short { min-width: 70px; width: 80px; }
  tr.error td:first-child { box-shadow: inset 4px 0 0 #b3261e; }
  tr.warning td:first-child { box-shadow: inset 4px 0 0 #9a5b00; }
</style>
