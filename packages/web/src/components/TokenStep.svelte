<script lang="ts">
  import type { Snippet } from 'svelte';

  import Tabs, { type Tab } from './Tabs.svelte';

  interface Props {
    tabs: Tab[];
    active: string;
    onSelect: (id: string) => void;
    /** A field above the tabs, e.g. the API URL or server. */
    header?: Snippet;
    /** The active tab's content. */
    children: Snippet;
    /** An error to show under the content. */
    error?: string;
    /** Shown when the credential is ready, e.g. `Credential ready, continue with the next step.` */
    done?: string;
  }

  let { tabs, active, onSelect, header, children, error = '', done = '' }: Props = $props();
</script>

<div class="space-y-4">
  {@render header?.()}
  <Tabs {tabs} {active} {onSelect} />
  {@render children()}
  {#if error}<p class="alert alert-error" role="alert">{error}</p>{/if}
  {#if done}<p class="alert alert-success">✓ {done}</p>{/if}
</div>
