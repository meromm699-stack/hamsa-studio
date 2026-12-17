// Service worker for «أتمتة» — network-first shell, never caches API calls.
const CACHE = 'atmt-shell-v1';
const SHELL = './studio-ai.html';

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([SHELL])).catch(() => {}));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Never touch API traffic (n8n webhooks, OpenAI, fonts, anything cross-origin).
  if (url.origin !== self.location.origin) return;

  const isShell = req.mode === 'navigate' || url.pathname.endsWith('/studio-ai.html') || url.pathname.endsWith('/hamsa-studio/');
  if (!isShell) return;

  e.respondWith((async () => {
    try {
      const fresh = await fetch(req, { cache: 'no-store' });
      if (fresh && fresh.ok) {
        const c = await caches.open(CACHE);
        c.put(SHELL, fresh.clone());
        return fresh;
      }
      throw new Error('bad response');
    } catch (err) {
      const c = await caches.open(CACHE);
      const hit = await c.match(SHELL);
      return hit || new Response('مفيش اتصال بالإنترنت، والتطبيق مش متسجل على الجهاز.', {
        status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  })());
});
