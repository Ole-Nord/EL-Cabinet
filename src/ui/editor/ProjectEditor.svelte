<script lang="ts">
  import { resetDiagram } from '../../schema/layout';
  import Palette from './Palette.svelte';
  import { onDestroy } from 'svelte';
  import { t } from '../../i18n/i18n.svelte';
  import type { Project } from '../../model/types';
  import { panelGroups } from '../../schema/topology';
  import ProjectCard from '../ProjectCard.svelte';
  import ChecksPanel from './ChecksPanel.svelte';
  import Diagram from './Diagram.svelte';
  import { Editor } from './editor.svelte';
  import GroupsTable from './GroupsTable.svelte';
  import Inspector from './Inspector.svelte';
  import RailView from './RailView.svelte';
  import PanelBar from './PanelBar.svelte';
  import PlanView from '../plan/PlanView.svelte';
  import DocumentsView from '../docs/DocumentsView.svelte';

  interface Props {
    project: Project;
    onback: () => void;
    ondelete: () => void;
    onsaved: (p: Project) => void;
  }
  let { project, onback, ondelete, onsaved }: Props = $props();

  // svelte-ignore state_referenced_locally
  const editor = new Editor(project, onsaved);
  $effect(() => editor.external(project));
  onDestroy(() => void editor.flush());

  type Tab = 'card' | 'diagram' | 'layout' | 'plan' | 'groups' | 'checks' | 'docs';
  let tab = $state<Tab>(window.innerWidth < 700 ? 'groups' : 'diagram');
  const errors = $derived(editor.violations.filter((v) => v.level === 'error').length);
  const warnings = $derived(editor.violations.length - errors);
</script>

<section class="editor">
  <div class="row">
    <button class="link back" onclick={async () => { await editor.flush(); onback(); }}>← {t('projects.back')}</button>
    <span class="num title">{editor.project.number} {editor.project.name}</span>
  </div>
  <nav class="tabs">
    <button class:active={tab === 'card'} onclick={() => (tab = 'card')}>{t('tab.card')}</button>
    <button class:active={tab === 'diagram'} onclick={() => (tab = 'diagram')}>{t('tab.diagram')}</button>
    <button class:active={tab === 'layout'} onclick={() => (tab = 'layout')}>{t('tab.layout')}</button>
    <button class:active={tab === 'plan'} onclick={() => (tab = 'plan')}>{t('tab.plan')}</button>
    <button class:active={tab === 'groups'} onclick={() => (tab = 'groups')}>{t('tab.groups')} ({panelGroups(editor.project, editor.panelNo).length})</button>
    <button class:active={tab === 'checks'} onclick={() => (tab = 'checks')}>
      {t('tab.checks')}
      {#if errors}<span class="pill err">{errors}</span>{/if}
      {#if warnings}<span class="pill wrn">{warnings}</span>{/if}
    </button>
    <button class:active={tab === 'docs'} onclick={() => (tab = 'docs')}>{t('tab.docs')}</button>
  </nav>
  {#if tab !== 'card' && tab !== 'plan' && tab !== 'docs'}<PanelBar {editor} />{/if}

  {#if tab === 'card'}
    <ProjectCard
      project={editor.project}
      {onback}
      {ondelete}
      onsave={(patch) => { Object.assign(editor.project, patch); editor.changed(); void editor.flush(); }}
    />
  {:else if tab === 'diagram'}
    <div class="row">
      <p class="small muted">{t('diagram.symbolsNote')} {t('diagram.dragHint')}</p>
      <button class="ghost small-btn" onclick={() => { resetDiagram(editor.project, editor.panelNo); editor.changed(); }}>{t('diagram.autoLayout')}</button>
    </div>
    <div class="split3">
      <Palette {editor} />
      <Diagram {editor} />
      <Inspector {editor} />
    </div>
  {:else if tab === 'layout'}
    <div class="split2">
      <RailView {editor} />
      {#if editor.selection}<Inspector {editor} />{/if}
    </div>
  {:else if tab === 'plan'}
    <PlanView {editor} />
  {:else if tab === 'groups'}
    <GroupsTable {editor} onopen={(n) => (editor.selection = { kind: 'group', groupNo: n })} />
    {#if editor.selection}<Inspector {editor} />{/if}
  {:else if tab === 'docs'}
    <DocumentsView {editor} />
  {:else}
    <ChecksPanel {editor} onpick={(v) => (tab = v.pointId ? 'plan' : window.innerWidth < 700 ? 'groups' : 'diagram')} />
  {/if}
</section>

<style>
  .editor { display: grid; gap: 10px; }
  .title { font-weight: 600; }
  .tabs { display: flex; gap: 4px; overflow-x: auto; border-bottom: 1px solid var(--line); }
  .tabs button { background: none; border: none; border-bottom: 3px solid transparent; border-radius: 0; padding: 8px 12px; white-space: nowrap; }
  .tabs button.active { border-bottom-color: var(--accent); font-weight: 600; }
  .pill { display: inline-block; min-width: 18px; padding: 0 5px; border-radius: 9px; color: #fff; font-size: .75rem; margin-left: 4px; }
  .err { background: #b3261e; }
  .wrn { background: #9a5b00; }
  .split3, .split2 { display: grid; gap: 10px; }
  @media (min-width: 1000px) { .split2 { grid-template-columns: minmax(0, 1fr) 320px; align-items: start; } }
  @media (min-width: 1000px) { .split3 { grid-template-columns: 200px minmax(0, 1fr) 320px; align-items: start; } }
</style>
