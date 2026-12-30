/* Service worker for the studio.
   القاعدة الأساسية: **الصفحة نفسها ما تتخزّنش في الكاش أبدًا**.
   - مفيش precache للـHTML، ومفيش رد من الكاش لأي تنقّل.
   - كل تنقّل بيجيب المستند من الشبكة بـcache:'no-store'، فآخر نشر بيظهر
     على طول من غير ما يتغيّر اللينك ومن غير ما تحتاج تمسح كاش.
   - لو الشبكة وقعت خالص، بنقولها مفيش اتصال بدل ما نعرض نسخة قديمة.
   - أي كاش قديم بيتمسح عند التنشيط. */
const BUILD = '2026-12-30-b167';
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
      await Promise.all(keys.filter(k => k.indexOf('atmt-') === 0).map(k => caches.delete(k)));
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
      /* b167: مهلة للشبكة البطيئة عشان الصفحة ما تعلّقش على بياض */
      const ctl = new AbortController();
      const timer = setTimeout(() => { try { ctl.abort(); } catch (e) {} }, 15000);
      let fresh;
      try { fresh = await fetch(req, { cache: 'no-store', signal: ctl.signal }); }
      finally { clearTimeout(timer); }
      if (!fresh || !fresh.ok) throw new Error('bad response');
      return fresh;
    } catch (err) {
      return new Response('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:sans-serif;text-align:center;padding:48px 20px;color:#204557;background:#FFFDF7"><h2>الشبكة بطيئة شوية</h2><p>استوديو همسة ما علّقش، بس التحميل أخد وقت طويل.</p><p><a href="./" style="display:inline-block;padding:12px 28px;border-radius:99px;background:#204557;color:#FFFDF7;text-decoration:none;font-weight:700">افتحي الاستوديو تاني</a></p></body></html>', {
        status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' }
      });
    }
  })());
});
