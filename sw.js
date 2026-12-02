'use strict';

const prefix = 'dartverein-nbv2-';
const cacheName = prefix + '1.3.6';
const assets = [
  './', './index.html', './fine.html', './style.css', './app.js', './report.js', './model.js',
  './lizenz.html', './ledger.js', './pwa.js', './manifest.webmanifest', './logo.png', './icon-192.png', './icon-512.png',
  './lib/tailwind.js', './lib/lucide.min.js', './lib/jspdf.umd.min.js', './lib/jspdf.plugin.autotable.min.js'
];
const urls = new Set(assets.map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets.map(
    path => new Request(new URL(path, self.registration.scope), { cache: 'reload' })
  ))));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(prefix) && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('message', event => {
  if (event.data === 'ACTIVATE_UPDATE') event.waitUntil(self.skipWaiting());
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  url.search = '';
  if (event.request.method !== 'GET' || !urls.has(url.href)) return;
  event.respondWith(caches.open(cacheName).then(async cache =>
    await cache.match(url.href) || fetch(event.request)));
});
