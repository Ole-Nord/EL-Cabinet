<script lang="ts">
  import { t } from '../i18n/i18n.svelte';
  import { LANGS } from '../i18n/lang';
  import type {
    EarthingSystem,
    Lang,
    MarkingProfile,
    NewProjectInput,
    Phases,
    PrefixScheme,
  } from '../model/types';

  interface Props {
    defaultDocLang: Lang;
    onsubmit: (input: NewProjectInput) => void;
    oncancel: () => void;
  }
  let { defaultDocLang, onsubmit, oncancel }: Props = $props();

  const EARTHING: EarthingSystem[] = ['TN-C-S', 'TN-S', 'TT'];
  const PROFILES: MarkingProfile[] = ['gost', 'iec', 'custom'];
  const PREFIXES: PrefixScheme[] = ['none', 'panelNumber', 'iec'];

  let name = $state('');
  let address = $state('');
  let client = $state('');
  let earthingSystem = $state<EarthingSystem>('TN-C-S');
  let phases = $state<Phases>(1);
  let markingProfile = $state<MarkingProfile>('gost');
  let prefixScheme = $state<PrefixScheme>('panelNumber'); // B7: default option 2
  // svelte-ignore state_referenced_locally
  let docLanguage = $state<Lang>(defaultDocLang);
  let busy = $state(false);
  let showError = $state(false);

  function submit(e: SubmitEvent) {
    e.preventDefault();
    if (!name.trim()) {
      showError = true;
      return;
    }
    busy = true;
    onsubmit({
      name: name.trim(),
      address: address.trim(),
      client: client.trim(),
      earthingSystem,
      phases,
      markingProfile,
      prefixScheme,
      docLanguage,
    });
  }
</script>

<form class="card form" onsubmit={submit}>
  <h2>{t('projects.new')}</h2>

  <label>
    {t('project.name')} *
    <input bind:value={name} placeholder={t('project.namePlaceholder')} />
    {#if showError && !name.trim()}<small class="error-text">{t('project.nameRequired')}</small>{/if}
  </label>
  <label>{t('project.address')}<input bind:value={address} /></label>
  <label>{t('project.client')}<input bind:value={client} /></label>

  <fieldset>
    <legend>{t('project.earthingSystem')}</legend>
    <div class="chips">
      {#each EARTHING as es (es)}
        <label class="chip"><input type="radio" bind:group={earthingSystem} value={es} />{es}</label>
      {/each}
    </div>
  </fieldset>

  <fieldset>
    <legend>{t('project.phases')}</legend>
    <div class="chips">
      <label class="chip"><input type="radio" bind:group={phases} value={1} />{t('project.phases.1')}</label>
      <label class="chip"><input type="radio" bind:group={phases} value={3} />{t('project.phases.3')}</label>
    </div>
  </fieldset>

  <label>
    {t('project.markingProfile')}
    <select bind:value={markingProfile}>
      {#each PROFILES as p (p)}<option value={p}>{t(`project.markingProfile.${p}`)}</option>{/each}
    </select>
  </label>

  <label>
    {t('project.prefixScheme')}
    <select bind:value={prefixScheme}>
      {#each PREFIXES as p (p)}<option value={p}>{t(`project.prefixScheme.${p}`)}</option>{/each}
    </select>
  </label>

  <label>
    {t('project.docLanguage')}
    <select bind:value={docLanguage}>
      {#each LANGS as l (l)}<option value={l}>{l.toUpperCase()}</option>{/each}
    </select>
  </label>

  <div class="row end">
    <button type="button" class="ghost" onclick={oncancel}>{t('project.cancel')}</button>
    <button type="submit" class="primary" disabled={busy}>{t('project.create')}</button>
  </div>
</form>
