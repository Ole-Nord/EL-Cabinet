<script lang="ts">
  import { i18n, t } from '../i18n/i18n.svelte';
  import type { Project } from '../model/types';

  interface Props {
    project: Project;
    onback: () => void;
    ondelete: () => void;
  }
  let { project, onback, ondelete }: Props = $props();

  const created = $derived(new Date(project.createdAt).toLocaleString(i18n.lang));
</script>

<section class="card">
  <button class="link back" onclick={onback}>← {t('projects.back')}</button>
  <h2><span class="num">{project.number}</span> {project.name}</h2>
  <dl class="props">
    <dt>{t('project.address')}</dt><dd>{project.address || '—'}</dd>
    <dt>{t('project.client')}</dt><dd>{project.client || '—'}</dd>
    <dt>{t('project.earthingSystem')}</dt><dd>{project.earthingSystem}</dd>
    <dt>{t('project.phases')}</dt><dd>{t(project.phases === 1 ? 'project.phases.1' : 'project.phases.3')}</dd>
    <dt>{t('project.markingProfile')}</dt><dd>{t(`project.markingProfile.${project.markingProfile}`)}</dd>
    <dt>{t('project.prefixScheme')}</dt><dd>{t(`project.prefixScheme.${project.prefixScheme}`)}</dd>
    <dt>{t('project.docLanguage')}</dt><dd>{project.docLanguage.toUpperCase()}</dd>
    <dt>{t('project.createdAt')}</dt><dd>{created}</dd>
  </dl>
  <p class="muted">{t('project.stageNote')}</p>
  <div class="row end">
    <button class="ghost danger" onclick={ondelete}>{t('projects.delete')}</button>
  </div>
</section>
