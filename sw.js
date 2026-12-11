/* Plantão e Sobreaviso — service worker (escopo /CO_PLANTAO/).
 * Outros apps moram no mesmo endereço (wro1984.github.io): este só mexe nos caches que começam com "co-plantao-v".
 * O dados.json NÃO passa por aqui: vem do Worker da Cloudflare (outro endereço) e o app guarda a cópia cifrada sozinho (cache "co-plantao-dados"). */
const VERSION = '0.1.0';
const CACHE = 'co-plantao-v' + VERSION;
const CORE = ['./', 'index.html', 'app.js?v=' + VERSION, 'plantao.js?v=' + VERSION, 'cripto.js?v=' + VERSION, 'config.js?v=' + VERSION, 'protecao.js?v=' + VERSION,
  'manifest.webmanifest', 'icons/icon-192.png?v=1', 'icons/icon-512.png?v=1', 'icons/icon-maskable-512.png?v=1'];

// instala mesmo se algum arquivo faltar (um arquivo ausente não pode travar a atualização do app)
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(CORE.map(u =>
    fetch(u, { cache: 'reload' }).then(r => r.ok ? c.put(u, r) : null).catch(() => null)
  ))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('co-plantao-v') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// rede primeiro (o app sempre atualizado); sem rede, a última cópia
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  const escopo = new URL(self.registration.scope).pathname;
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(escopo)) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(res => {
    if (res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); }
    return res;
  }).catch(() => caches.match(e.request, { cacheName: CACHE }).then(r => r || caches.match(e.request, { ignoreSearch: true, cacheName: CACHE }))
    .then(r => r || (e.request.mode === 'navigate' ? caches.match('index.html', { cacheName: CACHE }) : Response.error()))));
});
