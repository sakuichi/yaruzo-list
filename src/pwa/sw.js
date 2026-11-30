// やるぞリストの Service Worker（手書き。要件 N-4・N-8）。
// ビルド時に scripts/swPlugin.ts が、キャッシュするファイルの一覧と版を書き込んで dist/sw.js にする。
// 範囲は /yaruzo-list/ の中だけ。キャッシュ名には必ず「yaruzo-list-」を付け、消すのも自分の古いものだけにする
// （sakuichi.github.io の全アプリでキャッシュの置き場所が共通のため）。
const PRECACHE = self.__PRECACHE__;
const VERSION = '__VERSION__';
const PREFIX = 'yaruzo-list-';
const CACHE = PREFIX + VERSION;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // ブラウザの一時保存（HTTP キャッシュ）にある古い画面を取り込まないよう、必ずサーバーから取り直す
      .then((cache) => cache.addAll(PRECACHE.map((u) => new Request(new URL(u, self.location.href), { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const scope = self.registration.scope;
  if (!req.url.startsWith(scope)) return; // 自分の範囲の外（ほかのアプリ）は触らない

  // 画面を開くとき（共有の ?title=… 付きも含む）は、キャッシュした画面を返す。なければ通信する
  if (req.mode === 'navigate') {
    event.respondWith(
      caches
        .open(CACHE)
        .then((cache) => cache.match('./', { ignoreSearch: true, ignoreVary: true }))
        .then((hit) => hit || fetch(req)),
    );
    return;
  }
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(req, { ignoreSearch: true, ignoreVary: true }))
      .then((hit) => hit || fetch(req)),
  );
});
