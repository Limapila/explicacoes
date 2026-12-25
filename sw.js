// Permite abrir a aplicação sem internet: tenta a rede e, se falhar ou demorar, usa a cópia guardada.
const CACHE = 'explicacoes-v8';
const FICHEIROS = ['./', 'index.html', 'estilo.css', 'app.js', 'dados.js', 'google.js', 'programa.js',
  'manifest.webmanifest', 'icones/icone-180.png', 'icones/icone-192.png', 'icones/icone-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FICHEIROS.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('explicacoes-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function responder(pedido) {
  const cache = await caches.open(CACHE);
  const rede = fetch(pedido, { cache: 'no-cache' }).then(r => {
    if (r.ok) cache.put(pedido, r.clone());
    return r;
  });
  const limite = new Promise((_, falha) => setTimeout(() => falha(new Error('rede lenta')), 3000));
  try {
    return await Promise.race([rede, limite]);
  } catch {
    rede.catch(() => {});
    return (await cache.match(pedido, { ignoreSearch: true })) || rede;
  }
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(responder(e.request));
});
