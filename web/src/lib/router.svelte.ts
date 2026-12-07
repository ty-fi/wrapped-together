// Minimal history-API router. Cloudflare Pages serves index.html for unknown
// paths (no top-level 404.html), so every route below works as a deep link.

export type Route =
  | { name: 'home' }
  | { name: 'invite'; code: string }
  | { name: 'callback'; invite: string | null }
  | { name: 'me' }
  | { name: 'person'; handle: string }
  | { name: 'graph'; params: URLSearchParams }
  | { name: 'beta' }
  | { name: 'about' }
  | { name: 'admin' }
  | { name: 'not-found' };

export function parse(url: URL): Route {
  const parts = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const [head, arg, ...rest] = parts;
  // /auth/callback/<invite code>: sign-in links carry the invite code, so joining
  // works even when the email opens in a different browser from the invite.
  if (head === 'auth' && arg === 'callback' && rest.length <= 1) return { name: 'callback', invite: rest[0] ?? null };
  if (rest.length) return { name: 'not-found' };
  if (!head) return { name: 'home' };
  if (head === 'i' && arg) return { name: 'invite', code: arg };
  if (head === 'u' && arg) return { name: 'person', handle: arg.toLowerCase() };
  if (arg) return { name: 'not-found' };
  if (head === 'me') return { name: 'me' };
  if (head === 'chart') return { name: 'home' }; // the chart lives on the home page now (#charts)
  if (head === 'beta') return { name: 'beta' };
  if (head === 'about') return { name: 'about' };
  if (head === 'admin') return { name: 'admin' };
  if (head === 'graph') return { name: 'graph', params: url.searchParams };
  return { name: 'not-found' };
}

function parseLocation(): Route {
  if (typeof window === 'undefined') return { name: 'home' };
  // Old /chart links: rewrite to the home page's charts, keeping ?kind=.
  if (/^\/chart\/?$/.test(location.pathname)) history.replaceState(null, '', `/${location.search}#charts`);
  return parse(new URL(window.location.href));
}

/** Scroll to the element named by the URL's #hash, waiting up to ~3s for it to render. */
export function scrollToHash(tries = 30) {
  const id = decodeURIComponent(location.hash.slice(1));
  if (!id) return;
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ block: 'start' });
  else if (tries > 0) setTimeout(() => scrollToHash(tries - 1), 100);
}

export const router = $state({ route: parseLocation() });

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  if (opts.replace) history.replaceState(null, '', to);
  else history.pushState(null, '', to);
  router.route = parseLocation();
  if (location.hash) scrollToHash();
  else if (!opts.replace) window.scrollTo(0, 0);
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
