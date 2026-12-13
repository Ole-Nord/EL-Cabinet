<script lang="ts">
  import { catalog, importCsv, removeItem, saveItem } from '../../catalog/catalogStore.svelte';
  import { BASE_CATALOG } from '../../catalog/baseCatalog';
  import { catalogToCsv } from '../../catalog/csv';
  import { SERIES, type CatalogItem, type Series } from '../../catalog/types';
  import { i18n, t, tk } from '../../i18n/i18n.svelte';
  import type { FunctionClass } from '../../model/types';
  import { num, shortParams } from '../editor/format';

  let { onback }: { onback: () => void } = $props();

  let series = $state('');
  let fc = $state('');
  let q = $state('');
  let message = $state('');
  let editing = $state<CatalogItem | null>(null);

  const CLASSES: FunctionClass[] = ['switchDisconnector', 'mcb', 'rcd', 'rcbo', 'spd', 'voltageRelay', 'contactor', 'impulseRelay', 'timer', 'meter', 'busbar', 'terminal', 'enclosure'];
  const list = $derived(
    catalog.items.filter(
      (i) =>
        (!series || i.series === series) &&
        (!fc || i.functionClass === fc) &&
        (!q || `${i.names[i18n.lang]} ${i.article}`.toLowerCase().includes(q.toLowerCase())),
    ),
  );

  function exportCsv() {
    const blob = new Blob([catalogToCsv(catalog.items)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'panel-designer-catalog.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function onFile(e: Event) {
    const file = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    const r = await importCsv(await file.text());
    message = t('catalog.imported', { n: r.items.length }) + (r.problems.length ? ` · ${t('catalog.problems', { rows: r.problems.map((p) => p.row).join(', ') })}` : '');
    (e.currentTarget as HTMLInputElement).value = '';
  }

  function newItem(): CatalogItem {
    return {
      id: `user-${Date.now().toString(36)}`,
      article: '',
      series: (series || 'Acti9') as Series,
      functionClass: (fc || 'mcb') as FunctionClass,
      params: {},
      names: { ru: '', en: '', lv: '' },
      datasheetUrl: '',
      verified: false,
      source: 'user',
      user: true,
    };
  }

  async function save() {
    if (!editing) return;
    const item = $state.snapshot(editing) as CatalogItem;
    if (!item.names.en) item.names.en = item.names.ru;
    if (!item.names.lv) item.names.lv = item.names.ru;
    if (item.verified && !item.verifiedAt) item.verifiedAt = new Date().toISOString().slice(0, 10);
    await saveItem(item);
    editing = null;
  }

  const isBase = (id: string) => BASE_CATALOG.some((b) => b.id === id);
</script>

<section class="catalog">
  <div class="row">
    <button class="link back" onclick={onback}>← {t('projects.back')}</button>
  </div>
  <h2>{t('catalog.title')}</h2>
  <p class="small muted">{t('catalog.articleHint')}</p>

  <div class="row wrap filters">
    <select bind:value={series}><option value="">{t('catalog.series')}: {t('catalog.all')}</option>{#each SERIES as s (s)}<option value={s}>{s}</option>{/each}</select>
    <select bind:value={fc}><option value="">{t('catalog.type')}: {t('catalog.all')}</option>{#each CLASSES as c (c)}<option value={c}>{tk(`fc.${c}`)}</option>{/each}</select>
    <input placeholder={t('catalog.search')} bind:value={q} />
  </div>
  <div class="row wrap">
    <button class="primary" onclick={() => (editing = newItem())}>+ {t('catalog.add')}</button>
    <button class="ghost" onclick={exportCsv}>⤓ {t('catalog.export')}</button>
    <label class="ghost filebtn">⤒ {t('catalog.import')}<input type="file" accept=".csv,text/csv" onchange={onFile} /></label>
  </div>
  {#if message}<p class="notice">{message}</p>{/if}

  {#if editing}
    {@const it = editing}
    <div class="card form">
      <div class="grid2">
        <label>{t('dev.series')}<select bind:value={it.series}>{#each SERIES as s (s)}<option value={s}>{s}</option>{/each}</select></label>
        <label>{t('dev.type')}<select bind:value={it.functionClass}>{#each CLASSES as c (c)}<option value={c}>{tk(`fc.${c}`)}</option>{/each}</select></label>
        <label>{t('dev.article')}<input bind:value={it.article} /></label>
        <label class="inline"><input type="checkbox" bind:checked={it.verified} /> {t('catalog.verified')}</label>
      </div>
      <label>{t('catalog.nameRu')}<input bind:value={it.names.ru} /></label>
      <label>{t('catalog.nameEn')}<input bind:value={it.names.en} /></label>
      <label>{t('catalog.nameLv')}<input bind:value={it.names.lv} /></label>
      <div class="grid3">
        <label>{t('param.poles')}<input value={it.params.poles ?? ''} oninput={(e) => (it.params.poles = (e.currentTarget.value || undefined) as never)} /></label>
        <label>{t('param.inA')}<input inputmode="decimal" value={it.params.inA ?? ''} oninput={(e) => (it.params.inA = num(e.currentTarget.value))} /></label>
        <label>{t('param.curve')}<input value={it.params.curve ?? ''} oninput={(e) => (it.params.curve = (e.currentTarget.value || undefined) as never)} /></label>
        <label>{t('param.icnKA')}<input inputmode="decimal" value={it.params.icnKA ?? ''} oninput={(e) => (it.params.icnKA = num(e.currentTarget.value))} /></label>
        <label>{t('param.idnMA')}<input inputmode="decimal" value={it.params.idnMA ?? ''} oninput={(e) => (it.params.idnMA = num(e.currentTarget.value))} /></label>
        <label>{t('param.rcdType')}<input value={it.params.rcdType ?? ''} oninput={(e) => (it.params.rcdType = (e.currentTarget.value || undefined) as never)} /></label>
        <label>{t('param.modules')}<input inputmode="decimal" value={it.params.modules ?? ''} oninput={(e) => (it.params.modules = num(e.currentTarget.value))} /></label>
        <label class="inline"><input type="checkbox" checked={!!it.params.rcdSelective} onchange={(e) => (it.params.rcdSelective = e.currentTarget.checked)} /> {t('param.rcdSelective')}</label>
      </div>
      {#if it.functionClass === 'enclosure'}
        <div class="grid2">
          <label>{t('catalog.rows')}<input inputmode="numeric" value={it.enclosure?.rows ?? ''} oninput={(e) => (it.enclosure = { rows: num(e.currentTarget.value) ?? 1, modulesPerRow: it.enclosure?.modulesPerRow ?? 12 })} /></label>
          <label>{t('catalog.perRow')}<input inputmode="numeric" value={it.enclosure?.modulesPerRow ?? ''} oninput={(e) => (it.enclosure = { rows: it.enclosure?.rows ?? 1, modulesPerRow: num(e.currentTarget.value) ?? 12 })} /></label>
        </div>
      {/if}
      <label>{t('catalog.datasheet')}<input bind:value={it.datasheetUrl} /></label>
      <label>{t('catalog.source')}<input bind:value={it.source} /></label>
      <div class="row end">
        {#if it.user && isBase(it.id)}<button class="ghost" onclick={async () => { await removeItem(it.id); editing = null; }}>{t('catalog.resetToBase')}</button>{/if}
        {#if it.user && !isBase(it.id)}<button class="ghost danger" onclick={async () => { await removeItem(it.id); editing = null; }}>{t('projects.delete')}</button>{/if}
        <button class="ghost" onclick={() => (editing = null)}>{t('project.cancel')}</button>
        <button class="primary" disabled={!it.names.ru.trim()} onclick={save}>{t('catalog.save')}</button>
      </div>
    </div>
  {/if}

  <p class="small muted">{t('catalog.count', { n: list.length })}</p>
  <ul class="list">
    {#each list as i (i.id)}
      <li>
        <button class="link item" onclick={() => (editing = structuredClone($state.snapshot(i)) as CatalogItem)}>
          <span class="series">{i.series}</span>
          <span class="name">{i.names[i18n.lang]}</span>
          <span class="small muted">{shortParams(i.functionClass, i.params)}{i.params.modules ? ` · ${i.params.modules} мод.` : ''}</span>
          <span class="small">{i.article || t('dev.noArticle')}</span>
          <span class="small" class:ok={i.verified} class:warn-text={!i.verified}>{i.verified ? t('catalog.verified') : t('catalog.unverified')}{i.user ? ` · ${t('catalog.user')}` : ''}</span>
        </button>
      </li>
    {/each}
  </ul>
</section>

<style>
  .catalog { display: grid; gap: 10px; }
  .filters select, .filters input { width: auto; flex: 1 1 160px; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .grid3 { display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 8px; }
  .inline { display: flex !important; align-items: center; gap: 8px; }
  .inline input { width: auto; min-height: 0; }
  .filebtn { position: relative; display: inline-flex; align-items: center; border: 1px solid var(--line); border-radius: 8px; padding: 8px 14px; cursor: pointer; }
  .filebtn input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
  .item { display: grid !important; grid-template-columns: 60px 1fr; gap: 2px 10px; }
  .item .series { grid-row: span 4; font-weight: 600; color: var(--accent); }
  .ok { color: #1e7a3a; }
  .warn-text { color: #9a5b00; }
</style>
