// Invite emails sent on a member's behalf (send-invite). Pure: validation and
// rendering only, shared with the web tests. No Deno or browser APIs here.

export const MAX_RECIPIENTS = 5;
export const MAX_NOTE = 280;

// Deliberately plain: one @, no spaces, a dot in the domain.
const EMAIL = /^[^\s@<>(),;:"\[\]]{1,64}@[^\s@<>(),;:"\[\]]+\.[a-z]{2,}$/i;

export type InviteRequest = { emails: string[]; note: string; replyToMe: boolean };

/** Validate the request body. Returns the cleaned request, or an error a person can act on. */
export function validateInvite(body: unknown, ownEmail?: string | null): InviteRequest | { error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const raw = Array.isArray(b.emails) ? b.emails : [];
  if (!raw.length) return { error: 'Add at least one email address.' };
  const own = ownEmail?.trim().toLowerCase();
  const emails: string[] = [];
  for (const e of raw) {
    const v = typeof e === 'string' ? e.trim().toLowerCase() : '';
    if (!v || v.length > 254 || !EMAIL.test(v)) return { error: `"${String(e).slice(0, 80)}" doesn't look like an email address.` };
    if (v === own) continue; // inviting yourself: quietly skip
    if (!emails.includes(v)) emails.push(v);
  }
  if (!emails.length) return { error: "That's your own address. Add a friend's." };
  if (emails.length > MAX_RECIPIENTS) return { error: `Up to ${MAX_RECIPIENTS} addresses at a time.` };
  const note = typeof b.note === 'string' ? b.note.trim() : '';
  if (note.length > MAX_NOTE) return { error: `Keep the note under ${MAX_NOTE} characters.` };
  return { emails, note, replyToMe: b.replyToMe === true };
}

/** Split a typed list of addresses on commas, semicolons, spaces or new lines. */
export const splitEmails = (s: string) => s.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Subject, HTML and plain-text bodies. `handle` and `note` come from members: always escaped. */
export function renderInviteEmail(o: { handle: string; url: string; note: string; year: number }) {
  const subject = `@${o.handle} invited you to Wrapped Together`;
  const note = o.note
    ? `<tr><td style="font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;font-size:17px;line-height:1.5;color:#dfe2cd;padding:0 0 28px;border-left:3px solid #d9934a;padding-left:16px;">${esc(o.note).replace(/\n/g, '<br>')}</td></tr>`
    : '';
  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background:#2a2f20;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#2a2f20;">
      <tr>
        <td align="center" style="padding:40px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;">
            <tr><td style="font-family:Georgia,'Times New Roman',serif;font-size:30px;line-height:1.15;color:#dfe2cd;padding-bottom:24px;">@${esc(o.handle)} invited you.</td></tr>
            <tr><td style="font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;font-size:17px;line-height:1.5;color:#dfe2cd;padding-bottom:28px;">Wrapped Together is a small, invite-only site where friends name their top albums, songs or artists of ${o.year}. Everyone's lists get wrapped together into one chart.</td></tr>
            ${note}
            <tr><td style="padding-bottom:28px;"><a href="${esc(o.url)}" style="display:inline-block;background:#d9934a;color:#2b2410;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;font-size:16px;font-weight:700;text-decoration:none;padding:14px 28px;border-radius:10px;">Open @${esc(o.handle)}'s invite</a></td></tr>
            <tr><td style="font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;font-size:14px;line-height:1.5;color:#b3b799;">@${esc(o.handle)} typed in your address to send this. We don't keep it, and you won't hear from us again unless you join.</td></tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
  const text = [
    `@${o.handle} invited you to Wrapped Together.`,
    '',
    `It's a small, invite-only site where friends name their top albums, songs or artists of ${o.year}. Everyone's lists get wrapped together into one chart.`,
    ...(o.note ? ['', o.note] : []),
    '',
    `Open the invite: ${o.url}`,
    '',
    `@${o.handle} typed in your address to send this. We don't keep it, and you won't hear from us again unless you join.`,
  ].join('\n');
  return { subject, html, text };
}
