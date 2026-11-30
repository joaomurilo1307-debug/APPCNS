import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { negarSemModulo } from "@/lib/acesso/servidor";
import { prisma } from "@/lib/prisma";
import { liberarGeracoesMortas } from "@/lib/dossie/salvar";
import { lerTitulosDasOcs, listarOcsPorVencimento, titulosQueExistem } from "@/lib/senior/ocsConferencia";
import { decidirReserva } from "@/lib/senior/reservaTitulo";
import { tituloDigitadoExiste } from "@/lib/conferenciaOc/tituloDigitado";
import { apurarTitulosDasOcs, chaveOc, ORIGEM_TITULO, type ApuracaoTitulos } from "@/lib/conferenciaOc/titulosDaOc";
import { carregarGruposFornecedores } from "@/lib/senior/vinculosOc";

// Conferencia de OC: TODAS as OCs com vencimento no periodo, direto da Senior
// (GetDBInfo), com a situacao de aprovacao, se ja tem titulo e se tem dossie.
// A tela so' mostra as que AINDA NAO TEM titulo: a que ja' virou titulo segue na Programacao de Pagamento
// (regra em src/lib/conferenciaOc/titulosDaOc.ts).
//
// 29/11/2026 (pagamentos travados, tela levando ate' 30 min ou dando erro): todas as consultas desta tela passam por UMA FILA
// so' da Senior, compartilhada pelo processo inteiro (src/lib/senior/getDbInfo.ts) -- quando mais de uma pessoa abre a tela ao
// mesmo tempo (comum na hora de aprovar pagamento), as consultas de todo mundo se empilham ali. Mudanca: o resultado da Senior
// por periodo (de/ate) fica em cache por CACHE_SENIOR_MS -- so' a primeira pessoa a pedir aquele periodo nesse intervalo
// consulta a Senior de verdade; o resto pega o que ja foi buscado. O que vem do banco local (dossie, titulo gerado aqui,
// vinculo manual, NF associada) continua sendo lido direto a cada chamada, sem cache, porque e' rapido e precisa estar em dia
// com o que acabou de acontecer na tela. Erro NAO fica em cache (uma falha passageira da Senior nao trava o periodo por 90s).
const CACHE_SENIOR_MS = 90_000;
type DadosSeniorDoPeriodo = {
  ocs: Awaited<ReturnType<typeof listarOcsPorVencimento>>;
  grupos: Awaited<ReturnType<typeof carregarGruposFornecedores>>;
  titulos: Awaited<ReturnType<typeof lerTitulosDasOcs>>["titulos"];
  nfsSenior: Awaited<ReturnType<typeof lerTitulosDasOcs>>["nfs"];
  titulosConferidos: boolean;
};
const cacheConferenciaOc = ((globalThis as { __cacheConferenciaOc?: Map<string, { quando: number; dados: DadosSeniorDoPeriodo }> }).__cacheConferenciaOc ??= new Map());

const consultasEmAndamento = ((globalThis as { __consultasConferenciaOc?: Map<string, Promise<DadosSeniorDoPeriodo>> }).__consultasConferenciaOc ??= new Map());

async function dadosDaSeniorComCache(de: string, ate: string): Promise<DadosSeniorDoPeriodo> {
  const chave = `${de}|${ate}`;
  const emCache = cacheConferenciaOc.get(chave);
  if (emCache && Date.now() - emCache.quando < CACHE_SENIOR_MS) {
    console.log(`[conferencia-oc] cache HIT ${chave} (${Math.round((Date.now() - emCache.quando) / 1000)}s atras) -- nao consultou a Senior`);
    return emCache.dados;
  }
  // 30/11/2026: o cache so' era gravado quando a consulta TERMINAVA (pode levar minutos). Quem pedisse o mesmo periodo antes disso
  // (outra pessoa, ou a propria tela recarregando a cada 8 s) disparava OUTRA consulta completa na fila da Senior -- 50+ em 40 min no
  // log de producao. Agora quem chega no meio espera a consulta que ja esta rodando.
  const andando = consultasEmAndamento.get(chave);
  if (andando) {
    console.log(`[conferencia-oc] ${chave} ja' esta sendo consultado -- espera a mesma consulta`);
    return andando;
  }
  console.log(`[conferencia-oc] cache MISS ${chave} -- vai consultar a Senior agora`);
  const consulta = consultarPeriodoNaSenior(chave, de, ate).finally(() => consultasEmAndamento.delete(chave));
  consultasEmAndamento.set(chave, consulta);
  return consulta;
}

