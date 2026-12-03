// POST { emails: string[1..5], note?: string, replyToMe?: boolean } with the
// member's access token. Emails each friend the member's invite link, through
// Resend's API, from the same sender as the sign-in email.
//
// Friends' addresses are never stored: claim_invite_sends records an HMAC of each,
// which enforces the limits (10 a day per member, 60 a day site-wide, the same
// address once a week per member). See docs/ARCHITECTURE.md §4.
//
// Secrets: RESEND_API_KEY (the same key as the SMTP password in Supabase Auth).

import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { renderInviteEmail, validateInvite } from '../_shared/invite-email.ts';

const SITE = Deno.env.get('SITE_URL') ?? 'https://wrapped-together.pages.dev';
// Resend only sends from verified domains; wrapped.tyfi.computer is the verified one
// (pages.dev can't be verified: its DNS belongs to Cloudflare). Matches the sign-in email.
const FROM = Deno.env.get('INVITE_FROM') ?? 'Wrapped Together <noreply@wrapped.tyfi.computer>';
const YEAR = 2026;
// Overridable so local tests can point at a stand-in instead of emailing anyone.
const RESEND_URL = Deno.env.get('RESEND_API_URL') ?? 'https://api.resend.com/emails/batch';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

/** HMAC-SHA256 of an address, hex. Keyed so the stored values can't be reversed by guessing. */
async function fingerprint(email: string): Promise<string> {
  const keyText = Deno.env.get('INVITE_HASH_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(keyText), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(email));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);

  const resendKey = Deno.env.get('RESEND_API_KEY');
  if (!resendKey) return json({ error: "Invite emails aren't set up yet. Copy your link instead." }, 503);

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth?.user) return json({ error: 'Sign in first.' }, 401);
  const user = auth.user;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: "That request wasn't readable." }, 400);
  }
  const v = validateInvite(body, user.email);
  if ('error' in v) return json({ error: v.error }, 400);

  const [{ data: profile, error: pErr }, { data: invite, error: iErr }] = await Promise.all([
    admin.from('profiles').select('handle').eq('id', user.id).maybeSingle(),
    admin.from('invites').select('code').eq('owner_id', user.id).maybeSingle(),
  ]);
  // A failed lookup is our problem, not theirs: don't report it as "no handle".
  if (pErr || iErr) {
    console.error('profile/invite lookup failed', pErr ?? iErr);
    return json({ error: "Couldn't look up your invite link. Try again in a moment, or copy your link." }, 500);
  }
  if (!profile || !invite) return json({ error: 'Pick a handle first; then you get an invite link to send.' }, 403);

  // Claim sends (limits and once-a-week per address) before emailing anyone.
  const hashes = await Promise.all(v.emails.map(fingerprint));
  const { data: accepted, error: claimError } = await admin.rpc('claim_invite_sends', { p_sender: user.id, p_hashes: hashes });
  if (claimError) {
    if (/invite limit reached/.test(claimError.message)) {
      return json({ error: "You've sent as many invite emails as we can manage today. Try again tomorrow, or copy your link." }, 429);
    }
    console.error('claim_invite_sends failed', claimError);
    return json({ error: "Couldn't send right now. Try again in a moment." }, 500);
  }
  const ok = new Set(accepted as string[]);
  const toSend = v.emails.filter((_, i) => ok.has(hashes[i]!));
  const skipped = v.emails.length - toSend.length;
  if (!toSend.length) return json({ sent: 0, skipped });

  const msg = renderInviteEmail({ handle: profile.handle, url: `${SITE}/i/${invite.code}`, note: v.note, year: YEAR });
  // One email per friend, so nobody sees anyone else's address.
  const batch = toSend.map((to) => ({
    from: FROM,
    to: [to],
    subject: msg.subject,
    html: msg.html,
    text: msg.text,
    ...(v.replyToMe && user.email ? { reply_to: user.email } : {}),
  }));
  const res = await fetch(RESEND_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(batch),
  });
  if (!res.ok) {
    console.error('resend failed', res.status, await res.text().catch(() => ''));
    // Give the claims back so a failed send doesn't use up the member's limit.
    await admin.from('invite_emails').delete().eq('sender', user.id).in('recipient_hash', toSend.map((e) => hashes[v.emails.indexOf(e)]!));
    return json({ error: "Couldn't send right now. Try again in a moment, or copy your link." }, 502);
  }
  return json({ sent: toSend.length, skipped });
});
