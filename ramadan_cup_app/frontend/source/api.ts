import { siteUrl } from './urls';

type ApiPath = '/api/admin' | '/api/admin/upload' | '/api/cup' | '/api/contact';

export function apiFetch(path: ApiPath, options: RequestInit = {}): Promise<Response> {
  const url = new URL(siteUrl(path), window.location.origin);
  if (url.origin !== window.location.origin) throw Error('ORIGIN_REJECTED');
  const headers = new Headers(options.headers);
  if ((path === '/api/admin' || path === '/api/admin/upload') && (options.method ?? 'GET').toUpperCase() === 'POST') {
    const token = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content;
    if (!token) throw Error('UNAUTHORIZED');
    headers.set('X-CSRF-Token', token);
  }
  return fetch(url, { ...options, headers, credentials: 'same-origin', redirect: 'error' });
}
