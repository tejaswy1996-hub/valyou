// Valyou service worker: offline app shell + Android share target.
const V = 'valyou-v4';
const SHELL = ['./', './index.html', './app.js', './data.js', './ve.js', './catalogue.json', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V && k !== 'valyou-share').map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Share sheet: stash what was shared, then open the app on it.
  if (e.request.method === 'POST' && url.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      const form = await e.request.formData();
      const c = await caches.open('valyou-share');
      await c.delete('shared-image');
      const meta = { title: form.get('title') || '', text: form.get('text') || '', url: form.get('url') || '', at: Date.now() };
      const file = form.get('image');
      if (file && file.size) {
        await c.put('shared-image', new Response(file, { headers: { 'content-type': file.type || 'image/png' } }));
        meta.image = true;
      }
      await c.put('shared-meta', new Response(JSON.stringify(meta), { headers: { 'content-type': 'application/json' } }));
      return Response.redirect(new URL('./?shared=1', self.registration.scope).href, 303);
    })());
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Network first, so a new version shows on the next open; the cache keeps it working offline.
  e.respondWith((async () => {
    const c = await caches.open(V);
    const key = url.pathname.endsWith('/') ? './' : e.request;
    try {
      const r = await fetch(e.request, { cache: 'no-cache' });
      if (r.ok) c.put(key, r.clone());
      return r;
    } catch (err) {
      return (await c.match(key, { ignoreSearch: true })) || Response.error();
    }
  })());
});
