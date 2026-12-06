/* BeQuran service worker - offline support + instant repeat visits.
 *  - Page navigations: network-first (content fixes ship immediately), cached copy when offline.
 *  - Same-origin static assets: stale-while-revalidate.
 *  - Cross-origin requests (Google Fonts): untouched - the browser HTTP cache handles them.
 * Bump VERSION whenever the caching strategy changes; asset changes are picked up automatically
 * because pages reference them with ?v= cache-busters.
 */
'use strict';
var VERSION = 'bq-20261205a';
var PAGES = VERSION + '-pages';
var ASSETS = VERSION + '-assets';
var PRECACHE = ['/', '/404.html', '/manifest.json', '/favicon.svg', '/apple-touch-icon.png'];
var MAX_PAGES = 60;
var MAX_ASSETS = 160;

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(PAGES)
      .then(function (c) { return c.addAll(PRECACHE); })
      .catch(function () { /* never block install on a flaky network */ })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k.indexOf(VERSION) !== 0; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function trim(cacheName, max) {
  caches.open(cacheName).then(function (c) {
    c.keys().then(function (keys) {
      if (keys.length > max) c.delete(keys[0]).then(function () { trim(cacheName, max); });
    });
  });
}

function networkFirst(req) {
  return fetch(req).then(function (res) {
    if (res && res.ok && res.type === 'basic') {
      var copy = res.clone();
      caches.open(PAGES).then(function (c) { c.put(req, copy); trim(PAGES, MAX_PAGES); });
    }
    return res;
  }).catch(function () {
    return caches.match(req, { ignoreSearch: true }).then(function (hit) {
      return hit || caches.match('/') || caches.match('/404.html');
    });
  });
}

function staleWhileRevalidate(event, req) {
  return caches.open(ASSETS).then(function (c) {
    return c.match(req).then(function (hit) {
      var refresh = fetch(req).then(function (res) {
        if (res && res.ok && res.type === 'basic') { c.put(req, res.clone()); trim(ASSETS, MAX_ASSETS); }
        return res;
      });
      if (hit) { event.waitUntil(refresh.catch(function () {})); return hit; }
      return refresh;
    });
  });
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') { event.respondWith(networkFirst(req)); return; }
  if (/\.(?:js|css|png|jpe?g|webp|svg|ico|woff2?|json|txt)$/.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(event, req));
  }
});
