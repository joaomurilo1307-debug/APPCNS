// Diario de Obra SVPM sem internet: a parte que depende do navegador (IndexedDB, chamadas ao servidor, reducao das fotos e a copia da tela
// para abrir sem sinal). As regras da fila ficam em ./filaOffline.ts.

import type { Rdo } from "./rdo";
import { LOJAS, armazemNaMemoria, chaveDe, lerFila, type Armazem, type CadastroPendente, type Dia, type FotoPendente, type Loja, type Resposta, type Servidor } from "./filaOffline";

// ---------------------------------------------------------------- armazem (IndexedDB)

const BANCO = "diario-obra-svpm";

const pedido = <T,>(r: IDBRequest<T>) =>
  new Promise<T>((ok, erro) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error);
  });

function abrirBanco(): Promise<IDBDatabase> {
  return new Promise((ok, erro) => {
    const r = indexedDB.open(BANCO, 1);
    r.onupgradeneeded = () => LOJAS.forEach((l) => r.result.objectStoreNames.contains(l) || r.result.createObjectStore(l, { keyPath: "chave" }));
    r.onsuccess = () => {
      // versao futura aberta em outra aba: solta esta para nao travar a atualizacao
      r.result.onversionchange = () => r.result.close();
      ok(r.result);
    };
    r.onerror = () => erro(r.error);
    r.onblocked = () => erro(new Error("Banco do aparelho em uso por outra aba."));
  });
}

function armazemNoAparelho(db: IDBDatabase): Armazem {
  // so' da por gravado quando a transacao fecha
  const gravando = (loja: Loja, fazer: (s: IDBObjectStore) => void) =>
    new Promise<void>((ok, erro) => {
      const t = db.transaction(loja, "readwrite");
      t.oncomplete = () => ok();
      t.onerror = () => erro(t.error);
      t.onabort = () => erro(t.error ?? new Error("Gravação interrompida."));
      fazer(t.objectStore(loja));
    });
  const lendo = (loja: Loja) => db.transaction(loja, "readonly").objectStore(loja);
  return {
    permanente: true,
    ler: (l, c) => pedido(lendo(l).get(c)),
    listar: (l) => pedido(lendo(l).getAll()),
    gravar: (l, v) => gravando(l, (s) => s.put(v)),
    apagar: (l, c) => gravando(l, (s) => s.delete(c)),
    atualizar: (l, c, mudar) =>
      gravando(l, (s) => {
        const r = s.get(c);
        r.onsuccess = () => {
          const novo = mudar(r.result);
          if (novo === null) s.delete(c);
          else if (novo !== undefined) s.put(novo);
        };
      }),
  };
}

let aberto: Promise<Armazem> | null = null;
/** O armazem do aparelho; se o navegador nao deixar guardar (ex.: aba anonima), um na memoria (`permanente: false`). */
export function armazem(): Promise<Armazem> {
  aberto ??= abrirBanco().then(armazemNoAparelho).catch(() => armazemNaMemoria());
  return aberto;
}

// ---------------------------------------------------------------- chamadas ao servidor

const API = "/api/diario-obra-svpm";
const PASSAGEIROS = [408, 425, 429, 500, 502, 503, 504];

/** fetch com limite de tempo; null = sem rede (ou servidor fora do ar): sinal fraco em campo costuma "pendurar" em vez de falhar. */
export async function chamar(url: string, init: RequestInit = {}, limiteMs = 12_000): Promise<{ status: number; ok: boolean; json: any } | null> {
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), limiteMs);
  try {
    const r = await fetch(url, { cache: "no-store", ...init, signal: controle.signal });
    if (PASSAGEIROS.includes(r.status)) return null;
    // corpo lido aqui dentro para o limite de tempo valer tambem para ele
    const texto = await r.text();
    let json: any = null;
    try {
      json = JSON.parse(texto);
    } catch {
      // resposta que nao e' JSON: json fica null
    }
    return { status: r.status, ok: r.ok, json };
  } catch {
    return null;
  } finally {
    clearTimeout(relogio);
  }
}

function traduzir(r: Awaited<ReturnType<typeof chamar>>): Resposta {
  if (!r) return { tipo: "sem_rede" };
  if (r.status === 401) return { tipo: "sem_sessao" };
  if (r.status === 409 && r.json?.conflito && r.json.dia) return { tipo: "conflito", dia: r.json.dia as Dia };
  // 200 sem JSON = pagina de outro lugar (ex.: login do wi-fi publico): nao conta como enviado
  if (r.ok) return r.json ? { tipo: "ok" } : { tipo: "sem_rede" };
  const recusa = (r.json?.resultado as { erro?: string }[] | undefined)?.find((x) => x.erro)?.erro;
  return { tipo: "recusado", erro: recusa || r.json?.error || `O sistema recusou o envio (erro ${r.status}).` };
}

const JSON_CT = { "Content-Type": "application/json" };

export const servidor: Servidor = {
  async relatorio(data: string, rdo: Rdo, base: string | null) {
    const r = await chamar(`${API}/${data}`, { method: "PUT", headers: JSON_CT, body: JSON.stringify({ ...rdo, base }) }, 45_000);
    const t = traduzir(r);
    return t.tipo === "ok" ? { tipo: "ok", dia: r!.json as Dia } : t;
  },
  async foto(f: FotoPendente, conteudo: ArrayBuffer) {
    const fd = new FormData();
    fd.append("arquivos", new File([conteudo], f.nome, { type: f.tipo }));
    fd.append("ids", f.chave);
    fd.append("legenda", f.legenda);
    return traduzir(await chamar(`${API}/${f.data}/anexos`, { method: "POST", body: fd }, 180_000));
  },
  async cadastro(c: CadastroPendente) {
    return traduzir(await chamar(`${API}/cadastros`, { method: "POST", headers: JSON_CT, body: JSON.stringify({ tipo: c.tipo, nome: c.nome, funcao: c.funcao }) }));
  },
};

