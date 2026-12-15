"use client";

import { useEffect, useState } from "react";
import { montarConferenciaPagamento } from "@/lib/pagamentos/conferenciaPagamento";
import type { DadosSeniorDoTitulo } from "@/lib/senior/dadosPagamentoTitulos";
import { codigoPeloNome, nomeConta } from "@/lib/custos/planoContas";
import { sincronizarEAcompanhar } from "@/lib/senior/sincronizacao/cliente";
import AnexosDaOc from "@/components/AnexosDaOc";
import { dataCurta, rotuloCompetencia, type OrigemCompetencia } from "@/lib/custos/competenciaRotulo";

// Modal com o descritivo completo de uma Ordem de Compra do Senior
// (fornecedor, valor, rateio por centro de custo, alçada/níveis de
// aprovação, mapa de cotação, histórico). Compartilhado entre a tela de
// Aprovações OC (que já tem a OC carregada na lista) e qualquer outra tela
// que só tenha o numOcp e precise buscar sob demanda (ver
// /api/senior/aprovacoes/[numOcp]).

export type Evento = {
  id: string;
  situacao: string;
  nivel: number | null;
  observacao: string | null;
  detectadoEm: string;
};

export type NivelHist = {
  SEQAPR?: string;
  NIVAPR?: string;
  USUAPR?: string;
  SITAPR?: string;
  CCUAPR?: string;
  DATAPR?: string;
};

export type NivelRateio = {
  nivel: number;
  grupo: string;
  status: "aprovado" | "pendente";
  aprovadoresCod: string[];
  aprovadores: string[];
  aprovadoPor?: string | null;
  aprovadoPorCod?: string | null;
  aprovadoEm?: string | null;
};

// A conta do rateio como "Nome da conta (conta 80)": a OC mostrava so' o numero (ou so' o nome) e o aprovador precisa dos dois para decidir rapido.
function rotuloConta(bruto: string): string {
  const t = bruto.trim();
  const so = /^(?:conta\s*)?(\d{1,6})$/i.exec(t);
  if (so) {
    const nome = nomeConta(so[1]);
    return nome ? `${nome} (conta ${so[1]})` : `conta ${so[1]}`;
  }
  const cod = codigoPeloNome(t);
  return cod !== null ? `${t} (conta ${cod})` : t;
}

export type RateioItem = {
  seq?: number;
  codccu: string;
  ccuNome?: string;
  contaFinanceira?: string;
  perc?: number;
  valor?: number;
  nome?: string;
  niveis?: NivelRateio[];
};

export type TituloVinculado = {
  id?: string;
  numTit: string;
  tipo: string;
  pago: boolean;
  valorOriginal: number;
  valorAberto: number;
  dataEmissao: string;
  vencimentoProgramado: string | null;
  dataPagamento: string | null;
  /** Competencia da nota (E501TCP.USU_COMFIS, "Comp.Operac" do Rel702), aaaa-mm-dd; vem junto do vencimento */
  competencia?: string | null;
  competenciaOrigem?: OrigemCompetencia | null;
  descricao?: string | null;
  dataLancamento?: string | null;
  lancadoPorNome?: string | null;
  entradaManual?: boolean | null;
  codFpg?: string | null;
  formaPagamento?: string | null;
  codigoBarras?: string | null;
  chavePix?: string | null;
  tipoChavePix?: string | null;
  banco?: string | null;
  agencia?: string | null;
  conta?: string | null;
  dac?: string | null;
};

