<script lang="ts">
  import { catalog } from '../../catalog/catalogStore.svelte';
  import { download, downloadPng, downloadSvg, printSheets } from '../../docs/output';
  import { buildSheets, CSV_DOCS, DOC_IDS, docCsv, type DocId, type PaperSize } from '../../docs/sheets';
  import { toCsv } from '../../docs/svg';
  import { tr } from '../../i18n/dict';
  import { LANGS } from '../../i18n/lang';
  import { t, tk } from '../../i18n/i18n.svelte';
  import type { Lang } from '../../model/types';
  import { projectToJson } from '../../registry/transfer';
  import type { Editor } from '../editor/editor.svelte';

  // B11: output documents. PDF through the browser's print dialog ("Save as PDF"),
  // drawings also as SVG / PNG, tables as CSV, the project as JSON.
  let { editor }: { editor: Editor } = $props();
  const project = $derived(editor.project);

  let size = $state<PaperSize>('A4');
  let ugo = $state(false);
  let date = $state(new Date().toISOString().slice(0, 10));
  let panelSel = $state<'all' | number>('all');
  let chosen = $state<Record<DocId, boolean>>({ diagram: true, structure: true, layout: true, plan: true, groups: true, spec: true, cables: true, labels: true });
  let preview = $state(false);

  const lang = $derived(project.docLanguage);
  const docs = $derived(DOC_IDS.filter((d) => chosen[d]));
  const opts = $derived({ lang, size, ugo, date, author: project.settings.author ?? '' });
  const sheets = $derived(buildSheets(project, catalog.items, opts, docs, panelSel === 'all' ? undefined : [panelSel]));
  const panels = $derived([...project.panels].sort((a, b) => a.panelNo - b.panelNo));

  function setLang(v: Lang) { project.docLanguage = v; editor.changed(); }
  function setAuthor(v: string) {
    if (v.trim()) project.settings.author = v; else delete project.settings.author;
    editor.changed();
  }
  function csv(doc: DocId, panelNo?: number) {
    const nos = doc === 'groups' ? (panelNo !== undefined ? [panelNo] : panels.map((p) => p.panelNo)) : [undefined];
    let header: string[] = [];
    const rows: string[][] = [];
    for (const n of nos) {
      const r = docCsv(project, catalog.items, doc, lang, n);
      header = doc === 'groups' ? [tr(lang, 'doc.panel'), ...r.header] : r.header;
      rows.push(...(doc === 'groups' ? r.rows.map((row) => [String(n), ...row]) : r.rows));
    }
    download(`${project.number}-${doc}.csv`, toCsv(header, rows), 'text/csv;charset=utf-8');
  }
  function exportJson() {
    download(`${project.number}.json`, projectToJson($state.snapshot(project)), 'application/json');
  }
</script>

<div class="docs">
  <aside class="opts">
    <label>{t('docs.lang')}
      <select value={lang} onchange={(e) => setLang(e.currentTarget.value as Lang)}>
        {#each LANGS as l (l)}<option value={l}>{l.toUpperCase()}</option>{/each}
      </select>
    </label>
    <div class="grid2">
      <label>{t('docs.size')}
        <select bind:value={size}><option value="A4">A4</option><option value="A3">A3</option></select>
      </label>
      <label>{t('docs.date')}<input type="date" bind:value={date} /></label>
    </div>
    <label>{t('docs.author')}<input value={project.settings.author ?? ''} oninput={(e) => setAuthor(e.currentTarget.value)} /></label>
    <label>{t('docs.panels')}
      <select value={String(panelSel)} onchange={(e) => (panelSel = e.currentTarget.value === 'all' ? 'all' : Number(e.currentTarget.value))}>
        <option value="all">{t('docs.allPanels')}</option>
        {#each panels as p (p.panelNo)}<option value={String(p.panelNo)}>{p.panelNo}. {p.name}</option>{/each}
      </select>
    </label>
    <label class="inline"><input type="checkbox" bind:checked={ugo} /> {t('docs.planUgo')}</label>

    <b class="small">{t('docs.which')}</b>
    <ul class="list">
      {#each DOC_IDS as d (d)}
        <li>
          <label class="inline"><input type="checkbox" bind:checked={chosen[d]} /> {tk(`docs.doc.${d}`)}</label>
          {#if CSV_DOCS.includes(d)}<button class="link small" onclick={() => csv(d, panelSel === 'all' ? undefined : panelSel)}>CSV</button>{/if}
        </li>
      {/each}
    </ul>
    <button class="primary" disabled={!sheets.length} onclick={() => printSheets(sheets, `${project.number} ${project.name}`)}>{t('docs.print', { n: sheets.length })}</button>
    <p class="small muted">{t('docs.printHint')}</p>
    <hr />
    <button class="ghost" onclick={exportJson}>{t('docs.exportJson')}</button>
    <p class="small muted">{t('docs.importHint')}</p>
  </aside>

  <section class="sheets">
    <div class="row">
      <b>{t('docs.sheets', { n: sheets.length })}</b>
      <label class="inline small"><input type="checkbox" bind:checked={preview} /> {t('docs.preview')}</label>
    </div>
    <ul class="list">
      {#each sheets as s (s.code + s.doc)}
        <li class="sheet-row">
          <span class="code">{s.code}</span>
          <span class="ttl">{s.title.replace('\n', ' · ')}</span>
          <span class="small muted">{s.size} {s.landscape ? '↔' : '↕'} · {s.no}/{s.of}</span>
          <span class="btns">
            <button class="link small" onclick={() => downloadSvg(s)}>SVG</button>
            <button class="link small" onclick={() => downloadPng(s)}>PNG</button>
          </span>
        </li>
        {#if preview}<li class="pv" class:land={s.landscape}>{@html s.svg}</li>{/if}
      {/each}
    </ul>
  </section>
</div>

<style>
  .docs { display: grid; gap: 12px; }
  @media (min-width: 1000px) { .docs { grid-template-columns: 300px minmax(0, 1fr); align-items: start; } }
  .opts { display: grid; gap: 8px; align-content: start; background: #fff; border: 1px solid var(--line); border-radius: 8px; padding: 10px; }
  .opts label { display: grid; gap: 2px; }
  .opts label.inline, .list label.inline { display: flex; gap: 6px; align-items: center; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .list { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  .list li { display: flex; gap: 8px; align-items: center; justify-content: space-between; }
  .sheet-row { flex-wrap: wrap; background: #fff; border: 1px solid var(--line); border-radius: 6px; padding: 6px 8px; }
  .code { font-family: ui-monospace, monospace; font-weight: 600; }
  .ttl { flex: 1; min-width: 160px; }
  .btns { display: flex; gap: 10px; }
  .pv { display: block !important; background: #e9edf1; padding: 6px; border-radius: 6px; }
  .pv :global(svg) { width: 100%; height: auto; display: block; box-shadow: 0 1px 4px rgba(0, 0, 0, .2); background: #fff; }
  .pv:not(.land) :global(svg) { max-width: 520px; margin: 0 auto; }
  .docs input[type="checkbox"] { width: 18px; height: 18px; min-height: 0; flex: none; margin: 0; padding: 0; }
  hr { border: none; border-top: 1px solid var(--line); width: 100%; }
</style>
