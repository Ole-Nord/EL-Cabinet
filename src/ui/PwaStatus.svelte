<script lang="ts">
  import { onMount } from 'svelte';
  import { useRegisterSW } from 'virtual:pwa-register/svelte';
  import { t } from '../i18n/i18n.svelte';

  interface BeforeInstallPromptEvent extends Event {
    prompt(): Promise<void>;
  }

  const { needRefresh, offlineReady, updateServiceWorker } = useRegisterSW();

  let online = $state(navigator.onLine);
  let installEvent = $state<BeforeInstallPromptEvent | null>(null);

  onMount(() => {
    const on = () => (online = true);
    const off = () => (online = false);
    const beforeInstall = (e: Event) => {
      e.preventDefault();
      installEvent = e as BeforeInstallPromptEvent;
    };
    const installed = () => (installEvent = null);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    window.addEventListener('beforeinstallprompt', beforeInstall);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      window.removeEventListener('beforeinstallprompt', beforeInstall);
      window.removeEventListener('appinstalled', installed);
    };
  });

  async function install() {
    await installEvent?.prompt();
    installEvent = null;
  }
</script>

{#if !online}<p class="banner warn">{t('app.offline')}</p>{/if}
{#if $needRefresh}
  <p class="banner">
    {t('app.updateReady')}
    <button class="primary" onclick={() => updateServiceWorker(true)}>{t('app.reload')}</button>
  </p>
{:else if $offlineReady}
  <p class="banner ok">
    {t('app.offlineReady')}
    <button class="ghost" onclick={() => offlineReady.set(false)}>{t('app.close')}</button>
  </p>
{/if}
{#if installEvent}
  <p class="banner"><button class="primary" onclick={install}>⤓ {t('app.install')}</button></p>
{/if}