export type Aprovacao = {
  id: string;
  numOcp: string;
  dataEmissao: string;
  fornecedorCodigo: string;
  fornecedorNome: string | null;
  valor: number;
  descricao: string | null;
  contratoTexto: string | null;
  codccu: string | null;
  contratoNome: string | null;
  criadorCod: string | null;
  criadorNome: string | null;
  previsaoPagamento: string | null;
  usuNumTit?: string | null;
  usuNumNfc?: string | null;
  // So' vem da rota de uma OC (/api/senior/aprovacoes/[numOcp]): a OC tem titulo digitado mas nenhum titulo casou.
  avisoVinculo?: { referencia: string; candidatos: { id: string; numTit: string; valorOriginal: number; vencimentoProgramado: string | null }[] } | null;
  pago: boolean;
  situacaoAtual: string;
  niveisExigidos: string | null;
  niveisAprovados: string | null;
  nivelAtual: number;
  temRateio: boolean;
  rateioDetalhe: string | null;
  mapaCotacao: string | null;
  historicoNiveis: string | null;
  aprovadoresPendentes: string | null;
  aprovadoresPendentesCod: string | null;
  proximoAprovadorCod: string | null;
  proximoAprovadorNome: string | null;
  proximoAprovador: { id: string; name: string } | null;
  primeiraDeteccaoEm: string;
  resolvidoEm: string | null;
  resolvidoComo: string | null;
  eventos: Evento[];
  ultimaSincEm?: string;
};

export const situacaoLabel: Record<string, string> = {
  ANA: "Em análise",
  PRE: "Pré-aprovado",
  APR: "Aprovado",
  REP: "Reprovado",
  CAN: "Cancelado",
};

const GRUPO_LABEL: Record<number, string> = { 1: "Coordenação", 2: "Gerência", 3: "Diretoria" };

export const situacaoStyle: Record<string, string> = {
  ANA: "bg-amber-100 text-amber-800",
  PRE: "bg-sky-100 text-sky-800",
  APR: "bg-emerald-100 text-emerald-800",
  REP: "bg-rose-100 text-rose-800",
  CAN: "bg-gray-100 text-gray-500",
};

function formatMoeda(v: number) {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function diasParado(dataEmissao: string) {
  return Math.floor((Date.now() - new Date(dataEmissao).getTime()) / 86400000);
}

function parseJSON<T>(s: string | null): T | null {
  if (!s) return null;
  try {
    return JSON.parse(s) as T;
  } catch {
    return null;
  }
}

function formatDataHora(iso: string | null | undefined) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "UTC" });
}

// O campo AprovacaoSenior.pago vem sempre `false` do sincronismo (E420OCP
// não tem um status de pagamento confiável no cabeçalho da OC -- só o
// título real sabe se foi pago) -- por isso NUNCA usar a.pago pra mostrar
// "Pago"/"Não pago" aqui, senão contradiz o título de verdade logo abaixo
// (bug real reportado pelo João 15/09/2026, print da OC 12394: cabeçalho
// dizia "Não pago" e o título gerado por ela já mostrava "Pago em X").
// Deriva sempre dos títulos REAIS gerados por esta OC.
function statusPagamento(titulos: TituloVinculado[] | undefined) {
  if (!titulos || titulos.length === 0) {
    return { label: "Sem título gerado ainda", style: "bg-gray-100 text-gray-500" as const, data: null as string | null };
  }
  const pagos = titulos.filter((t) => t.pago);
  if (pagos.length === titulos.length) {
    const datas = pagos.map((t) => t.dataPagamento).filter(Boolean) as string[];
    const maisRecente = datas.sort().at(-1) ?? null;
    return {
      label: titulos.length > 1 ? `Pago (${titulos.length} títulos)` : "Pago",
      style: "bg-emerald-100 text-emerald-800" as const,
      data: maisRecente,
    };
  }
  if (pagos.length > 0) {
    return {
      label: `Parcialmente pago (${pagos.length} de ${titulos.length} títulos)`,
      style: "bg-amber-100 text-amber-800" as const,
      data: null,
    };
  }
  return { label: "Não pago", style: "bg-gray-100 text-gray-500" as const, data: null };
}

function parseNiveis(csv: string | null): number[] {
  if (!csv) return [];
  return csv
    .split(",")
    .map((n) => Number(n.trim()))
    .filter((n) => Number.isFinite(n));
}

