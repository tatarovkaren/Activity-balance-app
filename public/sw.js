// Офлайн-оболочка: приложение открывается без интернета, данные и так лежат локально.
const CACHE = 'balans-v2';
self.addEventListener('install', (e) => { self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname === '/fatsecret/callback') return;
  // сеть первой, кэш — запасной вариант (чтобы обновления приходили сразу)
  e.respondWith(
    fetch(req)
      .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; })
      .catch(() => caches.match(req).then((r) => r || caches.match('./')))
  );
});

// ---- Уведомления (функция notify на сервере) ----
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch (_) { m = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(m.title || 'Activity Balance', {
    body: m.body || '',
    icon: 'icon-192.png',
    badge: 'icon-192.png',
    tag: m.tag || 'ab',
    data: { url: m.url || self.registration.scope, noticeId: validCoachNotice(m.noticeId) ? m.noticeId : undefined },
  }));
});
const validCoachNotice = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const { url, noticeId } = e.notification.data || {};
  const scope = new URL(self.registration.scope);
  let route = new URL(scope);
  if (validCoachNotice(noticeId)) route.searchParams.set('ab_notice', noticeId);
  else {
    try {
      const candidate = new URL(url, scope);
      if (candidate.origin === scope.origin && candidate.pathname.startsWith(scope.pathname)) route = candidate;
    } catch { /* Fall back to this app. */ }
  }
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) {
      if (!c.url.startsWith(self.registration.scope) || !('focus' in c)) continue;
      if (validCoachNotice(noticeId)) {
        // A live app can open the target without refreshing and discarding drafts.
        const received = await new Promise(resolve => {
          const channel = new MessageChannel();
          const done = ok => { clearTimeout(timer); channel.port1.close(); resolve(ok); };
          const timer = setTimeout(() => done(false), 400);
          channel.port1.onmessage = ({ data }) => done(data === true);
          try { c.postMessage({ type: 'ab-coach-notice', id: noticeId }, [channel.port2]); } catch { done(false); }
        });
        if (!received) {
          const navigated = await c.navigate(route.href).catch(() => null);
          return navigated ? navigated.focus() : self.clients.openWindow(route.href);
        }
      }
      return c.focus();
    }
    return self.clients.openWindow(route.href);
  })());
});
