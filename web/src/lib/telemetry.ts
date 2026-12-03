// Beta error capture: browser errors and failed saves land in public.client_errors
// (owner-readable only) so a tester's "it broke" comes with the actual message.
import { supabase } from './supabase';

const MAX_PER_SESSION = 20;
const seen = new Set<string>();

export function reportError(message: string, stack?: string | null) {
  const key = message.slice(0, 200);
  if (seen.has(key) || seen.size >= MAX_PER_SESSION) return;
  seen.add(key);
  void supabase
    .rpc('log_client_error', {
      p_message: message,
      p_stack: stack ?? null,
      p_url: location.pathname + location.search,
      p_user_agent: navigator.userAgent,
    })
    .then(() => {}, () => {});
}

export function installErrorCapture() {
  window.addEventListener('error', (e) => reportError(e.message || 'error', e.error?.stack));
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason as { message?: string; stack?: string } | undefined;
    reportError(`unhandled rejection: ${r?.message ?? String(e.reason)}`, r?.stack);
  });
}
