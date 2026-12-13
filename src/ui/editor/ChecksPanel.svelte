<script lang="ts">
  import { t, tk } from '../../i18n/i18n.svelte';
  import { findItem } from '../../catalog/catalog';
  import { catalog } from '../../catalog/catalogStore.svelte';
  import { panelDevices, params } from '../../schema/topology';
  import type { Editor } from './editor.svelte';
  import { num } from './format';

  let { editor, onpick }: { editor: Editor; onpick: () => void } = $props();
  const project = $derived(editor.project);
  const errors = $derived(editor.violations.filter((v) => v.level === 'error').length);
  const warnings = $derived(editor.violations.length - errors);
  const panel = $derived(project.panels.find((p) => p.panelNo === editor.panelNo)!);
  const enc = $derived(findItem(catalog.items, panel.enclosureRef)?.enclosure);
  const used = $derived(panelDevices(project, editor.panelNo).reduce((s, d) => s + (params(d, catalog.items).modules ?? 0), 0));

  const waived = $derived(project.groups.filter((g) => g.panelNo === editor.panelNo && g.rcdWaived).map((g) => g.groupNo));

  function pick(v: (typeof editor.violations)[number]) {
    if (v.deviceId) editor.selection = { kind: 'device', id: v.deviceId };
    else if (v.groupNo !== undefined) editor.selection = { kind: 'group', groupNo: v.groupNo };
    else editor.selection = { kind: 'start' };
    onpick();
  }
</script>

<section class="card checks">
  <p class="disclaimer">{t('app.disclaimer')}</p>
  {#if editor.violations.length === 0}
    <p class="ok">✓ {t('checks.none')}</p>
  {:else}
    <p class="small">{t('checks.summary', { errors, warnings })}</p>
    <ul>
      {#each editor.violations as v, i (i)}
        <li class:error={v.level === 'error'}>
          <button class="link" onclick={() => pick(v)}><b>{v.ruleId}</b> {tk(v.messageKey, v.params)}</button>
        </li>
      {/each}
    </ul>
  {/if}
  {#if waived.length > 0}
    <p class="small waived">{t('checks.rcdWaived', { groups: waived.join(', ') })}</p>
  {/if}
  {#if enc}
    <p class="small">{t('panel.fill', { used, capacity: enc.rows * enc.modulesPerRow, fill: Math.round((used / (enc.rows * enc.modulesPerRow)) * 100) })}</p>
  {/if}

  <details>
    <summary>{t('checks.cableTable')}</summary>
    <p class="small muted">{t('checks.cableNote')}</p>
    <table>
      <thead><tr><th>{t('group.section')}</th><th>In max, A</th><th></th></tr></thead>
      <tbody>
        {#each project.settings.cableTable as r, i (i)}
          <tr>
            <td><input inputmode="decimal" value={r.sectionMm2} oninput={(e) => { r.sectionMm2 = num(e.currentTarget.value) ?? r.sectionMm2; editor.changed(); }} /></td>
            <td><input inputmode="decimal" value={r.maxBreakerA} oninput={(e) => { r.maxBreakerA = num(e.currentTarget.value) ?? r.maxBreakerA; editor.changed(); }} /></td>
            <td><button class="ghost" onclick={() => { project.settings.cableTable.splice(i, 1); editor.changed(); }}>{t('checks.removeRow')}</button></td>
          </tr>
        {/each}
      </tbody>
    </table>
    <button class="ghost" onclick={() => { project.settings.cableTable.push({ sectionMm2: 25, maxBreakerA: 80 }); editor.changed(); }}>{t('checks.addRow')}</button>
  </details>
</section>

<style>
  .checks { display: grid; gap: 8px; }
  ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 4px; }
  li button { text-align: left; color: #9a5b00; padding: 6px 0; min-height: 0; }
  li.error button { color: #b3261e; }
  .ok { color: #1e7a3a; font-weight: 600; }
  table { border-collapse: collapse; }
  td { padding: 2px 4px; }
  td input { width: 90px; min-height: 34px; }
</style>
