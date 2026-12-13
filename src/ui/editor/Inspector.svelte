<script lang="ts">
  import { groupPoints, loadFromPoints } from '../../schema/points';
  import { isLatinDesignation } from '../../schema/marking';
  import { arrangeBranch } from '../../schema/layout';
  import { catalog } from '../../catalog/catalogStore.svelte';
  import { findItem } from '../../catalog/catalog';
  import { SERIES } from '../../catalog/types';
  import { i18n, t, tk } from '../../i18n/i18n.svelte';
  import type { Curve, DeviceParams, GroupPhase, GroupPurpose, PanelRole, Poles, RcdType } from '../../model/types';
  import { panelDescendants, panelTree } from '../../schema/panels';
  import { DEFAULT_DEMAND_FACTOR, groupCurrent, round1 } from '../../schema/calc';
  import { allowedNext, allowedNextIn, fitsPhases, setParent } from '../../schema/edit';
  import { byId, cableOf, groupDevice, params, possibleParents } from '../../schema/topology';
  import type { Editor } from './editor.svelte';
  import { num, shortParams } from './format';

  let { editor }: { editor: Editor } = $props();

  const project = $derived(editor.project);
  const sel = $derived(editor.selection);
  const panel = $derived(project.panels.find((p) => p.panelNo === editor.panelNo)!);
  const device = $derived(sel?.kind === 'device' ? byId(project, sel.id) : undefined);
  const group = $derived(sel?.kind === 'group' ? project.groups.find((g) => g.panelNo === editor.panelNo && g.groupNo === sel.groupNo) : undefined);
  const item = $derived(device ? findItem(catalog.items, device.catalogRef) : undefined);
  const effective = $derived(device ? params(device, catalog.items) : {});
  let seriesFilter = $state<string>('');
  const options = $derived(
    device
      ? catalog.items.filter(
          (i) => i.functionClass === device.functionClass && (!seriesFilter || i.series === seriesFilter) && (fitsPhases(i.params.poles, project.phases) || i.id === device.catalogRef),
        )
      : [],
  );
  const enclosures = $derived(catalog.items.filter((i) => i.functionClass === 'enclosure'));
  const mine = $derived(
    editor.violations.filter(
      (v) => v.panelNo === editor.panelNo && ((device && v.deviceId === device.id) || (group && v.groupNo === group.groupNo)),
    ),
  );
  const ROLES: PanelRole[] = ['input', 'main', 'distribution'];
  const tree = $derived(panelTree(project));
  const parentOptions = $derived(project.panels.filter((p) => p.panelNo !== panel.panelNo && !panelDescendants(project, panel.panelNo).includes(p.panelNo)));
  const feeder = $derived(panel.feederCableId ? project.cables.find((c) => c.id === panel.feederCableId) : undefined);

  const PURPOSES: GroupPurpose[] = ['lighting', 'sockets', 'kitchen', 'stove', 'washer', 'bathroom', 'boiler', 'wet', 'outdoor', 'other'];
  const PHASES: GroupPhase[] = ['L1', 'L2', 'L3', '3ph'];
  const ALL_POLES: Poles[] = ['1P', '1P+N', '2P', '3P', '3P+N', '4P'];
  const POLES = $derived(ALL_POLES.filter((p) => fitsPhases(p, project.phases) || p === effective.poles));
  const parents = $derived(device ? possibleParents(project, device.id) : []);
  const feedValue = $derived(device ? (device.parentId ?? (device.detached ? 'none' : 'input')) : 'input');
  const groupOfDevice = $derived(device ? project.groups.find((g) => g.protectionIds.includes(device.id)) : undefined);
  // Double click / F2 on the diagram focuses the label (device) or the name (group).
  $effect(() => {
    const f = editor.focus;
    if (!f.tick) return;
    queueMicrotask(() => {
      const el = document.getElementById(f.field === 'label' ? 'insp-label' : 'insp-group-name') as HTMLInputElement | null;
      el?.focus();
      el?.select();
    });
  });
  function feed(v: string) {
    if (!device) return;
    setParent(project, device.id, v as 'input' | 'none');
    editor.changed();
  }

  /** Which parameters make sense for a function class. */
  function fields(fc: string): (keyof DeviceParams)[] {
    switch (fc) {
      case 'mcb': return ['poles', 'curve', 'inA', 'icnKA', 'modules'];
      case 'rcbo': return ['poles', 'curve', 'inA', 'icnKA', 'idnMA', 'rcdType', 'modules'];
      case 'rcd': return ['poles', 'inA', 'idnMA', 'rcdType', 'rcdSelective', 'modules'];
      case 'switchDisconnector': case 'loadSwitch': case 'contactor': case 'impulseRelay': return ['poles', 'inA', 'modules'];
      case 'spd': return ['poles', 'spdType', 'modules'];
      default: return ['poles', 'modules'];
    }
  }

  function setParam<K extends keyof DeviceParams>(key: K, value: DeviceParams[K] | undefined) {
    if (!device) return;
    const o = { ...(device.overrides ?? {}) };
    const base = item?.params[key];
    if (value === undefined || value === base) delete o[key];
    else o[key] = value;
    device.overrides = o;
    editor.changed();
  }

  function setCatalog(id: string) {
    if (!device) return;
    if (id) device.catalogRef = id;
    else delete device.catalogRef;
    device.overrides = {};
    editor.changed();
  }

  function ensureFeeder() {
    if (feeder) return feeder;
    const c = { id: crypto.randomUUID(), panelNo: panel.panelNo, type: 'NYM-J', cores: project.phases === 3 ? 5 : 3, sectionMm2: 10, from: '', to: panel.name };
    project.cables.push(c);
    panel.feederCableId = c.id;
    return project.cables.find((x) => x.id === c.id)!;
  }

  const nextKinds = $derived(sel?.kind === 'start' ? allowedNext(undefined) : device ? allowedNextIn(project, device) : []);
  const addLabel = (k: string) => (k === 'group' || k === 'groupRcbo' || k === 'rcdInput' || k === 'rcd' ? tk(`add.${k}`) : tk(`fc.${k}`));
