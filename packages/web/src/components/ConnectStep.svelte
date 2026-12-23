<script lang="ts">
  import type { Snippet } from 'svelte';

  import { MASK, mcpEndpoint } from '../lib/constants.ts';
  import {
    type ConnectionDetails,
    headerExamples,
    oauthExamples,
    type SnippetConfig,
  } from '../lib/snippets.ts';
  import CopyButton from './CopyButton.svelte';
  import ExampleList from './ExampleList.svelte';

  interface Props {
    config: SnippetConfig;
    /** The credential the user got in step 1; empty until then. */
    credential: string;
    /** The API the user chose; absent when it is the server's default. */
    apiUrl?: string | undefined;
    /** Whether the server offers OAuth sign-in. */
    oauth: boolean;
    /** The placeholder shown when there is no credential yet, e.g. `<your credential>`. */
    placeholder: string;
    /** The section headings, e.g. `Option A: sign in with OAuth`. */
    labels?: {
      intro?: string;
      oauthTitle?: string;
      oauthBody?: string;
      oauthRegistration?: string;
      oauthSignIn?: string;
      apiLabel?: string;
      credentialLabel?: string;
      headerTitle?: string;
      headerIntro?: string;
      credentialHeader?: string;
      apiHeader?: string;
      revoke?: string;
    };
    /** Extra content under the header section, e.g. a note about revoking the credential. */
    note?: Snippet;
  }

  let { config, credential, apiUrl, oauth, placeholder, labels = {}, note }: Props = $props();

  let reveal = $state(false);

  const hasCredential = $derived(credential !== '');
  const details = (value: string): ConnectionDetails => ({ credential: value, apiUrl });
  const realCredential = $derived(credential || placeholder);
  const shownCredential = $derived(hasCredential && !reveal ? MASK : realCredential);
  const apiHeader = $derived(config.apiHeader ?? '');
</script>

<p class="muted mb-4">
  {labels.intro ??
    'Any agent or IDE that supports remote MCP servers (Streamable HTTP) will work. Add a server with the URL below, then authenticate in one of two ways.'}
</p>

<dl class="mb-5">
  <dt class="eyebrow mb-1">Server URL</dt>
  <dd class="flex items-center gap-2">
    <code class="value">{mcpEndpoint()}</code>
    <CopyButton text={mcpEndpoint()} />
  </dd>
</dl>

<div class="space-y-6">
  {#if oauth}
    <section>
      <h3 class="mb-1 font-semibold">{labels.oauthTitle ?? 'Option A: sign in with OAuth'}</h3>
      <p class="muted">
        {labels.oauthBody ??
          'For clients that cannot send custom headers, such as ChatGPT or claude.ai connectors. Add the server URL only, with no header. When the client asks you to sign in, it opens a page on this server where you paste the credential from step 1. Your assistant then receives an encrypted access token, valid for 12 hours and renewed automatically.'}
      </p>
      <p class="muted mt-2">
        {labels.oauthRegistration ??
          'If the client offers a choice, pick automatic (dynamic) client registration, or leave the OAuth client ID and secret empty. Do not enter your credential there: it is only pasted on the sign-in page.'}
      </p>
      <p class="muted mt-2">{labels.oauthSignIn ?? 'On the sign-in page, enter:'}</p>
      <dl class="mt-2 space-y-3">
        {#if apiUrl && config.apiHeader}
          <div>
            <dt class="eyebrow mb-1">{labels.apiLabel ?? config.apiWord}</dt>
            <dd class="flex items-center gap-2">
              <code class="value">{apiUrl}</code>
              <CopyButton text={apiUrl} label="Copy API" />
            </dd>
          </div>
        {/if}
        <div>
          <dt class="eyebrow mb-1">{labels.credentialLabel ?? 'Credential'}</dt>
          <dd class="flex items-center gap-2">
            <code class="value">{shownCredential}</code>
            {#if hasCredential}
              <button type="button" class="btn btn-secondary" onclick={() => (reveal = !reveal)}>
                {reveal ? 'Hide' : 'Show'}
              </button>
            {/if}
            <CopyButton text={realCredential} label="Copy credential" disabled={!hasCredential} />
          </dd>
        </div>
      </dl>
      <details class="mt-3">
        <summary class="link cursor-pointer text-sm">Config examples</summary>
        <div class="mt-3"><ExampleList shown={oauthExamples(config)} /></div>
      </details>
    </section>
  {/if}

  <section>
    <h3 class="mb-2 font-semibold">
      {labels.headerTitle ?? (oauth ? 'Option B: send a header' : 'Send a header')}
    </h3>
    <p class="muted mb-3">
      {labels.headerIntro ??
        `Send the header${apiUrl && config.apiHeader ? 's' : ''} below with every request.`}
    </p>

    <dl class="space-y-3">
      <div>
        <dt class="eyebrow mb-1">{labels.credentialHeader ?? 'Authorization header'}</dt>
        <dd class="flex items-center gap-2">
          <code class="value">{config.authHeader}: Bearer {shownCredential}</code>
          {#if hasCredential}
            <button type="button" class="btn btn-secondary" onclick={() => (reveal = !reveal)}>
              {reveal ? 'Hide' : 'Show'}
            </button>
          {/if}
          <CopyButton text={`Bearer ${realCredential}`} label="Copy value" disabled={!hasCredential} />
        </dd>
      </div>
      {#if apiUrl && config.apiHeader}
        <div>
          <dt class="eyebrow mb-1">{labels.apiHeader ?? config.apiWord}</dt>
          <dd class="flex items-center gap-2">
            <code class="value">{apiHeader}: {apiUrl}</code>
            <CopyButton text={apiUrl} label="Copy value" />
          </dd>
        </div>
      {/if}
    </dl>

    <details class="mt-3">
      <summary class="link cursor-pointer text-sm">Config examples</summary>
      <div class="mt-3">
        <ExampleList
          shown={headerExamples(config, details(shownCredential))}
          copy={headerExamples(config, details(realCredential))}
          copyDisabled={!hasCredential}
        />
      </div>
    </details>

    {#if note}
      {@render note()}
    {:else}
      <p class="alert alert-note mt-5">
        🔒 Treat the credential like a password. To revoke it, remove the device under <em>
          Moje konto → Urządzenia mobilne
        </em> in Moja PG.
      </p>
    {/if}
  </section>
</div>
