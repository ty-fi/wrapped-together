// Minimal history-API router. Cloudflare Pages serves index.html for unknown
// paths (no top-level 404.html), so every route below works as a deep link.

export type Route =
  | { name: 'home' }
  | { name: 'invite'; code: string }
  | { name: 'callback' }
  | { name: 'me' }
  | { name: 'person'; handle: string }
  | { name: 'chart' }
  | { name: 'graph'; params: URLSearchParams }
  | { name: 'beta' }
  | { name: 'about' }
  | { name: 'not-found' };

export function parse(url: URL): Route {
  const parts = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const [head, arg, ...rest] = parts;
  if (head === 'auth' && arg === 'callback' && !rest.length) return { name: 'callback' };
  if (rest.length) return { name: 'not-found' };
  if (!head) return { name: 'home' };
  if (head === 'i' && arg) return { name: 'invite', code: arg };
  if (head === 'u' && arg) return { name: 'person', handle: arg.toLowerCase() };
  if (arg) return { name: 'not-found' };
  if (head === 'me') return { name: 'me' };
  if (head === 'chart') return { name: 'chart' };
  if (head === 'beta') return { name: 'beta' };
  if (head === 'about') return { name: 'about' };
  if (head === 'graph') return { name: 'graph', params: url.searchParams };
  return { name: 'not-found' };
}

function parseLocation(): Route {
  if (typeof window === 'undefined') return { name: 'home' };
  return parse(new URL(window.location.href));
}

export const router = $state({ route: parseLocation() });

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  if (opts.replace) history.replaceState(null, '', to);
  else history.pushState(null, '', to);
  router.route = parseLocation();
  if (!opts.replace) window.scrollTo(0, 0);
}

/** Intercept same-origin <a> clicks so links don't reload the page. */
export function installLinkInterception() {
  window.addEventListener('popstate', () => (router.route = parseLocation()));
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element | null)?.closest('a');
    if (!a || a.target || a.hasAttribute('download')) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin) return;
    e.preventDefault();
    navigate(url.pathname + url.search + url.hash);
  });
}
