import { describe, expect, it } from 'vitest';
import { LINK_FIELDS, isValidLink, normalizeLink } from './links';

describe('profile links', () => {
  it('turns pasted URLs and @handles into handles', () => {
    expect(normalizeLink('instagram', 'https://www.instagram.com/tyfi.jpg/?hl=en')).toBe('tyfi.jpg');
    expect(normalizeLink('instagram', '@tyfi')).toBe('tyfi');
    expect(normalizeLink('bluesky', 'https://bsky.app/profile/TyFi.bsky.social')).toBe('tyfi.bsky.social');
    expect(normalizeLink('lastfm', 'last.fm/user/tyfi')).toBe('tyfi');
    expect(normalizeLink('rym', 'https://rateyourmusic.com/~tyfi')).toBe('tyfi');
    expect(normalizeLink('bandcamp', 'bandcamp.com/tyfi')).toBe('tyfi');
    expect(normalizeLink('website', 'example.com/me')).toBe('https://example.com/me');
    expect(normalizeLink('website', 'http://example.com')).toBe('https://example.com');
    expect(normalizeLink('instagram', '   ')).toBe('');
  });
  it('validates handles and rejects anything that could become a bad URL', () => {
    expect(isValidLink('instagram', 'tyfi.jpg')).toBe(true);
    expect(isValidLink('instagram', 'ty fi')).toBe(false);
    expect(isValidLink('bluesky', 'tyfi.bsky.social')).toBe(true);
    expect(isValidLink('bluesky', 'tyfi')).toBe(false);
    expect(isValidLink('website', 'javascript:alert(1)')).toBe(false);
    expect(isValidLink('website', 'https://x.com/"onmouseover')).toBe(false);
    expect(isValidLink('lastfm', '')).toBe(true); // empty = not set
  });
  it('builds each platform URL', () => {
    const url = Object.fromEntries(LINK_FIELDS.map((f) => [f.key, f.url('h')]));
    expect(url.instagram).toBe('https://instagram.com/h');
    expect(url.rym).toBe('https://rateyourmusic.com/~h');
  });
});