</script>

<aside class="inspector card">
  {#if !sel}
    <p class="muted small">{t('diagram.select')}</p>
  {:else if sel.kind === 'start'}
    <h3>{t('panel.settings')}</h3>
    <div class="form">
      <label>{t('panel.name')}<input value={panel.name} oninput={(e) => { panel.name = e.currentTarget.value; const fg = project.groups.find((g) => g.feedsPanelNo === panel.panelNo); if (fg) fg.name = panel.name; editor.changed(); }} /></label>
      <div class="grid2">
        <label>{t('panel.role')}
          <select value={panel.role} onchange={(e) => { panel.role = e.currentTarget.value as PanelRole; editor.changed(); }}>
            {#each ROLES as r (r)}<option value={r}>{t(`panel.role.${r}`)}</option>{/each}
          </select>
        </label>
        <label>{t('panel.room')}<input value={panel.room ?? ''} oninput={(e) => { const v = e.currentTarget.value; if (v) panel.room = v; else delete panel.room; editor.changed(); }} /></label>
      </div>
      <label>{t('panel.parent')}
        <select value={panel.parentPanelNo ?? ''} onchange={(e) => { const v = e.currentTarget.value; editor.setPanelParent(panel.panelNo, v === '' ? undefined : Number(v)); }}>
          <option value="">{t('panel.parentNone')}</option>
          {#each parentOptions as p (p.panelNo)}<option value={p.panelNo}>{p.panelNo}. {p.name}</option>{/each}
        </select>
      </label>
      <label>{t('panel.enclosure')}
        <select value={panel.enclosureRef ?? ''} onchange={(e) => { const v = e.currentTarget.value; if (v) panel.enclosureRef = v; else delete panel.enclosureRef; editor.changed(); }}>
          <option value="">{t('panel.noEnclosure')}</option>
          {#each enclosures as e (e.id)}<option value={e.id}>{e.names[i18n.lang]}</option>{/each}
        </select>
      </label>
      <label>{t('panel.allowedPower')}<input inputmode="decimal" value={panel.allowedPowerKW ?? ''} oninput={(e) => { const v = num(e.currentTarget.value); if (v === undefined) delete panel.allowedPowerKW; else panel.allowedPowerKW = v; editor.changed(); }} /></label>
      <label>{t('panel.demand')}<input inputmode="decimal" value={panel.demandFactor ?? ''} placeholder={String(DEFAULT_DEMAND_FACTOR)} oninput={(e) => { const v = num(e.currentTarget.value); if (v === undefined || v <= 0 || v > 1) delete panel.demandFactor; else panel.demandFactor = v; editor.changed(); }} />
        <span class="small muted">{t('panel.demandHint', { k: DEFAULT_DEMAND_FACTOR })}</span></label>
      <label>{t('panel.isc')}<input inputmode="decimal" value={panel.iscKA ?? ''} placeholder="6" oninput={(e) => { const v = num(e.currentTarget.value); if (v === undefined) delete panel.iscKA; else panel.iscKA = v; editor.changed(); }} /></label>
      {#if project.earthingSystem !== 'TN-S'}
        <label>{t('panel.earthR')}<input inputmode="decimal" value={project.earthResistanceOhm ?? ''} oninput={(e) => { const v = num(e.currentTarget.value); if (v === undefined) delete project.earthResistanceOhm; else project.earthResistanceOhm = v; editor.changed(); }} /></label>
      {/if}
      <fieldset>
        <legend>{t('panel.feeder')}{feeder ? ` ${editor.designations.get(feeder.id) ?? ''}` : ''}</legend>
        {#if panel.parentPanelNo !== undefined}<p class="small muted">{t('panel.feederNote')}</p>{/if}
        <div class="grid2">
          <label>{t('group.cableType')}<input value={feeder?.type ?? ''} oninput={(e) => { ensureFeeder().type = e.currentTarget.value; editor.changed(); }} /></label>
          <label>{t('group.cores')}<input inputmode="numeric" value={feeder?.cores ?? ''} oninput={(e) => { ensureFeeder().cores = num(e.currentTarget.value) ?? 3; editor.changed(); }} /></label>
          <label>{t('group.section')}<input inputmode="decimal" value={feeder?.sectionMm2 ?? ''} oninput={(e) => { ensureFeeder().sectionMm2 = num(e.currentTarget.value) ?? 0; editor.changed(); }} /></label>
          <label>{t('group.length')}<input inputmode="decimal" value={feeder?.lengthM ?? ''} oninput={(e) => { const c = ensureFeeder(); const v = num(e.currentTarget.value); if (v === undefined) delete c.lengthM; else c.lengthM = v; editor.changed(); }} /></label>
        </div>
      </fieldset>
    </div>
    <div class="tree">
      <p class="small"><b>{t('panel.tree')}</b></p>
      <ul>
        {#each tree as n (n.panel.panelNo)}
          {@const fc = n.panel.feederCableId ? editor.designations.get(n.panel.feederCableId) : undefined}
          <li style:padding-left="{n.depth * 14}px">
            <button class="link" class:cur={n.panel.panelNo === panel.panelNo} onclick={() => { editor.openPanel(n.panel.panelNo); editor.selection = { kind: 'start' }; }}>{n.panel.panelNo}. {n.panel.name}</button>
            {#if n.panel.parentPanelNo !== undefined}<span class="small muted"> — {t('panel.fedBy', { n: n.panel.parentPanelNo, cable: fc ?? '—' })}</span>{/if}
          </li>
        {/each}
      </ul>
    </div>
    {#if project.panels.length > 1}
      <div class="row end"><button class="ghost danger" onclick={() => { if (confirm(t('panel.removeConfirm', { n: panel.panelNo }))) editor.removePanel(panel.panelNo); }}>{t('panel.remove')}</button></div>
    {/if}
  {:else if device}
    <h3>
      <span class="num">{editor.designations.get(device.id) ?? ''}</span>
      {tk(`fc.${device.functionClass}`)}
    </h3>
    <p class="small muted">
      {item ? item.names[i18n.lang] : t('dev.none')} ·
      {item?.article ? `${t('dev.article')} ${item.article}` : t('dev.noArticle')}
      {#if !item?.verified}· <span class="warn-text">{t('dev.unverified')}</span>{/if}
    </p>
    <div class="form">
      <label>{t('dev.label')}<input id="insp-label" value={device.label ?? ''} placeholder={groupOfDevice?.name || t('dev.labelHint')} oninput={(e) => { const v = e.currentTarget.value; if (v) device.label = v; else delete device.label; editor.changed(); }} /></label>
      <label>{t('dev.feed')}
        <select value={feedValue} onchange={(e) => feed(e.currentTarget.value)}>
          <option value="input">{t('dev.feedInput')}</option>
          {#each parents as p (p.id)}<option value={p.id}>{editor.designations.get(p.id) ?? ''} {tk(`fc.${p.functionClass}`)}{p.label ? ` · ${p.label}` : ''}</option>{/each}
          <option value="none">{t('dev.feedNone')}</option>
        </select>
      </label>
      <div class="grid2">
        <label>{t('dev.series')}
          <select bind:value={seriesFilter}>
            <option value="">{t('catalog.all')}</option>
            {#each SERIES as s (s)}<option value={s}>{s}</option>{/each}
          </select>
        </label>
        <label>{t('dev.catalog')}
          <select value={device.catalogRef ?? ''} onchange={(e) => setCatalog(e.currentTarget.value)}>
            <option value="">{t('dev.none')}</option>
            {#each options as o (o.id)}<option value={o.id}>{shortParams(o.functionClass, o.params)} · {o.series}{o.article ? ` · ${o.article}` : ''}</option>{/each}
          </select>
        </label>
      </div>
      <div class="grid2">
        {#each fields(device.functionClass) as f (f)}
          {@const over = device.overrides?.[f] !== undefined}
          <label class:over>
            {tk(`param.${f}`)}
            {#if f === 'poles'}
              <select value={effective.poles ?? ''} onchange={(e) => setParam('poles', (e.currentTarget.value || undefined) as Poles | undefined)}>
                <option value=""></option>{#each POLES as p (p)}<option value={p}>{p}</option>{/each}
              </select>
            {:else if f === 'curve'}
              <select value={effective.curve ?? ''} onchange={(e) => setParam('curve', (e.currentTarget.value || undefined) as Curve | undefined)}>
                <option value=""></option>{#each ['B', 'C', 'D'] as c (c)}<option value={c}>{c}</option>{/each}
              </select>
            {:else if f === 'rcdType'}
              <select value={effective.rcdType ?? ''} onchange={(e) => setParam('rcdType', (e.currentTarget.value || undefined) as RcdType | undefined)}>
                <option value=""></option>{#each ['AC', 'A', 'F', 'B'] as c (c)}<option value={c}>{c}</option>{/each}
              </select>
            {:else if f === 'rcdSelective'}
              <input type="checkbox" checked={!!effective.rcdSelective} onchange={(e) => setParam('rcdSelective', e.currentTarget.checked)} />
            {:else if f === 'spdType'}
              <select value={effective.spdType ?? ''} onchange={(e) => setParam('spdType', (e.currentTarget.value || undefined) as '1' | '2' | '1+2' | undefined)}>
                <option value=""></option>{#each ['1', '2', '1+2'] as c (c)}<option value={c}>{c}</option>{/each}
              </select>
            {:else}
              <input inputmode="decimal" value={effective[f] ?? ''} oninput={(e) => setParam(f, num(e.currentTarget.value) as never)} />
            {/if}
          </label>
        {/each}
      </div>
      {#if device.overrides && Object.keys(device.overrides).length}
        <button class="ghost small-btn" onclick={() => { device.overrides = {}; editor.changed(); }}>{t('dev.resetParams')}</button>
      {/if}
      <label class="inline">
        <input type="checkbox" checked={!!device.designationPinned} onchange={(e) => {
          device.designationPinned = e.currentTarget.checked;
          if (e.currentTarget.checked) device.designation = editor.designations.get(device.id) ?? '';
          editor.changed();
        }} />
        {t('dev.pin')}
      </label>
      {#if device.designationPinned}
        <label>{t('dev.designation')}<input value={device.designation ?? ''} oninput={(e) => { device.designation = e.currentTarget.value; editor.changed(); }} /></label>
        {#if !isLatinDesignation(device.designation ?? '')}<p class="small warn-text">{t('dev.latinOnly')}</p>{/if}
      {/if}
    </div>
  {:else if group}
    {@const gd = groupDevice(project, group)}
    {@const cable = cableOf(project, group)}
    {@const current = groupCurrent(group)}
    <h3>{t('group.no')} {group.groupNo} · {group.name || t('group.unnamed', { n: group.groupNo })}</h3>
    {#if group.feedsPanelNo !== undefined}
      {@const fed = group.feedsPanelNo}
      <p class="small feeds">{t('group.feeds', { n: fed })}
        <button class="link" onclick={() => editor.openPanel(fed)}>{t('group.openPanel', { n: fed })}</button></p>
    {/if}
    <div class="form">
      <label>{t('group.name')}<input id="insp-group-name" value={group.name} oninput={(e) => { group.name = e.currentTarget.value; if (cable) cable.to = group.name; editor.changed(); }} /></label>
      <div class="grid2">
        <label>{t('group.purpose')}
          <select value={group.purpose} onchange={(e) => { group.purpose = e.currentTarget.value as GroupPurpose; editor.changed(); }}>
            {#each PURPOSES as p (p)}<option value={p}>{tk(`purpose.${p}`)}</option>{/each}
          </select>
        </label>
        {#if project.phases === 3}
          <label>{t('group.phase')}
            <select value={group.phase} onchange={(e) => { group.phase = e.currentTarget.value as GroupPhase; editor.changed(); }}>
              {#each PHASES as p (p)}<option value={p}>{p === '3ph' ? '3ф' : p}</option>{/each}
            </select>
          </label>
        {/if}
        <label>{t('group.load')}<input inputmode="decimal" disabled={group.feedsPanelNo !== undefined || loadFromPoints(project, group)} value={group.loadKW ?? ''} placeholder={t('group.loadEmpty')} oninput={(e) => { const v = num(e.currentTarget.value); if (v === undefined) delete group.loadKW; else group.loadKW = v; editor.changed(); }} /></label>
        <label>{t('group.cos')}<input inputmode="decimal" value={group.cosPhi ?? ''} oninput={(e) => { const v = num(e.currentTarget.value); if (v === undefined) delete group.cosPhi; else group.cosPhi = v; editor.changed(); }} /></label>
      </div>
      {#if loadFromPoints(project, group)}<p class="small muted">{t('group.loadFromPoints', { n: groupPoints(project, group).length })}</p>{/if}
      <p class="small">{t('group.current')}: <b>{current !== undefined ? round1(current) : '—'}</b></p>
      <label class="inline"><input type="checkbox" checked={group.rcdWaived ?? false} onchange={(e) => { if (e.currentTarget.checked) group.rcdWaived = true; else delete group.rcdWaived; editor.changed(); }} /> {t('group.rcdWaived')}</label>
      {#if gd}
        <button class="ghost" onclick={() => (editor.selection = { kind: 'device', id: gd.id })}>
          {t('group.protection')}: {editor.designations.get(gd.id)} {shortParams(gd.functionClass, params(gd, catalog.items))} →
        </button>
      {/if}
      {#if cable}
        <fieldset>
          <legend>{t('group.cable')} {editor.designations.get(cable.id) ?? ''}</legend>
          <div class="grid2">
            <label>{t('group.cableType')}<input value={cable.type} oninput={(e) => { cable.type = e.currentTarget.value; editor.changed(); }} /></label>
            <label>{t('group.cores')}<input inputmode="numeric" value={cable.cores} oninput={(e) => { cable.cores = num(e.currentTarget.value) ?? cable.cores; editor.changed(); }} /></label>
            <label>{t('group.section')}
              <select value={String(cable.sectionMm2)} onchange={(e) => { cable.sectionMm2 = Number(e.currentTarget.value); editor.changed(); }}>
                {#each project.settings.cableTable as r (r.sectionMm2)}<option value={String(r.sectionMm2)}>{r.sectionMm2}</option>{/each}
                {#if !project.settings.cableTable.some((r) => r.sectionMm2 === cable.sectionMm2)}<option value={String(cable.sectionMm2)}>{cable.sectionMm2}</option>{/if}
              </select>
            </label>
            <label>{t('group.length')}<input inputmode="decimal" value={cable.lengthM ?? ''} oninput={(e) => { const v = num(e.currentTarget.value); if (v === undefined) delete cable.lengthM; else cable.lengthM = v; editor.changed(); }} /></label>
          </div>
        </fieldset>
      {/if}
      <div class="row end">
        <button class="ghost danger" onclick={() => editor.removeGroup(group.groupNo)}>{t('group.delete')}</button>
      </div>
    </div>
  {/if}

  {#if mine.length}
    <ul class="viol">
      {#each mine as v, i (i)}<li class:error={v.level === 'error'}>{v.ruleId}: {tk(v.messageKey, v.params)}</li>{/each}
    </ul>
  {/if}

  {#if nextKinds.length}
    <div class="next">
      <p class="small muted">{sel?.kind === 'start' ? t('add.start') : t('dev.allowedNext')}</p>
      <div class="row wrap">
        {#each nextKinds as k (k)}
          <button class="ghost small-btn" onclick={() => editor.add(k, sel?.kind === 'device' ? sel.id : undefined)}>+ {addLabel(k)}</button>
        {/each}
      </div>
    </div>
  {/if}

  {#if device && project.devices.some((d) => d.parentId === device.id)}
    <div class="next">
      <p class="small muted">{t('diagram.branch')}</p>
      <div class="row wrap">
        <button class="ghost small-btn" class:on={device.branchDir === 'down'} onclick={() => { arrangeBranch(project, device.id, 'down'); editor.changed(); }}>↓ {t('diagram.branchDown')}</button>
        <button class="ghost small-btn" class:on={device.branchDir !== 'down'} onclick={() => { arrangeBranch(project, device.id, 'right'); editor.changed(); }}>→ {t('diagram.branchRight')}</button>
      </div>
    </div>
  {/if}

  {#if device}
    <div class="row end"><button class="ghost danger" onclick={() => editor.removeDevice(device.id)}>{t('dev.delete')}</button></div>
  {/if}
</aside>

<style>
  .on { border-color: #1f4e79; background: #e7eef6; }
  .inspector { display: grid; gap: 10px; align-content: start; }
  h3 { margin: 0; font-size: 1rem; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .over { color: #9a5b00; }
  .inline { display: flex !important; align-items: center; gap: 8px; }
  .inline input { width: auto; min-height: 0; }
  .viol { margin: 0; padding-left: 18px; font-size: .85rem; color: #9a5b00; }
  .viol .error { color: #b3261e; }
  .warn-text { color: #9a5b00; }
  .small-btn { min-height: 32px; padding: 4px 10px; font-size: .85rem; }
  .feeds { background: #e7eef6; padding: 6px 8px; border-radius: 6px; margin: 0; }
  .tree ul { list-style: none; margin: 0; padding: 0; }
  .tree .cur { font-weight: 700; }
  .next { border-top: 1px solid var(--line); padding-top: 8px; }
</style>
