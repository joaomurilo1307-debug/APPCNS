const CACHE_NAME = "consominas-gestao-v1";
// Diário de Obra (22/12/2026): a tela inteira guardada para abrir sem sinal. Quem preenche é a própria tela, com HTML e arquivos da
// MESMA versão (src/lib/diarioObra/aparelho.ts, guardarTela); aqui só se lê.
const CACHE_DIARIO = "diario-obra-tela-v1";
const TELA_DIARIO = "/diario-obra-svpm";
const ESPERA_DIARIO_MS = 5000;

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== CACHE_DIARIO).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const doDiario = (chave) => caches.open(CACHE_DIARIO).then((c) => c.match(chave));

// Abrir o Diário: a rede tem 5 segundos (sinal fraco "pendura" em vez de falhar); sem resposta, ou com o servidor
// fora do ar, abre a cópia guardada no aparelho. Sem cópia, segue esperando a rede.
async function abrirDiario(request) {
  const rede = fetch(request);
  const copia = await doDiario(TELA_DIARIO);
  if (!copia) return rede;
  const demora = new Promise((resolve) => setTimeout(() => resolve(null), ESPERA_DIARIO_MS));
  const resposta = await Promise.race([rede.catch(() => null), demora]);
  return resposta && ![502, 503, 504].includes(resposta.status) ? resposta : copia;
}

// Network-first pra tudo, sem NUNCA cachear /api/* — o app é autenticado e tem dados que
// mudam o tempo todo (chat, presença, tarefas); cache aqui só existiria pra sobreviver a uma
// queda breve de rede, nunca pra servir dado desatualizado no lugar do real.
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.pathname.startsWith("/api/")) return;

  if (url.origin === self.location.origin && url.pathname === TELA_DIARIO) {
    // fora da abertura da página (a tela se atualizando, o roteador do Next) vai direto na rede: uma cópia velha
    // devolvida aqui passaria por resposta nova do servidor
    if (request.mode === "navigate") event.respondWith(abrirDiario(request));
    return;
  }

  const daRede = () =>
    fetch(request)
      .then((response) => {
        const clone = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        return response;
      })
      .catch(() => caches.match(request));

  // arquivos do Next têm o conteúdo no nome (nunca mudam): se o Diário já guardou, não precisa da rede
  if (url.origin === self.location.origin && url.pathname.startsWith("/_next/static/")) {
    event.respondWith(doDiario(url.origin + encodeURI(decodeURIComponent(url.pathname))).then((guardado) => guardado || daRede()));
    return;
  }

  event.respondWith(daRede());
});