export function niveisLabel(a: Aprovacao) {
  const exig = parseNiveis(a.niveisExigidos);
  const aprv = new Set(parseNiveis(a.niveisAprovados));
  if (exig.length) {
    const pendentes = exig.filter((n) => !aprv.has(n));
    if (!pendentes.length) return `${exig.length}/${exig.length} níveis`;
    return `nível ${pendentes[0]}/${exig.length}`;
  }

  // Algumas OCs antigas não têm NIVEXI/NIVAPR preenchidos. Não inventar
  // "nível 1" nesses casos: usa o histórico registrado ou informa que a
  // alçada não veio no sincronismo.
  const historico = parseJSON<NivelHist[]>(a.historicoNiveis) ?? [];
  const niveisHistorico = Array.from(
    new Set(historico.map((n) => Number(n.NIVAPR)).filter((n) => Number.isFinite(n)))
  );
  if (niveisHistorico.length) {
    return a.situacaoAtual === "APR"
      ? `${niveisHistorico.length}/${niveisHistorico.length} níveis registrados`
      : `nível ${a.nivelAtual} · ${niveisHistorico.length} registrados`;
  }

  const rateio = parseJSON<RateioItem[]>(a.rateioDetalhe) ?? [];
  const niveisRateio = Array.from(new Set(rateio.flatMap((r) => (r.niveis ?? []).map((n) => n.nivel))));
  if (niveisRateio.length) {
    return a.situacaoAtual === "APR"
      ? `${niveisRateio.length}/${niveisRateio.length} níveis registrados`
      : `nível ${a.nivelAtual} · ${niveisRateio.length} registrados`;
  }

  return a.situacaoAtual === "APR" ? "aprovada · alçada não informada" : "alçada não informada";
}

export function contratoDe(a: Aprovacao) {
  const rateio = parseJSON<RateioItem[]>(a.rateioDetalhe) ?? [];
  if (a.temRateio) {
    const ccs = Array.from(new Set(rateio.map((r) => r.ccuNome || `CC ${r.codccu}`)));
    if (ccs.length === 1) return `${ccs[0]} · rateio ${rateio.length} linhas`;
    return `Rateio · ${ccs.length} centros de custo`;
  }
  return a.contratoNome || rateio[0]?.ccuNome || (a.codccu ? `CC ${a.codccu}` : a.contratoTexto || "—");
}

export function resolvida(a: Aprovacao) {
  return !!a.resolvidoEm || ["APR", "REP", "CAN"].includes(a.situacaoAtual);
}

export function aprovadorDe(a: Aprovacao) {
  if (resolvida(a)) return situacaoLabel[a.resolvidoComo || a.situacaoAtual] || "Resolvido";
  return a.aprovadoresPendentes || a.proximoAprovador?.name || a.proximoAprovadorNome || `Aguardando · ${niveisLabel(a)}`;
}

function nomeUsuSenior(cod: string | undefined, codToNome: Record<string, string>) {
  if (!cod || cod === "0") return null;
  return codToNome[cod] || `Usuário Senior #${cod}`;
}

