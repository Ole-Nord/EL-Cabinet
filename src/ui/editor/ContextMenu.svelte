<script lang="ts" module>
  export interface MenuItem {
    label: string;
    action?: () => void;
    /** Keyboard shortcut shown on the right. */
    key?: string;
    header?: boolean;
    danger?: boolean;
    checked?: boolean;
  }
</script>

<script lang="ts">
  // Context menu of the diagram (right click on PC, long press on the phone).
  let { x, y, items, onclose }: { x: number; y: number; items: MenuItem[]; onclose: () => void } = $props();
  let el: HTMLDivElement | undefined = $state();
  // Keep the menu inside the window.
  const pos = $derived.by(() => {
    const w = el?.offsetWidth ?? 240;
    const h = el?.offsetHeight ?? 300;
    return { left: Math.max(4, Math.min(x, window.innerWidth - w - 4)), top: Math.max(4, Math.min(y, window.innerHeight - h - 4)) };
  });
  function run(i: MenuItem) {
    onclose();
    i.action?.();
  }
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && onclose()} />
<div class="backdrop" role="presentation" onpointerdown={onclose} oncontextmenu={(e) => { e.preventDefault(); onclose(); }}></div>
<div class="menu" bind:this={el} style="left: {pos.left}px; top: {pos.top}px" role="menu">
  {#each items as i, n (n)}
    {#if i.header}
      <div class="hdr">{i.label}</div>
    {:else}
      <button role="menuitem" class:danger={i.danger} onclick={() => run(i)}>
        <span>{i.checked !== undefined ? (i.checked ? '☑ ' : '☐ ') : ''}{i.label}</span>
        {#if i.key}<kbd>{i.key}</kbd>{/if}
      </button>
    {/if}
  {/each}
</div>

<style>
  .backdrop { position: fixed; inset: 0; z-index: 40; }
  .menu { position: fixed; z-index: 41; min-width: 220px; max-width: 320px; max-height: 80vh; overflow: auto; background: #fff; border: 1px solid #c9d0d8; border-radius: 8px; box-shadow: 0 6px 24px rgba(0, 0, 0, 0.15); padding: 4px 0; font-size: 14px; }
  .hdr { padding: 6px 12px 2px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.03em; color: #5a6470; }
  button { display: flex; justify-content: space-between; gap: 16px; width: 100%; text-align: left; background: none; border: 0; border-radius: 0; padding: 7px 12px; cursor: pointer; color: inherit; }
  button:hover, button:focus { background: #e7eef6; outline: none; }
  .danger { color: #b3261e; }
  kbd { font: 11px ui-monospace, monospace; color: #5a6470; }
</style>
