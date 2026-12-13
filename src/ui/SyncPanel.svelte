<script lang="ts">
  import { i18n, t } from '../i18n/i18n.svelte';
  import { resolveConflict, signIn, signOut, sync, syncNow } from '../sync/syncController.svelte';
  import { displayNumber, formatTime } from './format';
</script>

<section class="sync" aria-live="polite">
  {#if sync.auth === 'unconfigured'}
    <p class="muted small">{t('sync.unconfigured')}</p>
  {:else if sync.auth === 'signedOut' || sync.auth === 'signingIn'}
    <div class="row">
      <span class="muted small">{t('sync.signedOutHint')}</span>
      <button class="primary" disabled={sync.auth === 'signingIn' || !sync.online} onclick={signIn}>
        {sync.auth === 'signingIn' ? t('sync.signingIn') : t('sync.signIn')}
      </button>
    </div>
  {:else if sync.auth === 'expired'}
    <div class="banner warn">
      <span>{t('sync.expired')}</span>
      <button class="primary" disabled={!sync.online} onclick={signIn}>{t('sync.signInAgain')}</button>
    </div>
  {:else}
    <div class="row">
      <span class="small">
        {#if sync.running}{t('sync.syncing')}
        {:else if sync.lastSyncAt}{t('sync.syncedAt', { time: formatTime(sync.lastSyncAt, i18n.lang) })}
        {:else}{t('sync.never')}{/if}
      </span>
      <span class="row">
        <button class="ghost" disabled={sync.running || !sync.online} onclick={() => syncNow()}>⟳ {t('sync.now')}</button>
        <button class="ghost" onclick={signOut}>{t('sync.signOut')}</button>
      </span>
    </div>
  {/if}

  {#if sync.signInError}<p class="error small">{sync.signInError}</p>{/if}
  {#if sync.error}<p class="error small">{t('sync.error', { message: sync.error })}</p>{/if}

  {#each sync.renumbered as r (r.id + r.to)}
    <p class="banner">
      {t('sync.renumbered', { name: r.name, from: r.from, to: r.to })}
      <button class="ghost" onclick={() => (sync.renumbered = sync.renumbered.filter((x) => x !== r))}>{t('app.close')}</button>
    </p>
  {/each}

  {#each sync.conflicts as c (c.id)}
    <div class="banner warn conflict">
      <p>{t('sync.conflictTitle', { number: displayNumber(c.local.number) })}</p>
      <div class="row wrap">
        <button class="primary" onclick={() => resolveConflict(c, 'local')}>
          {t('sync.keepLocal', { time: formatTime(c.local.updatedAt, i18n.lang, true) })}
        </button>
        <button class="ghost" onclick={() => resolveConflict(c, 'remote')}>
          {t('sync.keepRemote', { time: formatTime(c.remote.updatedAt, i18n.lang, true) })}
        </button>
      </div>
    </div>
  {/each}
</section>
