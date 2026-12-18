// Service worker for «استوديو همسة» — network-first shell, never caches API calls.
const CACHE = 'atmt-shell-20261218-0510';
const BUILD = '20261218-0510';
const SHELL = './studio-ai.html';
const ROOT = new URL('./', self.location.href).pathname;

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([SHELL])).catch(() => {}));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE && k.indexOf('atmt-shell-') === 0).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

function isShell(url) {
  if (url.origin !== self.location.origin) return false;
  const p = url.pathname;
  if (p.indexOf(ROOT + 'wfgen') === 0) return false;
  return p === ROOT || p === ROOT + 'index.html' || p === ROOT + 'studio-ai.html';
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (req.mode !== 'navigate') return;
  const url = new URL(req.url);
  if (!isShell(url)) return;

  e.respondWith((async () => {
    try {
      const fresh = await fetch(req, { cache: 'no-store' });
      if (!fresh || !fresh.ok) throw new Error('bad response');
      const landed = new URL(fresh.url || req.url).pathname;
      if (landed.endsWith('/studio-ai.html')) {
        const c = await caches.open(CACHE);
        c.put(SHELL, fresh.clone());
      }
      return fresh;
    } catch (err) {
      const c = await caches.open(CACHE);
      const hit = await c.match(SHELL);
      return hit || new Response('مفيش اتصال بالإنترنت، والتطبيق مش متسجل على الجهاز.', {
        status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  })());
});
