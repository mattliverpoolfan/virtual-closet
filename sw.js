// Service Worker — 提供離線支援
// 策略：
// - App 本體 (HTML/CSS/JS)：network-first（有網一定拿最新版，沒網才用快取），
//   快取名稱帶版本號，每次部署更新。
// - CDN 函式庫與去背模型：cache-first，放在獨立、不帶 App 版本號的快取裡。
//   這些網址都已鎖定版本或以內容雜湊命名，內容不會變，所以部署新版 App 時
//   不需要、也不應該清掉（去背模型約 55MB）。

const SHELL_CACHE = 'vc-shell-v7';
const CDN_CACHE = 'vc-cdn-v1';
const KEEP = new Set([SHELL_CACHE, CDN_CACHE]);

const APP_SHELL = [
  './',
  './index.html',
  './app.js',
  './style.css',
  './manifest.json',
  './icon.jpg',
];

// jsdelivr: JSZip 與去背函式庫；staticimgly.com: 去背模型與 ONNX runtime
const CDN_HOSTS = /(^|\.)(cdn\.jsdelivr\.net|esm\.sh|unpkg\.com|staticimgly\.com)$/;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => !KEEP.has(k)).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req).then((res) => {
        if (res.ok) {
          const clone = res.clone();
          caches.open(SHELL_CACHE).then((c) => c.put(req, clone));
        }
        return res;
      }).catch(() => caches.match(req))
    );
  } else if (CDN_HOSTS.test(url.hostname)) {
    event.respondWith(
      caches.open(CDN_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((res) => {
            if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
            return res;
          });
        })
      )
    );
  }
});