export default function MapaOC({
  aprovacao: a,
  codToNome,
  titulosVinculados,
  semDadosDePagamento,
  onClose,
  onAtualizado,
}: {
  aprovacao: Aprovacao;
  codToNome: Record<string, string>;
  titulosVinculados?: TituloVinculado[];
  // true = a pessoa nao e' do time financeiro: o servidor nao manda titulos e a tela nao mostra nada de pagamento
  semDadosDePagamento?: boolean;
  onClose: () => void;
  // Recarrega esta OC no componente-pai depois de disparar a sincronização
  // manual (o modal não busca dados sozinho) -- pedido do João 15/09/2026,
  // junto com o botão "Atualizar agora" da lista de Aprovações OC.
  onAtualizado?: () => void;
}) {
  const niveis = parseJSON<NivelHist[]>(a.historicoNiveis) ?? [];
  const rateio = parseJSON<RateioItem[]>(a.rateioDetalhe) ?? [];
  const cotacao = parseJSON<any>(a.mapaCotacao);
  const pagamento = statusPagamento(titulosVinculados);
  const [sincronizando, setSincronizando] = useState(false);
  const [msgSincronizacao, setMsgSincronizacao] = useState<string | null>(null);

  // Forma de pagamento exclusivamente do titulo, consultada pela mesma rota do Itau.
  const [consultaPagamento, setConsultaPagamento] = useState(0);
  const [dadosConferencia, setDadosConferencia] = useState<"carregando" | "erro" | {
    dados: DadosSeniorDoTitulo[]; avisos: string[]; completo: boolean; consultadoEm: string;
  }>("carregando");
  const idsConferencia = (titulosVinculados ?? []).map(t => t.id).filter((id): id is string => !!id).sort().join("|");
  useEffect(() => {
    let vivo = true;
    const controle = new AbortController();
    setDadosConferencia("carregando");
    (async () => {
        if (!vivo || semDadosDePagamento) return;
        const ids = idsConferencia ? idsConferencia.split("|") : [];
        if (!ids.length) { setDadosConferencia({ dados: [], avisos: [], completo: true, consultadoEm: new Date().toISOString() }); return; }
        try {
          const dados: DadosSeniorDoTitulo[] = [], avisos: string[] = [];
          let completo = true, consultadoEm = "";
          // Mesma rota e mesma regra da tela Pagamentos Itau. Lotes sequenciais.
          for (let i = 0; i < ids.length; i += 100) {
            const res = await fetch("/api/pagamentos-itau/dados-senior", {
              method: "POST", headers: { "Content-Type": "application/json" }, signal: controle.signal,
              body: JSON.stringify({ tituloIds: ids.slice(i, i + 100), conferencia: true }),
            });
            if (!res.ok) throw new Error("Consulta indisponivel");
            const resultado = await res.json();
            dados.push(...resultado.dados); avisos.push(...resultado.avisos);
            completo &&= resultado.completo; consultadoEm = resultado.consultadoEm;
          }
          if (vivo) setDadosConferencia({ dados, avisos, completo, consultadoEm });
        } catch { if (vivo) setDadosConferencia("erro"); }
      })();
    return () => {
      vivo = false; controle.abort();
    };
  }, [a.numOcp, idsConferencia, consultaPagamento, semDadosDePagamento]);

  const conferenciaPronta = typeof dadosConferencia === "object" ? dadosConferencia : null;
  const conferencia = montarConferenciaPagamento(titulosVinculados ?? [], conferenciaPronta?.dados ?? []);
  const titulosParaExibir = (titulosVinculados ?? []).map(t => {
    const atual = conferencia.itens.find(c => c.id === t.id);
    return { ...t, codFpg: atual ? atual.codFpg : t.codFpg, formaPagamento: atual ? atual.formaPagamento : t.formaPagamento, formaConferida: !!atual };
  });

  // 12/11/2026: busca as OCs na Senior agora e acompanha ate terminar (antes: disparava o n8n e esperava 15 s).
  function sincronizarAgora() {
    setSincronizando(true);
    setMsgSincronizacao(null);
    sincronizarEAcompanhar(["ocs"], setMsgSincronizacao)
      .then((r) => {
        if (r.ok) onAtualizado?.();
        setMsgSincronizacao(r.texto);
      })
      .catch((e) => setMsgSincronizacao(e.message))
      .finally(() => setSincronizando(false));
  }

  type GrupoCC = {
    codccu: string;
    ccuNome?: string;
    linhas: number;
    valor: number;
    contas: Set<string>;
    niveis: NivelRateio[];
  };
  const mapaCC = new Map<string, GrupoCC>();
  for (const r of rateio) {
    let g = mapaCC.get(r.codccu);
    if (!g) {
      g = { codccu: r.codccu, ccuNome: r.ccuNome, linhas: 0, valor: 0, contas: new Set<string>(), niveis: r.niveis ?? [] };
      mapaCC.set(r.codccu, g);
    }
    g.linhas += 1;
    g.valor += r.valor ?? 0;
    const conta = r.contaFinanceira || r.nome;
    if (conta) g.contas.add(rotuloConta(conta));
  }
  const rateioPorCC = Array.from(mapaCC.values());

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="my-8 w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-gray-100 bg-gradient-to-r from-brand/10 to-transparent px-6 py-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Ordem de compra</p>
            <p className="text-lg font-semibold">
              OC {a.numOcp}
              <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-medium ${situacaoStyle[a.situacaoAtual]}`}>
                {situacaoLabel[a.situacaoAtual] || a.situacaoAtual} · {niveisLabel(a)}
              </span>
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {a.ultimaSincEm && (
                <span className="text-[11px] text-gray-400">
                  Sincronizado em {new Date(a.ultimaSincEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                </span>
              )}
              <button
                onClick={sincronizarAgora}
                disabled={sincronizando}
                className="rounded-full border border-gray-200 px-2 py-0.5 text-[11px] font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
              >
                {sincronizando ? "Buscando na Senior..." : "↻ Atualizar agora"}
              </button>
              {msgSincronizacao && <span className="text-[11px] text-gray-500">{msgSincronizacao}</span>}
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600">
            ✕
          </button>
        </div>

        <div className="space-y-5 px-6 py-5">
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-xl bg-gray-50 p-3">
              <p className="text-xs text-gray-500">Valor</p>
              <p className="text-xl font-semibold">{formatMoeda(a.valor)}</p>
            </div>
            <div className="rounded-xl bg-gray-50 p-3">
              <p className="text-xs text-gray-500">{resolvida(a) ? "Resultado" : "Quem falta aprovar"}</p>
              <p className="text-sm font-semibold">
                {resolvida(a)
                  ? `${situacaoLabel[a.resolvidoComo || a.situacaoAtual] || a.situacaoAtual}${
                      a.resolvidoEm ? ` em ${new Date(a.resolvidoEm).toLocaleDateString("pt-BR")}` : ""
                    }`
                  : a.aprovadoresPendentes || aprovadorDe(a)}
              </p>
              <p className="mt-0.5 text-[11px] text-gray-400">{niveisLabel(a)} · alçada multinível do Senior (E068CNA)</p>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <div>
              <dt className="text-xs text-gray-500">Fornecedor</dt>
              <dd className="font-medium">{a.fornecedorNome || "—"}</dd>
              <dd className="text-xs text-gray-400">código {a.fornecedorCodigo}</dd>
            </div>
            <div>
              <dt className="text-xs text-gray-500">Centro de custo (da OC)</dt>
              {a.temRateio ? (
                <>
                  <dd className="font-medium">Rateio — {rateio.length} linhas</dd>
                  <dd className="text-xs text-gray-400">detalhe por centro de custo abaixo</dd>
                </>
              ) : (
                <>
                  <dd className="font-medium">{a.contratoNome || rateio[0]?.ccuNome || (a.codccu ? `CC ${a.codccu}` : "—")}</dd>
                  {a.codccu && <dd className="text-xs text-gray-400">CC {a.codccu} · cadastro Senior (E044CCU)</dd>}
                </>
              )}
              {a.contratoTexto && a.contratoTexto !== a.contratoNome && (
                <dd className="mt-0.5 text-xs text-gray-400">texto do comprador: “{a.contratoTexto}”</dd>
              )}
            </div>
            <div>
              <dt className="text-xs text-gray-500">Criada por</dt>
              <dd className="font-medium">{a.criadorNome || (a.criadorCod ? `Usuário Senior #${a.criadorCod}` : "—")}</dd>
            </div>
            {!semDadosDePagamento && (<>
            <div>
              <dt className="text-xs text-gray-500">Pagamento (do título real, não da OC)</dt>
              <dd>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${pagamento.style}`}>
                  {pagamento.label}
                  {pagamento.data ? ` em ${new Date(pagamento.data).toLocaleDateString("pt-BR", { timeZone: "UTC" })}` : ""}
                </span>
                {a.previsaoPagamento && (
                  <span
                    className="ml-2 text-xs text-gray-500"
                    title="Data digitada pelo comprador ao criar a OC (E420OCP.USU_DATVECT) -- é uma previsão, não confirma se foi pago."
                  >
                    previsão digitada na OC: {new Date(a.previsaoPagamento).toLocaleDateString("pt-BR", { timeZone: "UTC" })}
                  </span>
                )}
              </dd>
            </div>
            <div className="col-span-2 rounded-lg border border-gray-200 p-3">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-sm font-semibold text-gray-700">Dados dos títulos para conferência</dt>
                <button type="button" onClick={() => setConsultaPagamento(n => n + 1)}
                  disabled={dadosConferencia === "carregando"}
                  className="rounded-md border px-2 py-1 text-xs text-blue-700 disabled:opacity-50">Consultar novamente na Sênior</button>
              </div>
              <dd className="mt-2 space-y-3 text-xs">
                <p className="text-gray-500">A forma de pagamento vem somente do título. Os dados são consultados pela mesma regra utilizada em Pagamentos Itaú.</p>
                {dadosConferencia === "carregando" && <p role="status" className="text-blue-700">Consultando os dados dos títulos na Sênior…</p>}
                {dadosConferencia === "erro" && <p role="alert" className="text-amber-700">Não foi possível conferir os dados dos títulos agora. Os dados da sincronização local ainda não foram validados nesta consulta.</p>}
                {conferenciaPronta && !conferenciaPronta.completo && <p role="alert" className="text-amber-700">Consulta incompleta: {conferenciaPronta.avisos.join(" · ")}. A ausência de um dado não confirma que ele esteja ausente na Sênior.</p>}
                {conferencia.itens.map(t => <div key={t.id} className="space-y-1 border-t pt-2">
                  <p className="font-medium text-gray-800">Título {t.numTit}: {t.codFpg ? `${t.codFpg} — ${t.formaPagamento ?? "sem descrição no catálogo"}` : "forma não informada"}</p>
                  {t.divergencia && <p role="alert" className="rounded bg-amber-50 p-2 font-medium text-amber-800">{t.divergencia}</p>}
                  {t.documento && <p>CPF/CNPJ do favorecido: <span className="font-mono">{t.documento}</span></p>}
                  {t.conteudo.itens.map((i, n) => <p key={n}>{i.rotulo}: <span className="break-all font-mono">{i.valor}</span></p>)}
                  {t.origemConta && <p className="text-gray-500">Origem da conta: {t.origemConta === "titulo" ? "título na Sênior" : t.origemConta === "cadastro" ? "cadastro do fornecedor na Sênior" : "digitada na OC — confira"}.</p>}
                  {t.origemPix && <p className="text-gray-500">Origem da chave PIX: {t.origemPix === "oc" ? "digitada na OC — confira" : "título na Sênior"}.</p>}
                  {t.conteudo.erro && <p className="text-amber-700">{conferenciaPronta?.completo ? t.conteudo.erro : "O dado esperado ainda não pôde ser confirmado nesta consulta."}</p>}
                </div>)}
                {conferenciaPronta && conferencia.naoConferidos.length > 0 && <p className="text-gray-500">Sem confirmação como título aberto nesta consulta: {conferencia.naoConferidos.join(", ")}. Confira a situação e o vínculo na Sênior.</p>}
                {conferenciaPronta && !(titulosVinculados?.length) && <p className="text-gray-500">Esta OC não tem títulos vinculados na base local. O tipo definido na OC é apresentado acima.</p>}
                {conferenciaPronta?.consultadoEm && <p className="text-gray-400">Consulta dos títulos: {new Date(conferenciaPronta.consultadoEm).toLocaleString("pt-BR")}</p>}
              </dd>
            </div>
            </>)}
            <div>
              <dt className="text-xs text-gray-500">Emissão</dt>
              <dd>{new Date(a.dataEmissao).toLocaleDateString("pt-BR", { timeZone: "UTC" })}</dd>
            </div>
            <div>
              {/* "Parada" só faz sentido enquanto pendente -- numa OC já
                  resolvida (aprovada/reprovada/cancelada), dias desde a
                  emissão é só um dado histórico, não um alerta (bug real
                  reportado pelo João 15/09/2026: OC já aprovada e paga
                  mostrando "parada há 186 dias" em vermelho, como se ainda
                  estivesse travada). */}
              <dt className="text-xs text-gray-500">{resolvida(a) ? "Emitida há" : "Parada há"}</dt>
              <dd className={!resolvida(a) && diasParado(a.dataEmissao) > 7 ? "font-semibold text-rose-600" : "text-gray-700"}>
                {diasParado(a.dataEmissao)} dias
              </dd>
            </div>
            {a.usuNumTit && (
              <div className="col-span-2">
                <dt className="text-xs text-gray-500">Título(s) vinculado(s) (digitado na OC)</dt>
                <dd className="font-medium">{a.usuNumTit}</dd>
                {a.avisoVinculo && (
                  <p role="alert" className="mt-1 rounded bg-amber-50 p-2 text-xs font-medium text-amber-800">
                    O título digitado na OC ({a.avisoVinculo.referencia}) não foi encontrado para este fornecedor — por isso a OC aparece sem título.
                    {a.avisoVinculo.candidatos.length > 0
                      ? ` Provável: ${a.avisoVinculo.candidatos.map((c) => `${c.numTit} (${formatMoeda(c.valorOriginal)})`).join(", ")} — mesmo fornecedor, valor e data, ainda em aberto e sem OC. Corrija o número na OC (Senior) ou, na Programação de Pagamento, marque o título como "Corrigido" e informe a OC ${a.numOcp}.`
                      : " Confira o número digitado na OC (Senior)."}
                  </p>
                )}
              </div>
            )}
            {a.usuNumNfc && (
              <div className="col-span-2">
                <dt className="text-xs text-gray-500">NF(s) de compra vinculada(s) (digitada na OC)</dt>
                <dd className="font-medium">{a.usuNumNfc}</dd>
              </div>
            )}
          </dl>

          <AnexosDaOc numOcp={a.numOcp} />

          {titulosVinculados && titulosVinculados.length > 0 && (
            <div className="mb-4">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">
                Título(s) gerado(s) por esta OC ({titulosVinculados.length})
              </p>
              <ul className="space-y-2 rounded-xl bg-gray-50 p-3">
                {titulosParaExibir.map((t) => (
                  <li key={`${t.numTit}-${t.dataEmissao}`} className="text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-gray-800">
                        {t.numTit} <span className="font-normal text-gray-400">({t.tipo})</span>
                      </span>
                      <span className="text-gray-600">{formatMoeda(t.valorOriginal)}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          t.pago ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {t.pago
                          ? `Pago em ${t.dataPagamento ? new Date(t.dataPagamento).toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "—"}`
                          : "Não pago"}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-gray-500">
                      Vencimento <span className="font-medium text-gray-700">{dataCurta(t.vencimentoProgramado)}</span>
                      {" · "}
                      <span title="Competência da nota no Senior (E501TCP.USU_COMFIS): a “Comp.Operac” do relatório 702. A compra pertence a este mês, mesmo que a parcela seja paga depois.">
                        Competência <span className="font-medium text-gray-700">{rotuloCompetencia(t.competencia, t.competenciaOrigem)}</span>
                      </span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-gray-500">
                      Forma de pagamento ({t.formaConferida ? "conferida na Sênior" : "última sincronização local"}):{" "}
                      {t.codFpg ? (
                        <span className="font-medium text-gray-700">
                          <span className="tabular-nums">{t.codFpg}</span> — {t.formaPagamento ?? `Forma ${t.codFpg}`}
                        </span>
                      ) : (
                        <span className="text-gray-400">não informada na Senior</span>
                      )}
                    </p>
                    <p className="mt-0.5 text-[11px] text-gray-400">
                      Lançado no Senior {t.lancadoPorNome ? `por ${t.lancadoPorNome}` : "(sem usuário identificado)"}
                      {formatDataHora(t.dataLancamento) ? ` em ${formatDataHora(t.dataLancamento)}` : ""}
                      {" · "}
                      <span title={t.entradaManual ? "Sem nota fiscal de compra vinculada (E501TCP.NUMNFC=0)." : "Gerado a partir de uma Nota Fiscal de Compra vinculada (E501TCP.NUMNFC)."}>
                        {t.entradaManual === null || t.entradaManual === undefined ? "origem não verificada" : t.entradaManual ? "lançamento manual" : "gerado automaticamente (NF vinculada)"}
                      </span>
                    </p>
                    {t.descricao && (
                      <p className="mt-1 whitespace-pre-wrap rounded-lg bg-white p-2 text-[11px] text-gray-500">{t.descricao}</p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {a.descricao && (
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Descrição</p>
              <p className="whitespace-pre-wrap rounded-xl bg-gray-50 p-3 text-sm text-gray-700">{a.descricao}</p>
            </div>
          )}

          {rateio.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">
                Rateio — {rateio.length} {rateio.length === 1 ? "linha" : "linhas"}
                {rateioPorCC.length > 1 ? ` em ${rateioPorCC.length} centros de custo` : ""} · pendência por nível
              </p>
              <div className="space-y-2">
                {rateioPorCC.map((g) => (
                  <div key={g.codccu} className="rounded-xl border border-gray-100 p-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                      <p className="text-sm font-medium">
                        {g.ccuNome || `CC ${g.codccu}`}{" "}
                        <span className="text-xs font-normal text-gray-400">
                          CC {g.codccu}
                          {g.linhas > 1 ? ` · ${g.linhas} linhas` : ""}
                        </span>
                      </p>
                      <p className="text-xs text-gray-500">
                        {Array.from(g.contas).join(", ") || "—"} ·{" "}
                        <span className="tabular-nums font-medium text-gray-700">{formatMoeda(g.valor)}</span>
                      </p>
                    </div>
                    {g.niveis.length > 0 ? (
                      <ul className="mt-2 space-y-1">
                        {g.niveis.map((nv) => (
                          <li key={nv.nivel} className="flex items-start gap-2 text-xs">
                            <span
                              className={`mt-px flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                                nv.status === "aprovado" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"
                              }`}
                            >
                              {nv.status === "aprovado" ? "✓" : nv.nivel}
                            </span>
                            {nv.status === "aprovado" ? (
                              <span className="text-gray-500">
                                <span className="font-medium text-gray-600">{nv.grupo}</span> — aprovado
                                {nv.aprovadoPor ? ` por ${nv.aprovadoPor}` : ""}
                                {nv.aprovadoEm ? ` em ${nv.aprovadoEm}` : ""}
                              </span>
                            ) : (
                              <span className="text-gray-700">
                                <span className="font-medium">{nv.grupo}</span> — aguardando:{" "}
                                {nv.aprovadores.length ? nv.aprovadores.join(" · ") : "sem aprovador na alçada"}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-1.5 text-xs text-gray-400">alçada não cadastrada para este centro de custo</p>
                    )}
                  </div>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] text-gray-400">
                cada centro de custo é aprovado pela sua própria alçada (Senior E068CNA); assinaturas vêm do E614USU
              </p>
            </div>
          )}

          {rateio.length === 0 && niveis.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Cadeia de aprovação</p>
              <ol className="space-y-1.5">
                {niveis.map((n, i) => {
                  const situacaoNivel = (n.SITAPR || "").toUpperCase();
                  const aprovado = situacaoNivel === "APR";
                  const reprovado = ["REP", "CAN"].includes(situacaoNivel);
                  return (
                    <li key={i} className="flex items-start gap-2 text-sm text-gray-700">
                      <span
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                          aprovado
                            ? "bg-emerald-100 text-emerald-700"
                            : reprovado
                              ? "bg-rose-100 text-rose-700"
                              : "bg-amber-100 text-amber-700"
                        }`}
                      >
                        {aprovado ? "✓" : reprovado ? "!" : n.NIVAPR || "?"}
                      </span>
                      <span>
                        {GRUPO_LABEL[Number(n.NIVAPR)] || `Nível ${n.NIVAPR || "não informado"}`} —{" "}
                        {aprovado
                          ? `aprovado por ${nomeUsuSenior(n.USUAPR, codToNome)}`
                          : reprovado
                            ? `${situacaoLabel[situacaoNivel] || situacaoNivel.toLowerCase()}`
                            : "pendente ou sem situação registrada"}
                        {n.DATAPR ? ` em ${n.DATAPR}` : ""}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}

          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Mapa de cotação</p>
            {cotacao ? (
              <pre className="overflow-x-auto rounded-xl bg-gray-50 p-3 text-xs text-gray-700">{JSON.stringify(cotacao, null, 2)}</pre>
            ) : (
              <p className="text-sm text-gray-500">Esta OC não tem cotação vinculada no Senior.</p>
            )}
          </div>

          {a.eventos.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-gray-500">
                Histórico de mudanças ({a.eventos.length})
              </summary>
              <ul className="mt-2 space-y-1 text-xs text-gray-600">
                {a.eventos.map((e) => (
                  <li key={e.id}>
                    {new Date(e.detectadoEm).toLocaleString("pt-BR")} — {situacaoLabel[e.situacao] || e.situacao}
                    {e.nivel ? ` (nível ${e.nivel})` : ""}
                    {e.observacao ? ` — ${e.observacao}` : ""}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}
