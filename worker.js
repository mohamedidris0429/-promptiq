const API_NOT_AVAILABLE = JSON.stringify({
  error: {
    code: 'NO_BACKEND',
    message:
      'This is the static PROMPTIQ frontend preview. The backend server is not running on this URL, so AI features and saved data are not available here.',
  },
});

// HTML must revalidate on every load, so a new deploy never leaves a stale bundle hash.
function revalidate(response) {
  const headers = new Headers(response.headers);
  headers.set('cache-control', 'no-cache');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // This static site has no backend. Return JSON (not index.html) for API calls.
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return new Response(API_NOT_AVAILABLE, {
        status: 404,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
        },
      });
    }

    const response = await env.ASSETS.fetch(request);
    const hasExtension = /\.[^/]+$/.test(url.pathname);

    // SPA fallback: extensionless GET/HEAD routes (for example /settings) serve index.html.
    const isGet = request.method === 'GET' || request.method === 'HEAD';
    if (isGet && response.status === 404 && !hasExtension) {
      const index = await env.ASSETS.fetch(new Request(new URL('/index.html', url), { method: request.method }));
      return revalidate(index);
    }

    const isHtml = (response.headers.get('content-type') || '').includes('text/html');

    // Keep missing files (paths with an extension) as real 404s.
    if (hasExtension && isHtml && url.pathname !== '/index.html') {
      return new Response('Not found', {
        status: 404,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      });
    }

    return isHtml ? revalidate(response) : response;
  },
};
