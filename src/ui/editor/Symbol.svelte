<script lang="ts">
  import { symbolSvg } from '../../docs/symbols';
  import type { FunctionClass } from '../../model/types';

  // Single-line symbol (GOST 2.755, see docs/symbols.ts — one source with the documents).
  interface Props {
    fc: FunctionClass;
    x: number;
    y: number;
  }
  let { fc, x, y }: Props = $props();
</script>

<g transform="translate({x} {y})" class="sym">{@html symbolSvg(fc)}</g>
