const trim = (path: string) => path.replace(/\/+$/, '') || '/';

/** Identifies a storefront page. A single collection is its own page even though it shares the /collections/ path. */
export function pageKey(pathname: string, search: string | URLSearchParams) {
  const path = trim(pathname);
  if (path !== '/collections') return path;
  const slug = new URLSearchParams(search).get('slug')?.trim();
  return slug ? path + '?slug=' + slug : path;
}

/** The in-app address to move to when a link leads to a different storefront page, otherwise null. */
export function transitionTarget(href: string, current: string): string | null {
  let to: URL;
  let from: URL;
  try {
    from = new URL(current);
    to = new URL(href, from);
  } catch {
    return null;
  }
  if (to.origin !== from.origin || !/^https?:$/.test(to.protocol)) return null;
  const path = trim(to.pathname);
  if (pageKey(to.pathname, to.searchParams) === pageKey(from.pathname, from.searchParams)) return null;
  if (/^\/(admin|api)(\/|$)/.test(path)) return null;
  if (/\.[a-z0-9]+$/i.test(path)) return null;
  return to.pathname + to.search + to.hash;
}

type Navigator = (href: string) => boolean;
let navigator: Navigator | null = null;

export function registerPageTransition(fn: Navigator) {
  navigator = fn;
  return () => {
    if (navigator === fn) navigator = null;
  };
}

/** Navigate with the storefront page transition, falling back to a plain push. */
export function transitionTo(href: string, push: (href: string) => void) {
  if (!navigator?.(href)) push(href);
}

/** Whether hovering a link should warm the jerseys listing catalog cache. */
export function jerseysListingWarmPath(pathname: string): boolean {
  return trim(pathname) === '/jerseys';
}