async function consultarPeriodoNaSenior(chave: string, de: string, ate: string): Promise<DadosSeniorDoPeriodo> {
  const ocs = await listarOcsPorVencimento(de, ate); // falha aqui = excecao pro chamador (nao ha' o que mostrar sem isso)

  // Titulos de cada OC, lidos agora na Senior (NF de compra, USU_NUMOCP do titulo, numero digitado, grupo de fornecedores
  // e vinculo manual). Se a Senior falhar so' nessa parte, a tela cai na conferencia antiga (base espelhada) e avisa.
  let dados: DadosSeniorDoPeriodo;
  try {
    const grupos = await carregarGruposFornecedores();
    const { titulos, nfs: nfsSenior } = await lerTitulosDasOcs(ocs, grupos);
    dados = { ocs, grupos, titulos, nfsSenior, titulosConferidos: true };
  } catch (e) {
    console.error("[conferencia-oc] titulos na Senior:", String((e as Error)?.message ?? e).replace(/<[^>]+>/g, " ").slice(0, 200));
    dados = { ocs, grupos: new Map(), titulos: [], nfsSenior: [], titulosConferidos: false };
  }
  cacheConferenciaOc.set(chave, { quando: Date.now(), dados });
  return dados;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  const negado = await negarSemModulo(session.user as any, "conferencia_oc");
  if (negado) return negado;
  await liberarGeracoesMortas(); // "gerando" preso faz a tela recarregar para sempre (ver lib/dossie/salvar.ts)

  const u = new URL(req.url);
  const de = u.searchParams.get("de") ?? "";
  const ate = u.searchParams.get("ate") ?? "";
  if (!ISO.test(de) || !ISO.test(ate) || de > ate) return NextResponse.json({ error: "Informe o período de vencimento (de/até)." }, { status: 422 });

  let dadosSenior: DadosSeniorDoPeriodo;
  try {
    dadosSenior = await dadosDaSeniorComCache(de, ate);
  } catch (e) {
    return NextResponse.json({ error: `Não foi possível consultar a Senior: ${(e as Error).message}` }, { status: 502 });
  }
  const { ocs, grupos, titulos, nfsSenior, titulosConferidos } = dadosSenior;

  const numeros = ocs.map((o) => o.numOcp);
  const [dossies, gerados, manuais] = await Promise.all([
    prisma.dossieOC.findMany({
      where: { numOcp: { in: numeros } },
      select: { id: true, numOcp: true, status: true, motivo: true, arquivoPath: true, atualizadoEm: true },
      orderBy: { atualizadoEm: "desc" },
    }),
    prisma.tituloGeradoOC.findMany({ where: { numOcp: { in: numeros } } }),
    prisma.tituloOcVinculo.findMany({ where: { numOcp: { in: numeros } }, select: { numTit: true, codFil: true, codFor: true, numOcp: true } }),
  ]);
  const nfs = await prisma.nfAssociadaOC.findMany({ where: { numOcp: { in: numeros } }, select: { numOcp: true, codFil: true, numeroNf: true } });
  const nfsPorOc = new Map<string, string[]>();
  for (const n of nfs) nfsPorOc.set(`${n.numOcp}|${n.codFil}`, [...(nfsPorOc.get(`${n.numOcp}|${n.codFil}`) ?? []), n.numeroNf]);
  const dossiePorOc = new Map<string, string>(); // dossie com PDF mais recente
  const ultimoPorOc = new Map<string, (typeof dossies)[number]>(); // registro mais recente (qualquer status)
  for (const d of dossies) {
    if (!d.numOcp) continue;
    if (d.arquivoPath && !dossiePorOc.has(d.numOcp)) dossiePorOc.set(d.numOcp, d.id);
    if (!ultimoPorOc.has(d.numOcp)) ultimoPorOc.set(d.numOcp, d);
  }
  // Reserva de titulo gerado aqui so' vale se o titulo existe na Senior; a que ficou orfa (gravacao que falhou
  // sem criar nada) e' apagada. Uma consulta so' na Senior; falha ao conferir = mantem.
  let existentes: Set<string> | null = null;
  try {
    existentes = gerados.length ? await titulosQueExistem(gerados) : new Set();
  } catch {
    existentes = null; // sem conferir: mantem tudo
  }
  const validos = [];
  for (const g of gerados) {
    const existe = existentes === null ? null : existentes.has(`${g.codFor}|${g.numTit}|${g.codTpt}`);
    if (decidirReserva(g.geradoEm, existe) === "orfa") await prisma.tituloGeradoOC.delete({ where: { id: g.id } }).catch(() => {});
    else validos.push(g);
  }

  const apuracao: Map<string, ApuracaoTitulos> | null = titulosConferidos
    ? apurarTitulosDasOcs(ocs, {
        titulos,
        nfs: nfsSenior,
        manuais,
        gerados: validos.map((g) => ({ ...g, vencimento: g.vencimento.toISOString().slice(0, 10) })),
        grupos,
      })
    : null;

  const resposta = apuracao ? montarPelaSenior(ocs, apuracao) : await montarPelaBaseEspelhada(ocs, validos);
  return NextResponse.json({
    titulosConferidos: !!apuracao,
    ocs: resposta.map((o) => ({
      ...o,
      dossieId: dossiePorOc.get(o.numOcp) ?? null,
      dossieStatus: ultimoPorOc.get(o.numOcp)?.status ?? null,
      dossieMotivo: ultimoPorOc.get(o.numOcp)?.motivo ?? null,
      nfs: nfsPorOc.get(`${o.numOcp}|${o.codFil}`) ?? [],
    })),
  });
}

