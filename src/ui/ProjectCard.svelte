<script lang="ts">
  import { i18n, t } from '../i18n/i18n.svelte';
  import type { Project } from '../model/types';
  import { isDraftNumber } from '../registry/numbering';
  import type { ProjectPatch } from '../registry/projectService';
  import { displayNumber, formatTime } from './format';

  interface Props {
    project: Project;
    onback: () => void;
    ondelete: () => void;
    onsave: (patch: ProjectPatch) => void;
  }
  let { project, onback, ondelete, onsave }: Props = $props();

  let editing = $state(false);
  let name = $state('');
  let address = $state('');
  let client = $state('');

  function edit() {
    name = project.name;
    address = project.address;
    client = project.client;
    editing = true;
  }

  function save(e: SubmitEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    onsave({ name: name.trim(), address: address.trim(), client: client.trim() });
    editing = false;
  }
</script>

<section class="card">
  <button class="link back" onclick={onback}>← {t('projects.back')}</button>
  <h2><span class="num" class:draft={isDraftNumber(project.number)}>{displayNumber(project.number)}</span> {project.name}</h2>
  {#if isDraftNumber(project.number)}<p class="muted small">{t('project.draftHint')}</p>{/if}

  {#if editing}
    <form class="form" onsubmit={save}>
      <label>{t('project.name')} *<input bind:value={name} /></label>
      <label>{t('project.address')}<input bind:value={address} /></label>
      <label>{t('project.client')}<input bind:value={client} /></label>
      <div class="row end">
        <button type="button" class="ghost" onclick={() => (editing = false)}>{t('project.cancel')}</button>
        <button type="submit" class="primary" disabled={!name.trim()}>{t('project.save')}</button>
      </div>
    </form>
  {:else}
    <dl class="props">
      <dt>{t('project.address')}</dt><dd>{project.address || '—'}</dd>
      <dt>{t('project.client')}</dt><dd>{project.client || '—'}</dd>
      <dt>{t('project.earthingSystem')}</dt><dd>{project.earthingSystem}</dd>
      <dt>{t('project.phases')}</dt><dd>{t(project.phases === 1 ? 'project.phases.1' : 'project.phases.3')}</dd>
      <dt>{t('project.markingProfile')}</dt><dd>{t(`project.markingProfile.${project.markingProfile}`)}</dd>
      <dt>{t('project.prefixScheme')}</dt><dd>{t(`project.prefixScheme.${project.prefixScheme}`)}</dd>
      <dt>{t('project.docLanguage')}</dt><dd>{project.docLanguage.toUpperCase()}</dd>
      <dt>{t('project.createdAt')}</dt><dd>{formatTime(project.createdAt, i18n.lang)}</dd>
      <dt>{t('project.updatedAt')}</dt><dd>{formatTime(project.updatedAt, i18n.lang)}</dd>
    </dl>
    <p class="muted">{t('project.stageNote')}</p>
    <div class="row end">
      <button class="ghost" onclick={edit}>{t('project.edit')}</button>
      <button class="ghost danger" onclick={ondelete}>{t('projects.delete')}</button>
    </div>
  {/if}
</section>
