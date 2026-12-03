<script lang="ts">
  import { LINK_FIELDS, isValidLink, normalizeLink, type LinkKey } from './links';
  import { session, type Profile } from './session.svelte';
  import { supabase } from './supabase';
  import { refreshWorld } from './world';

  const saved = () => (session.profile?.links ?? {}) as Partial<Record<LinkKey, string>>;
  let values = $state<Record<LinkKey, string>>(
    Object.fromEntries(LINK_FIELDS.map((f) => [f.key, saved()[f.key] ?? ''])) as Record<LinkKey, string>,
  );
  let status = $state<'idle' | 'saving' | 'saved' | 'error'>('idle');
  let message = $state('');

  const normalized = $derived(
    Object.fromEntries(LINK_FIELDS.map((f) => [f.key, normalizeLink(f.key, values[f.key])])) as Record<LinkKey, string>,
  );
  const invalid = $derived(LINK_FIELDS.filter((f) => !isValidLink(f.key, normalized[f.key])));
  const dirty = $derived(LINK_FIELDS.some((f) => normalized[f.key] !== (saved()[f.key] ?? '')));

  async function save(e: SubmitEvent) {
    e.preventDefault();
    if (invalid.length || status === 'saving') return;
    status = 'saving';
    const { data, error } = await supabase.rpc('set_profile_links', { p_links: normalized });
    if (error) {
      status = 'error';
      message = error.message.replace(/^.*?: /, '');
      return;
    }
    session.profile = data as Profile;
    values = { ...normalized };
    refreshWorld();
    status = 'saved';
  }
</script>

<form class="links" onsubmit={save}>
  <p class="field-label">Your links <span class="opt">(optional, shown on your page)</span></p>
  {#each LINK_FIELDS as f (f.key)}
    {@const bad = !isValidLink(f.key, normalized[f.key])}
    <label class="row">
      <span class="name">{f.label}</span>
      <input
        class="input"
        autocomplete="off"
        autocapitalize="none"
        spellcheck="false"
        placeholder={f.placeholder}
        bind:value={values[f.key]}
        aria-invalid={bad}
        oninput={() => (status = 'idle')}
      />
    </label>
    {#if bad}<p class="error-text">That doesn't look like a {f.label} {f.key === 'website' ? 'address' : 'handle'}.</p>{/if}
  {/each}
  <div class="actions">
    <button class="btn btn-quiet" type="submit" disabled={!dirty || invalid.length > 0 || status === 'saving'}>
      {status === 'saving' ? 'Saving…' : 'Save links'}
    </button>
    {#if status === 'saved' && !dirty}<span class="help-text" role="status">Saved.</span>{/if}
    {#if status === 'error'}<span class="error-text" role="alert">{message}</span>{/if}
  </div>
  <p class="help-text">Paste a profile link or type a handle; either works.</p>
</form>

<style>
  .links { display: grid; gap: var(--s-2); }
  .opt { color: var(--sage-400); font-weight: 400; }
  .row { display: grid; grid-template-columns: 8.5rem minmax(0, 1fr); align-items: center; gap: var(--s-3); }
  .name { font-size: var(--step-14); color: var(--sage-400); }
  .row .input { min-height: 40px; }
  .actions { display: flex; align-items: center; gap: var(--s-3); flex-wrap: wrap; margin-top: var(--s-2); }
  @media (max-width: 420px) { .row { grid-template-columns: minmax(0, 1fr); gap: var(--s-1); } }
</style>