type OcLida = Awaited<ReturnType<typeof listarOcsPorVencimento>>[number];

function montarPelaSenior(ocs: OcLida[], apuracao: Map<string, ApuracaoTitulos>) {
  return ocs.map((o) => {
    const a = apuracao.get(chaveOc(o)) ?? { titulos: [], provavel: null, digitadoInexistente: !!o.numTitSenior };
    const primeiro = a.titulos[0];
    return {
      ...o,
      numTit: primeiro?.numTit ?? o.numTitSenior,
      tituloGeradoAqui: a.titulos.some((t) => t.origem === "GERADO_AQUI"),
      temTitulo: a.titulos.length > 0,
      titulos: a.titulos.map((t) => ({ numTit: t.numTit, codTpt: t.codTpt, codFor: t.codFor, codFil: t.codFil, situacao: t.situacao, valor: t.valor, vencimento: t.vencimento, origem: t.origem, origemTexto: ORIGEM_TITULO[t.origem] })),
      tituloProvavel: a.provavel
        ? { numTit: a.provavel.numTit, codTpt: a.provavel.codTpt, codFor: a.provavel.codFor, codFil: a.provavel.codFil, valor: a.provavel.valor, vencimento: a.provavel.vencimento, numNfc: a.provavel.numNfc }
        : null,
      digitadoInexistente: a.digitadoInexistente,
    };
  });
}

// Conferencia antiga (ate' 23/11/2026), so' quando a Senior nao respondeu a leitura dos titulos: numero digitado na OC
// (USU_NUMTIT) conferido contra os titulos do mesmo fornecedor na base espelhada, mais o titulo gerado aqui.
// 29/10/2026: a OC 16239 digitou 43=1, que nao existia, e sumiu da tela -- por isso o digitado precisa existir.
async function montarPelaBaseEspelhada(ocs: OcLida[], gerados: { numOcp: string; codFil: string; numTit: string }[]) {
  const geradoPorOc = new Map(gerados.map((g) => [`${g.numOcp}|${g.codFil}`, g]));
  const digitados = ocs.filter((o) => o.numTitSenior);
  let titulosPorFornecedor: Map<string, string[]> | null = new Map();
  if (digitados.length) {
    try {
      const linhas = await prisma.tituloContasAPagar.findMany({
        where: { codFor: { in: [...new Set(digitados.map((o) => o.codFor))] }, situacao: { not: "CA" } },
        select: { codFor: true, numTit: true },
      });
      for (const l of linhas) titulosPorFornecedor.set(l.codFor, [...(titulosPorFornecedor.get(l.codFor) ?? []), l.numTit]);
    } catch {
      titulosPorFornecedor = null;
    }
  }
  return ocs.map((o) => {
    const g = geradoPorOc.get(`${o.numOcp}|${o.codFil}`);
    const digitadoExiste = !!o.numTitSenior && (titulosPorFornecedor === null || tituloDigitadoExiste(o.numTitSenior, titulosPorFornecedor.get(o.codFor) ?? []));
    return {
      ...o,
      numTit: g?.numTit ?? o.numTitSenior,
      tituloGeradoAqui: !!g,
      temTitulo: !!g || digitadoExiste,
      titulos: [],
      tituloProvavel: null,
      digitadoInexistente: !!o.numTitSenior && !digitadoExiste,
    };
  });
}
