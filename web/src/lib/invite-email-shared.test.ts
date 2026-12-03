import { describe, expect, it } from 'vitest';
import { renderInviteEmail, splitEmails, validateInvite } from '../../../supabase/functions/_shared/invite-email';

describe('validateInvite', () => {
  it('cleans, lowercases and de-duplicates addresses', () => {
    expect(validateInvite({ emails: [' Sam@Example.com', 'sam@example.com', 'jo@example.org'], note: ' hi ' })).toEqual({
      emails: ['sam@example.com', 'jo@example.org'],
      note: 'hi',
      replyToMe: false,
    });
  });
  it('rejects addresses that are not emails', () => {
    expect(validateInvite({ emails: ['not an email'] })).toHaveProperty('error');
    expect(validateInvite({ emails: ['a@b'] })).toHaveProperty('error');
    expect(validateInvite({ emails: ['x@y.com>, <z@w.com'] })).toHaveProperty('error');
  });
  it('skips your own address, and says so if that was the only one', () => {
    expect(validateInvite({ emails: ['me@x.com', 'you@x.com'] }, 'Me@x.com')).toMatchObject({ emails: ['you@x.com'] });
    expect(validateInvite({ emails: ['me@x.com'] }, 'me@x.com')).toHaveProperty('error');
  });
  it('limits recipients and note length', () => {
    expect(validateInvite({ emails: ['a@x.com', 'b@x.com', 'c@x.com', 'd@x.com', 'e@x.com', 'f@x.com'] })).toHaveProperty('error');
    expect(validateInvite({ emails: ['a@x.com'], note: 'x'.repeat(281) })).toHaveProperty('error');
    expect(validateInvite({})).toHaveProperty('error');
  });
});

describe('splitEmails', () => {
  it('splits on commas, semicolons, spaces and new lines', () => {
    expect(splitEmails('a@x.com, b@x.com;c@x.com\nd@x.com  ')).toEqual(['a@x.com', 'b@x.com', 'c@x.com', 'd@x.com']);
  });
});

describe('renderInviteEmail', () => {
  it('escapes the note and handle in HTML, and keeps them readable in text', () => {
    const m = renderInviteEmail({ handle: 'sam', url: 'https://wrapped-together.pages.dev/i/ABCDEFGH', note: '<b>come</b> & "join"', year: 2026 });
    expect(m.subject).toBe('@sam invited you to Wrapped Together');
    expect(m.html).toContain('&lt;b&gt;come&lt;/b&gt; &amp; &quot;join&quot;');
    expect(m.html).not.toContain('<b>come</b>');
    expect(m.html).toContain('href="https://wrapped-together.pages.dev/i/ABCDEFGH"');
    expect(m.text).toContain('<b>come</b> & "join"');
    expect(m.text).toContain('https://wrapped-together.pages.dev/i/ABCDEFGH');
  });
  it('leaves the note block out when there is no note', () => {
    expect(renderInviteEmail({ handle: 'sam', url: 'https://x.dev/i/A', note: '', year: 2026 }).html).not.toContain('border-left');
  });
});
