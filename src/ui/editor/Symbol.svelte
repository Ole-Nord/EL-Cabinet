<script lang="ts">
  import type { FunctionClass } from '../../model/types';

  // Simplified single-line symbols after GOST 2.755 (user decision 13.12: always GOST,
  // no IEC/GOST toggle). Drawn from memory; for these devices the shapes are believed
  // to match IEC 60617.
  // UNVERIFIED: shapes not checked against GOST 2.755.
  interface Props {
    fc: FunctionClass;
    x: number;
    y: number;
  }
  let { fc, x, y }: Props = $props();
</script>

<g transform="translate({x} {y})" class="sym">
  {#if fc === 'mcb' || fc === 'rcbo' || fc === 'rcd' || fc === 'switchDisconnector' || fc === 'loadSwitch' || fc === 'contactor'}
    <!-- lead in / out -->
    <line x1="0" y1="-26" x2="0" y2="-10" />
    <line x1="0" y1="14" x2="0" y2="26" />
    <!-- blade -->
    <line x1="0" y1="14" x2="-10" y2="-8" />
    {#if fc === 'mcb' || fc === 'rcbo'}
      <line x1="-4" y1="-14" x2="4" y2="-6" /><line x1="4" y1="-14" x2="-4" y2="-6" />
    {:else if fc === 'switchDisconnector'}
      <line x1="-5" y1="-10" x2="5" y2="-10" /><circle cx="0" cy="-10" r="2.2" class="hollow" />
    {:else if fc === 'loadSwitch'}
      <circle cx="0" cy="-10" r="2.2" class="hollow" />
    {:else if fc === 'contactor'}
      <path d="M -5 -10 A 5 5 0 0 0 5 -10" class="hollow" />
    {/if}
    {#if fc === 'rcd' || fc === 'rcbo'}
      <ellipse cx="0" cy="19" rx="8" ry="3.5" class="hollow" />
      <line x1="8" y1="19" x2="14" y2="19" class="dash" /><line x1="14" y1="19" x2="14" y2="0" class="dash" /><line x1="14" y1="0" x2="-5" y2="0" class="dash" />
    {/if}
  {:else if fc === 'spd'}
    <line x1="0" y1="-26" x2="0" y2="-12" />
    <rect x="-7" y="-12" width="14" height="22" class="hollow" />
    <line x1="-7" y1="10" x2="7" y2="-12" />
    <line x1="0" y1="10" x2="0" y2="18" />
    <line x1="-8" y1="18" x2="8" y2="18" /><line x1="-5" y1="21" x2="5" y2="21" /><line x1="-2" y1="24" x2="2" y2="24" />
  {:else}
    <line x1="0" y1="-26" x2="0" y2="-12" />
    <line x1="0" y1="12" x2="0" y2="26" />
    <rect x="-14" y="-12" width="28" height="24" class="hollow" />
    <text x="0" y="4" text-anchor="middle" class="in">
      {fc === 'meter' ? 'kWh' : fc === 'voltageRelay' ? 'U' : fc === 'timer' ? 't' : fc === 'impulseRelay' ? 'K' : fc === 'fuse' ? '' : '?'}
    </text>
    {#if fc === 'fuse'}<line x1="0" y1="-12" x2="0" y2="12" />{/if}
  {/if}
</g>

<style>
  .sym line, .sym path, .sym ellipse, .sym rect, .sym circle { stroke: currentColor; stroke-width: 1.6; fill: none; }
  .sym .dash { stroke-dasharray: 2 2; stroke-width: 1; }
  .in { font-size: 10px; fill: currentColor; font-family: system-ui, sans-serif; }
</style>
