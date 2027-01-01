// Deixa o app abrir rápido (e mesmo com internet ruim). As posições dos ônibus nunca são guardadas.
const CACHE = "riobus-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((nomes) => Promise.all(nomes.filter((n) => n.startsWith("riobus-") && n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const { request } = e;
  const url = new URL(request.url);
  // Só arquivos do próprio site. A função do Supabase e os mapas vão direto para a rede.
  if (request.method !== "GET" || url.origin !== location.origin || !url.href.startsWith(self.registration.scope)) return;
  const guardar = async (r) => {
    if (r.ok) await (await caches.open(CACHE)).put(request, r.clone());
    return r;
  };
  // Arquivos de assets/ têm o conteúdo no nome: uma vez baixados, não mudam.
  if (url.pathname.includes("/assets/"))
    e.respondWith(caches.match(request).then((c) => c || fetch(request).then(guardar)));
  // O resto vem da rede (para atualizações aparecerem) e cai para a cópia se estiver sem internet.
  else e.respondWith(fetch(request).then(guardar).catch(async () => (await caches.match(request)) || Response.error()));
});
