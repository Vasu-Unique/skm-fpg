import { useSyncExternalStore } from 'react';

const sub = (f) => { window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); };
export function useRoute() {
  const hash = useSyncExternalStore(sub, () => location.hash);
  const [path, qs] = hash.replace(/^#\/?/, '').split('?');
  return { page: path || 'overview', q: Object.fromEntries(new URLSearchParams(qs)) };
}
export const href = (page, q) => `#/${page}${q ? `?${new URLSearchParams(q)}` : ''}`;
export const go = (page, q) => { location.hash = href(page, q); };
