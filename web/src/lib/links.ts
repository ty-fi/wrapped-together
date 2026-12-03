// Optional profile links. We store handles and build the URLs ourselves, so a
// pasted profile URL, an @handle and a bare handle all end up the same.
// Patterns match public.set_profile_links in SQL.

export type LinkKey = 'instagram' | 'bluesky' | 'lastfm' | 'rym' | 'bandcamp' | 'website';

export type LinkField = {
  key: LinkKey;
  label: string;
  placeholder: string;
  pattern: RegExp;
  /** URL prefixes people paste, stripped to leave the handle. */
  prefixes: RegExp[];
  url: (h: string) => string;
};

export const LINK_FIELDS: LinkField[] = [
  {
    key: 'instagram', label: 'Instagram', placeholder: 'yourhandle',
    pattern: /^[A-Za-z0-9._]{1,30}$/,
    prefixes: [/^(https?:\/\/)?(www\.)?instagram\.com\//i],
    url: (h) => `https://instagram.com/${h}`,
  },
  {
    key: 'bluesky', label: 'Bluesky', placeholder: 'you.bsky.social',
    pattern: /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/,
    prefixes: [/^(https?:\/\/)?(www\.)?bsky\.app\/profile\//i],
    url: (h) => `https://bsky.app/profile/${h}`,
  },
  {
    key: 'lastfm', label: 'Last.fm', placeholder: 'username',
    pattern: /^[A-Za-z][A-Za-z0-9_-]{1,14}$/,
    prefixes: [/^(https?:\/\/)?(www\.)?last\.fm\/user\//i],
    url: (h) => `https://www.last.fm/user/${h}`,
  },
  {
    key: 'rym', label: 'Rate Your Music', placeholder: 'username',
    pattern: /^[A-Za-z0-9_]{1,30}$/,
    prefixes: [/^(https?:\/\/)?(www\.)?rateyourmusic\.com\/~/i],
    url: (h) => `https://rateyourmusic.com/~${h}`,
  },
  {
    key: 'bandcamp', label: 'Bandcamp', placeholder: 'username',
    pattern: /^[A-Za-z0-9_-]{1,40}$/,
    prefixes: [/^(https?:\/\/)?(www\.)?bandcamp\.com\//i],
    url: (h) => `https://bandcamp.com/${h}`,
  },
  {
    key: 'website', label: 'Website', placeholder: 'https://example.com',
    pattern: /^https:\/\/[^\s<>"']{4,200}$/,
    prefixes: [],
    url: (h) => h,
  },
];

/** Turns whatever someone typed or pasted into the stored form ('' if empty). */
export function normalizeLink(key: LinkKey, input: string): string {
  let v = input.trim();
  if (!v) return '';
  if (key === 'website') {
    if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
    return v.replace(/^http:\/\//i, 'https://');
  }
  const field = LINK_FIELDS.find((f) => f.key === key)!;
  for (const p of field.prefixes) v = v.replace(p, '');
  v = v.replace(/^@/, '').replace(/[/?#].*$/, '');
  return key === 'bluesky' ? v.toLowerCase() : v;
}

export const isValidLink = (key: LinkKey, value: string) =>
  value === '' || LINK_FIELDS.find((f) => f.key === key)!.pattern.test(value);

/** Display text for a website link: host and path, no scheme. */
export const websiteLabel = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '');
