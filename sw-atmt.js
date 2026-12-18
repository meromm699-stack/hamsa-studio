/* Service worker for the studio.
   قواعد النسخة دي:
   - اسم كاش جديد مع كل بناء، والقديم بيتمسح عند التنشيط.
   - skipWaiting + clients.claim: النسخة الجديدة بتاخد التحكم فورًا.
   - الشبكة أولًا للصفحة نفسها، والكاش بديل بس لو الشبكة فشلت أو خدت وقت طويل.
   - أي رد ناجح جديد بيتحفظ، فالكاش ما يبقاش أقدم من آخر زيارة ناجحة. */
const BUILD = '2026-12-18-b58';
const CACHE = 'atmt-' + BUILD;
const ROOT = '/hamsa-studio/';
const SHELL = ROOT + 'studio-ai.html';
const NET_TIMEOUT = 4000;

function isShell(url) {
  if (url.origin !== self.location.origin) return false;
  const p = url.pathname;
  if (p.indexOf(ROOT + 'wfgen') === 0) return false;
  if (/^studio-v\d+\.html$/.test(p.slice(ROOT.length))) return false;
  return p === ROOT || p === ROOT + 'index.html' || p === ROOT + 'studio-ai.html';
}

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil((async () => {
    try {
      const c = await caches.open(CACHE);
      const r = await fetch(SHELL, { cache: 'no-store' });
      if (r && r.ok) await c.put(SHELL, r.clone());
    } catch (err) {}
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    } catch (err) {}
    try { await self.clients.claim(); } catch (err) {}
  })());
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (req.mode !== 'navigate') return;
  const url = new URL(req.url);
  if (!isShell(url)) return;

  e.respondWith((async () => {
    try {
      const fresh = await Promise.race([
        fetch(req, { cache: 'no-store' }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), NET_TIMEOUT))
      ]);
      if (!fresh || !fresh.ok) throw new Error('bad response');
      try {
        const c = await caches.open(CACHE);
        c.put(SHELL, fresh.clone());
      } catch (err) {}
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
