<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    /** The product name shown in the header and used in the page title. */
    title: string;
    /** One-paragraph description under the title. */
    tagline: string;
    /** Where the source lives, linked from the footer. */
    repoUrl: string;
    /** The header gradient, e.g. `bg-gradient-to-br from-sky-800 via-blue-800 to-indigo-950`. */
    gradient?: string;
    /** The logo shown at the right of the header. */
    logo?: Snippet;
    children: Snippet;
  }

  let {
    title,
    tagline,
    repoUrl,
    gradient = 'bg-gradient-to-br from-brand-700 via-brand-800 to-brand-950',
    logo,
    children,
  }: Props = $props();
</script>

<header class="{gradient} text-white">
  <div class="mx-auto flex max-w-7xl items-center justify-between gap-10 px-4 py-14 sm:px-6">
    <div>
      <h1 class="text-4xl font-bold tracking-tight sm:text-5xl">{title}</h1>
      <p class="mt-4 max-w-xl text-lg text-white/90">{tagline}</p>
    </div>
    {@render logo?.()}
  </div>
</header>

<main class="mx-auto -mt-6 max-w-7xl space-y-6 px-4 pb-20 sm:px-6">
  {@render children()}
  <footer class="pt-4 text-center text-xs text-slate-500">
    <a class="link" href={repoUrl} target="_blank" rel="noopener noreferrer">Source on GitHub</a>
  </footer>
</main>
