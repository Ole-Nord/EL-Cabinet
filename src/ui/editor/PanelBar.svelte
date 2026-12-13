<script lang="ts">
  // Panel switcher and marking profile / prefix (B7, stage 4): one click GOST ↔ IEC.
  import { t } from '../../i18n/i18n.svelte';
  import type { MarkingProfile, PrefixScheme } from '../../model/types';
  import { panelTree } from '../../schema/panels';
  import type { Editor } from './editor.svelte';

  let { editor }: { editor: Editor } = $props();
  const project = $derived(editor.project);
  const tree = $derived(panelTree(project));
  const PROFILES: MarkingProfile[] = ['gost', 'iec', 'custom'];
  const PREFIXES: PrefixScheme[] = ['none', 'panelNumber', 'iec'];

  function setProfile(v: MarkingProfile) {
    project.markingProfile = v;
    editor.changed();
  }
  function setPrefix(v: PrefixScheme) {
    project.prefixScheme = v;
    editor.changed();
  }
  function add() {
    editor.addPanel(t('panel.newName', { n: Math.max(0, ...project.panels.map((p) => p.panelNo)) + 1 }), editor.panelNo);
  }
</script>

<div class="panel-bar">
  <label>{t('panel.select')}
    <select value={editor.panelNo} onchange={(e) => editor.openPanel(Number(e.currentTarget.value))}>
      {#each tree as n (n.panel.panelNo)}
        <option value={n.panel.panelNo}>{'  '.repeat(n.depth)}{n.depth ? '└ ' : ''}{n.panel.panelNo}. {n.panel.name}</option>
      {/each}
    </select>
  </label>
  <button class="ghost small-btn" title={t('panel.addTitle')} onclick={add}>{t('panel.add')}</button>
  <label>{t('marking.profile')}
    <select value={project.markingProfile} onchange={(e) => setProfile(e.currentTarget.value as MarkingProfile)}>
      {#each PROFILES as p (p)}<option value={p}>{t(`project.markingProfile.${p}`)}</option>{/each}
    </select>
  </label>
  <label>{t('marking.prefix')}
    <select value={project.prefixScheme} onchange={(e) => setPrefix(e.currentTarget.value as PrefixScheme)}>
      {#each PREFIXES as p (p)}<option value={p}>{t(`marking.prefix.${p}`)}</option>{/each}
    </select>
  </label>
</div>

<style>
  .panel-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .panel-bar label { display: flex; gap: 4px; align-items: center; font-size: .85rem; }
  .panel-bar select { max-width: 220px; }
</style>