/** Uma aba de cada vez envia a fila. false = outra aba ja' esta' enviando. */
export async function comTrava(fazer: () => Promise<void>): Promise<boolean> {
  if (!navigator.locks) {
    await fazer();
    return true;
  }
  return navigator.locks.request("diario-obra-envio", { ifAvailable: true }, async (trava) => {
    if (!trava) return false;
    await fazer();
    return true;
  });
}

/** crypto.randomUUID so' existe em HTTPS/localhost e em navegador recente. */
export function novoId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ---------------------------------------------------------------- fotos

const LADO_MAXIMO = 2000;
const BYTES_SEM_REDUZIR = 900 * 1024;

/** Foto de celular (4 a 10 MB) vira um JPEG de ate' 2000 px, na posicao certa. PDF, imagem ja' pequena ou formato que o navegador nao abre: vai como esta'. */
export async function prepararArquivo(f: File): Promise<{ nome: string; tipo: string; conteudo: ArrayBuffer }> {
  const original = async () => ({ nome: f.name, tipo: f.type, conteudo: await f.arrayBuffer() });
  if (!f.type.startsWith("image/") || f.size <= BYTES_SEM_REDUZIR) return original();
  try {
    const img = await createImageBitmap(f, { imageOrientation: "from-image" });
    const escala = Math.min(1, LADO_MAXIMO / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * escala);
    c.height = Math.round(img.height * escala);
    const ctx = c.getContext("2d")!;
    // PNG transparente (croqui) viraria fundo preto no JPEG
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    img.close();
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.85));
    if (!blob || blob.size >= f.size) return original();
    return { nome: `${f.name.replace(/\.[^.]+$/, "") || "foto"}.jpg`, tipo: "image/jpeg", conteudo: await blob.arrayBuffer() };
  } catch {
    return original();
  }
}

// ---------------------------------------------------------------- abrir a tela sem internet

// os mesmos nomes estao em public/sw.js, que e' quem responde quando nao ha rede
const CACHE_TELA = "diario-obra-tela-v1";
const TELA = "/diario-obra-svpm";
const IMAGENS = ["/diario-obra.webmanifest", "/diario-icon-192.png", "/logo-consominas.png"];

/** Chave dos arquivos no cache: sem query e sem %28/%29 (o HTML e o carregador do Next escrevem "(app)" de formas diferentes). */
const chaveArquivo = (u: string) => {
  const x = new URL(u, location.origin);
  return x.origin + encodeURI(decodeURIComponent(x.pathname));
};

/**
 * Guarda a tela e os arquivos dela para abrir sem sinal. Baixa primeiro os arquivos e so' no fim troca o HTML: se a rede cair no meio, continua
 * valendo a copia anterior inteira. Fora de producao nao guarda (os arquivos do modo de desenvolvimento mudam sem mudar de nome).
 */
export async function guardarTela(): Promise<boolean> {
  if (process.env.NODE_ENV !== "production" || !("caches" in window)) return false;
  try {
    // o endereco unico garante que a resposta e' do servidor, e nao de um cache no caminho (o service worker anterior a esta versao guardava a pagina)
    const r = await fetch(`${TELA}?guardar=${Date.now()}`, { cache: "no-store", headers: { Accept: "text/html" } });
    // redirecionado = sessao vencida ou sem acesso: guardar o login no lugar do Diario deixaria a pessoa de fora em campo
    if (!r.ok || r.redirected || !/text\/html/.test(r.headers.get("content-type") ?? "")) return false;
    const html = await r.text();
    const arquivos = new Set<string>(IMAGENS.map(chaveArquivo));
    for (const m of html.match(/static\/(?:chunks|css|media)\/[^"'\\\s<>?]+\.(?:js|css|woff2?)/g) ?? []) arquivos.add(chaveArquivo(`/_next/${m}`));
    const cache = await caches.open(CACHE_TELA);
    await Promise.all(
      Array.from(arquivos).map(async (u) => {
        if (await cache.match(u)) return;
        const a = await fetch(u);
        if (!a.ok) throw new Error(u);
        await cache.put(u, a);
      })
    );
    await cache.put(TELA, new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } }));
    // arquivos de versoes antigas do sistema
    for (const k of await cache.keys()) {
      const u = chaveArquivo(k.url);
      if (u !== chaveArquivo(TELA) && !arquivos.has(u)) await cache.delete(k);
    }
    return true;
  } catch {
    return false;
  }
}

/** Pede ao navegador para nao apagar os dados quando faltar espaco. */
export const pedirPermanencia = () => void navigator.storage?.persist?.().catch(() => {});

/** Ao sair do sistema: quantos itens desta pessoa ainda nao foram enviados. */
export async function pendentesDe(usuario: string): Promise<number> {
  const f = await lerFila(await armazem(), usuario);
  return f.relatorios.length + f.fotos.length;
}

/** Ao sair do sistema: tira a tela e as copias de leitura do aparelho. A fila de envio FICA (e' trabalho que ainda nao chegou ao servidor). */
export async function limparLeituras(usuario: string) {
  if ("caches" in window) await caches.delete(CACHE_TELA);
  const a = await armazem();
  for (const l of ["dias", "meses", "cadastros"] as const) {
    for (const x of await a.listar(l)) if (x.chave.startsWith(chaveDe(usuario))) await a.apagar(l, x.chave);
  }
}
