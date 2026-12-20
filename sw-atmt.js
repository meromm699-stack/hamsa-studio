/* Service worker for the studio.
   القاعدة الأساسية: **الصفحة نفسها ما تتخزّنش في الكاش أبدًا**.
   - مفيش precache للـHTML، ومفيش رد من الكاش لأي تنقّل.
   - كل تنقّل بيجيب المستند من الشبكة بـcache:'no-store'، فآخر نشر بيظهر
     على طول من غير ما يتغيّر اللينك ومن غير ما تحتاج تمسح كاش.
   - لو الشبكة وقعت خالص، بنقولها مفيش اتصال بدل ما نعرض نسخة قديمة.
   - أي كاش قديم بيتمسح عند التنشيط. */
const BUILD = '2026-12-20-b100';
const CACHE = 'atmt-' + BUILD;
const ROOT = '/hamsa-studio/';

function isShell(url) {
  if (url.origin !== self.location.origin) return false;
  const p = url.pathname;
  if (p.indexOf(ROOT + 'wfgen') === 0) return false;
  return p === ROOT || p === ROOT + 'index.html' || p === ROOT + 'studio-ai.html';
}

self.addEventListener('install', (e) => {
  self.skipWaiting();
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
      const fresh = await fetch(req, { cache: 'no-store' });
      if (!fresh || !fresh.ok) throw new Error('bad response');
      return fresh;
    } catch (err) {
      return new Response('مفيش اتصال بالإنترنت. جرّبي تاني لما الشبكة ترجع.', {
        status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  })());
});
