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

export async function topThree(env: Env, userId: string): Promise<string[]> {
  const rows = await rest<{ rank: number; albums: { title: string; artist: string } }[]>(
    env,
    `list_items?user_id=eq.${userId}&year=eq.${LIST_YEAR}&select=rank,albums(title,artist)&order=rank&limit=3`,
  );
  return rows.map((r) => `${r.rank}. ${r.albums.title}, ${r.albums.artist}`);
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
