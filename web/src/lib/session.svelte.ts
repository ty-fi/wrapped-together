// Auth session, the member's profile, and their invite code.
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { reportError } from './telemetry';

export type Profile = {
  id: string;
  handle: string;
  referred_by: string | null;
  is_admin: boolean;
  created_at: string;
  links?: Record<string, string>;
};

export const session = $state({
  ready: false,
  auth: null as Session | null,
  profile: null as Profile | null,
  inviteCode: null as string | null,
  /** Set when the profile lookup itself failed; never treat that as "no profile". */
  profileError: null as string | null,
  /** A sign-in link that failed to verify (expired, already used). */
  linkError: null as string | null,
});

const INVITE_KEY = 'ott.invite';

export function rememberInvite(code: string) {
  try {
    localStorage.setItem(INVITE_KEY, code.toUpperCase());
  } catch {
    /* private mode: the callback page asks for the code instead */
  }
}

export function storedInvite(): string | null {
  try {
    return localStorage.getItem(INVITE_KEY);
  } catch {
    return null;
  }
}

export function forgetInvite() {
  try {
    localStorage.removeItem(INVITE_KEY);
  } catch {
    /* ignore */
  }
}

export async function loadProfile() {
  const uid = session.auth?.user.id;
  if (!uid) {
    session.profile = null;
    session.inviteCode = null;
    return;
  }
  const [{ data: profile, error }, { data: invite }] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', uid).maybeSingle(),
    supabase.from('invites').select('code').eq('owner_id', uid).maybeSingle(),
  ]);
  session.profileError = error ? error.message : null;
  if (error) reportError(`profile load: ${error.message}`);
  session.profile = (profile as Profile | null) ?? null;
  session.inviteCode = invite?.code ?? null;
}

let started: Promise<void> | null = null;

/** Resolves once the initial session (including a magic-link code in the URL) is known. */
export function startSession(): Promise<void> {
  started ??= (async () => {
    // Email links from our own templates carry a one-time token_hash (no supabase.co
    // hop, and they work in any browser, not only the one that asked for the link).
    const params = new URLSearchParams(location.search);
    const tokenHash = params.get('token_hash');
    if (tokenHash) {
      const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: (params.get('type') as 'email') ?? 'email' });
      session.linkError = error ? error.message : null;
      history.replaceState(null, '', location.pathname);
    }
    const { data } = await supabase.auth.getSession();
    session.auth = data.session;
    await loadProfile();
    session.ready = true;
    supabase.auth.onAuthStateChange((_event, next) => {
      const changed = next?.user.id !== session.auth?.user.id;
      session.auth = next;
      if (changed) void loadProfile();
    });
    // Another tab may have finished joining (the magic link opens a new tab).
    // Re-check when this tab comes back into view.
    const recheck = () => {
      if (document.visibilityState === 'visible' && session.auth && !session.profile) void loadProfile();
    };
    document.addEventListener('visibilitychange', recheck);
    window.addEventListener('focus', recheck);
  })();
  return started;
}

/** Where the sign-in email sends people. Carries the invite code (if this browser
 *  opened one) because the email often opens in another browser, without localStorage. */
export function callbackUrl(invite = storedInvite()) {
  return `${location.origin}/auth/callback${invite ? `/${encodeURIComponent(invite)}` : ''}`;
}

export async function sendMagicLink(email: string) {
  return supabase.auth.signInWithOtp({
    email: email.trim(),
    options: { emailRedirectTo: callbackUrl(), shouldCreateUser: true },
  });
}

export async function signOut() {
  await supabase.auth.signOut();
  session.profile = null;
  session.inviteCode = null;
}

export const HANDLE_RE = /^[a-z0-9_]{2,20}$/;

export function inviteUrl(code: string) {
  return `${location.origin}/i/${code}`;
}
