<script lang="ts">
  import { onMount } from 'svelte';

  import { onLinkClick } from '../lib/router.svelte.ts';

  interface Props {
    /** Gradient classes for the 404 heading. Defaults to the brand palette. */
    gradient?: string;
  }

  let { gradient = 'bg-gradient-to-br from-brand-500 to-brand-700' }: Props = $props();

  onMount(() => {
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex';
    document.head.append(robots);
    return () => robots.remove();
  });
</script>

<section class="card flex flex-col items-center gap-6 px-6 py-16 text-center sm:py-24">
  <p class="{gradient} bg-clip-text text-8xl font-extrabold tracking-tight text-transparent sm:text-9xl">
    404
  </p>
  <h2 class="text-2xl font-semibold sm:text-3xl">Page not found</h2>
  <a class="btn btn-primary px-8 py-3 text-lg" href="/" onclick={onLinkClick}>Back to setup</a>
</section>
