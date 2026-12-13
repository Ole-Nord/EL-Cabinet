<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { i18n, setLang, t } from './i18n/i18n.svelte';
  import { LANGS } from './i18n/lang';
  import type { IndexEntry, Lang, NewProjectInput, Project } from './model/types';
  import { projects } from './services';
  import { scheduleSync, startSync, sync } from './sync/syncController.svelte';
  import { displayNumber } from './ui/format';
  import PwaStatus from './ui/PwaStatus.svelte';
  import SyncPanel from './ui/SyncPanel.svelte';
  import ProjectForm from './ui/ProjectForm.svelte';
  import { loadCatalog } from './catalog/catalogStore.svelte';
  import CatalogView from './ui/catalog/CatalogView.svelte';
  import ProjectEditor from './ui/editor/ProjectEditor.svelte';
  import { fillFromSample, sampleInput, type SampleId } from './registry/samples';
  import { fillFrom, inputFrom, parseProjectJson } from './registry/transfer';

  type View = { kind: 'list' } | { kind: 'create' } | { kind: 'catalog' } | { kind: 'project'; project: Project };

  let view = $state<View>({ kind: 'list' });
  let entries = $state<IndexEntry[]>([]);
  let notice = $state('');
  let error = $state('');

  async function refresh() {
    entries = await projects.list();
  }

  async function create(input: NewProjectInput) {
    error = '';
    try {
      const project = await projects.create(input);
      notice = t('projects.created', { number: displayNumber(project.number) });
      await refresh();
      scheduleSync();
      view = { kind: 'project', project };
    } catch (e) {
      error = String(e);
    }
  }

  let sample = $state<'' | SampleId>('');
  async function createSample(id: SampleId) {
    error = '';
    try {
      const created = await projects.create(sampleInput(id, t(`sample.${id}`)));
      const project = await projects.save(fillFromSample(created, id));
      notice = t('projects.created', { number: displayNumber(project.number) });
      await refresh();
      scheduleSync();
      view = { kind: 'project', project };
    } catch (e) {
      error = String(e);
    } finally {
      sample = '';
    }
  }

  // B11: project import from JSON — a copy with a new number from the registry
  let importInput = $state<HTMLInputElement>();
  async function importFile(file: File | undefined) {
    if (!file) return;
    error = '';
    try {
      const source = parseProjectJson(await file.text());
      const created = await projects.create(inputFrom(source));
      const project = await projects.save(fillFrom(created, source));
      notice = t('projects.imported', { number: displayNumber(project.number), from: source.number || '—' });
      await refresh();
      scheduleSync();
      view = { kind: 'project', project };
    } catch (e) {
      error = t('projects.importError', { msg: e instanceof Error ? e.message : String(e) });
    } finally {
      if (importInput) importInput.value = '';
    }
  }

  async function open(id: string) {
    const project = await projects.open(id);
    if (project) view = { kind: 'project', project };
  }

  async function remove(entry: IndexEntry) {
    if (!confirm(t('projects.confirmDelete', { number: displayNumber(entry.number) }))) return;
    await projects.delete(entry.id);
    scheduleSync();
    notice = '';
    await refresh();
    view = { kind: 'list' };
  }

  // Reload what is on screen after a sync brought changes (new number, edits, deletions).
  $effect(() => {
    if (sync.revision === 0) return;
    untrack(() => {
      void refresh();
      reloadOpenProject();
    });
  });

  function reloadOpenProject() {
    const current = view;
    if (current.kind === 'project') {
      void projects.open(current.project.id).then((p) => {
        if (view.kind === 'project' && view.project.id === current.project.id) {
          view = p ? { kind: 'project', project: p } : { kind: 'list' };
        }
      });
    }
  }

  onMount(() => {
    document.documentElement.lang = i18n.lang;
    void refresh();
    void loadCatalog();
    return startSync();
  });
</script>

<header class="topbar">
  <h1>{t('app.title')}</h1>
  <label class="lang">
    <span class="sr-only">{t('app.language')}</span>
    <select value={i18n.lang} onchange={(e) => setLang(e.currentTarget.value as Lang)}>
      {#each LANGS as lang (lang)}
        <option value={lang}>{lang.toUpperCase()}</option>
      {/each}
    </select>
  </label>
</header>

<p class="disclaimer">{t('app.disclaimer')}</p>
<PwaStatus />
<SyncPanel />

<main>
  {#if notice}<p class="notice">{notice}</p>{/if}
  {#if error}<p class="error">{error}</p>{/if}

  {#if view.kind === 'list'}
    <section>
      <div class="row">
        <h2>{t('projects.title')}</h2>
        <span class="row">
          <button class="ghost" onclick={() => { notice = ''; view = { kind: 'catalog' }; }}>{t('nav.catalog')}</button>
          <select class="sample" aria-label={t('sample.create')} bind:value={sample} onchange={() => sample && createSample(sample)}>
            <option value="">{t('sample.create')}</option>
            <option value="apartment">{t('sample.apartment')}</option>
            <option value="house">{t('sample.house')}</option>
          </select>
          <button class="ghost" onclick={() => importInput?.click()}>{t('projects.import')}</button>
          <input bind:this={importInput} type="file" accept=".json,application/json" hidden onchange={(e) => importFile(e.currentTarget.files?.[0])} />
          <button class="primary" onclick={() => { notice = ''; view = { kind: 'create' }; }}>
            + {t('projects.new')}
          </button>
        </span>
      </div>
      {#if entries.length === 0}
        <p class="muted">{t('projects.empty')}</p>
      {:else}
        <ul class="list">
          {#each entries as entry (entry.id)}
            <li>
              <button class="link" onclick={() => open(entry.id)}>
                <strong class="num" class:draft={entry.number.startsWith('DRAFT-')}>{displayNumber(entry.number)}</strong>
                <span>{entry.name}</span>
              </button>
              <button class="ghost" onclick={() => remove(entry)} aria-label={t('projects.delete')}>
                {t('projects.delete')}
              </button>
            </li>
          {/each}
        </ul>
      {/if}
      <p class="muted small">{t('app.storageLocal')}</p>
    </section>
  {:else if view.kind === 'catalog'}
    <CatalogView onback={() => (view = { kind: 'list' })} />
  {:else if view.kind === 'create'}
    <ProjectForm defaultDocLang={i18n.lang} onsubmit={create} oncancel={() => (view = { kind: 'list' })} />
  {:else}
    {#key view.project.id}
    <ProjectEditor
      project={view.project}
      onsaved={() => void refresh()}
      onback={() => { notice = ''; view = { kind: 'list' }; }}
      ondelete={() => view.kind === 'project' && remove(view.project)}
    />
    {/key}
  {/if}
</main>
