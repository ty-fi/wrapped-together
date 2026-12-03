// Shared by the Pages Functions that give shared links per-person previews
// (ARCHITECTURE §8). Any failure falls back to the plain index.html.

export interface Env {
  ASSETS: Fetcher;
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
}

export type Meta = { title: string; description: string; image: string | null };

export const LIST_YEAR = 2026;
const TIMEOUT_MS = 1500;

export async function rest<T>(env: Env, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`supabase ${res.status}`);
  return res.json() as Promise<T>;
}

/** The poster card if the member has made one, else null (the site-wide og.png stays). */
export async function cardUrl(env: Env, userId: string): Promise<string | null> {
  const url = `${env.SUPABASE_URL}/storage/v1/object/public/posters/${userId}/${LIST_YEAR}-card.png`;
  try {
    const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(TIMEOUT_MS) });
    return res.ok ? url : null;
  } catch {
    return null;
  }
}

/** Top three of the member's first posted list (albums, then songs, then artists). */
export async function topThree(env: Env, userId: string): Promise<string[]> {
  type Row = { kind: string; rank: number; albums: { title: string; artist: string } | null; tracks: { title: string; artist: string } | null; artists: { name: string } | null };
  const rows = await rest<Row[]>(
    env,
    `list_items?user_id=eq.${userId}&year=eq.${LIST_YEAR}&rank=lte.3&select=kind,rank,albums(title,artist),tracks(title,artist),artists(name)&order=rank`,
  );
  for (const kind of ['artists', 'songs', 'albums']) { // display order: artists first
    const mine = rows.filter((r) => r.kind === kind);
    if (!mine.length) continue;
    return mine.map((r) =>
      r.artists ? `${r.rank}. ${r.artists.name}` : `${r.rank}. ${(r.albums ?? r.tracks)!.title}, ${(r.albums ?? r.tracks)!.artist}`,
    );
  }
  return [];
}

function setContent(value: string): HTMLRewriterElementContentHandlers {
  return { element: (el) => void el.setAttribute('content', value) };
}

export async function page(request: Request, env: Env, load: () => Promise<Meta | null>): Promise<Response> {
  const index = await env.ASSETS.fetch(new URL('/', request.url));
  let meta: Meta | null = null;
  try {
    meta = await load();
  } catch {
    meta = null;
  }
  if (!meta) return index;
  const pageUrl = new URL(request.url).toString();
  let rewriter = new HTMLRewriter()
    .on('title', { element: (el) => void el.setInnerContent(meta!.title) })
    .on('meta[name="description"]', setContent(meta.description))
    .on('meta[property="og:title"]', setContent(meta.title))
    .on('meta[property="og:description"]', setContent(meta.description))
    .on('head', { element: (el) => void el.append(`<meta property="og:url" content="${escapeAttr(pageUrl)}">`, { html: true }) });
  if (meta.image) rewriter = rewriter.on('meta[property="og:image"]', setContent(meta.image));
  const out = rewriter.transform(index);
  const headers = new Headers(out.headers);
  headers.set('Cache-Control', 'public, max-age=300');
  return new Response(out.body, { status: 200, headers });
}

function escapeAttr(s: string) {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}
