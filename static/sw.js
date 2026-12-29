'use strict';

const SCOPE = self.registration.scope;
const PREFIX = 'weight-tracker-pwa:' + SCOPE + ':';
const CACHE = PREFIX + 'v__TRACKER_VERSION__';
const url = path => new URL(path, SCOPE).href;
const PAGE = url('index.html');
const ROOT = url('./');
const ASSETS = [
  PAGE,
  url('i18n.js'),
  url('goals.js'),
  url('insights.js'),
  url('preferences.js'),
  url('tracker-state.js'),
  url('tracker-views.js'),
  url('tracker-chart.js'),
  url('tracker.js'),
  url('indicators.js'),
  url('dashboard.js'),
  url('pwa.js'),
  url('styles.css'),
  url('manifest.webmanifest'),
  url('sync.js'),
  url('passkeys.js'),
  url('diagnostics.js'),
  url('advanced.js'),
  url('advanced-ui.js'),
  url('pdf-chinese.js'),
  url('report-pdf.js'),
  url('icons/icon-192.png'),
  url('icons/icon-512.png'),
  url('icons/maskable-512.png'),
  url('icons/apple-touch-icon.png')
];
const STATIC = new Set(ASSETS.slice(1));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(ASSETS.map(asset => new Request(asset, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(PREFIX) && name !== CACHE).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function networkFirst(request, key) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request, { cache: 'no-store' });
    if (response.status >= 500) throw new Error('Server unavailable');
    if (response.ok && !response.redirected) {
      // Only public application shell assets are cached, never localStorage or backups.
      try { await cache.put(key, response.clone()); } catch (error) { console.warn('Shell cache update failed.', error); }
    }
    return response;
  } catch (error) {
    const cached = await cache.match(key);
    if (cached) return cached;
    return new Response('Application is not cached yet. Open it online first.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const target = new URL(request.url);
  // Ignore query/fragment only for app entry points; do not intercept unrelated URLs.
  const path = target.origin + target.pathname;
  if (path === ROOT || path === PAGE || path === url('nl.html')) {
    event.respondWith(networkFirst(request, PAGE));
  } else if (STATIC.has(target.href)) {
    event.respondWith(networkFirst(request, target.href));
  }
});
