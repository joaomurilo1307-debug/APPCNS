// Comercial: os numeros dos paineis (PURO). Mesma regra da planilha "Indicador FOR 7.0.28": taxa de fechamento = valor das propostas
// ganhas / valor das propostas apresentadas (SIM + NÃO + EM ANDAMENTO + CANCELADO + SUSPENSO), meta de 12% ao ano.
// COTAÇÃO, NÃO ENVIADA e ADITIVO ficam fora do indicador, como na planilha.

import { META_FECHAMENTO, STATUS_DO_INDICADOR, chaveTexto, responsavelPrincipal, situacaoVigencia } from "./regras";
import type { ContratoTela, PropostaLeve } from "./tipos";

export type ResumoStatus = { status: string; quantidade: number; valor: number };
export type GrupoMes = "ganhas" | "naoGanhas" | "abertas";
export type Barra = { rotulo: string; quantidade: number; apresentado: number; fechado: number };

export type IndicadoresAno = {
  ano: number;
  total: number;
  porStatus: ResumoStatus[];
  apresentadas: { quantidade: number; valor: number };
  fechadas: { quantidade: number; valor: number };
  taxaValor: number | null;
  taxaQuantidade: number | null;
  meta: number;
  metaAtingida: boolean | null;
  porMes: { mes: number; quantidade: Record<string, number>; valor: Record<GrupoMes, number> }[];
  semData: number;
  porSetor: Barra[];
  porResponsavel: Barra[];
  motivos: { motivo: string; quantidade: number }[];
  abertas: PropostaLeve[];
};

const ORDEM_STATUS = ["SIM", "NÃO", "EM ANDAMENTO", "SUSPENSO", "CANCELADO", "COTAÇÃO", "NÃO ENVIADA", "ADITIVO", "SEM STATUS"];

const arredondar = (v: number) => Math.round(v * 100) / 100;

/** Grupo do grafico "valor por mes": so' os status do indicador entram, para o total bater com o resumo. */
export function grupoDoStatus(status: string): GrupoMes | null {
  if (status === "SIM") return "ganhas";
  if (status === "NÃO" || status === "CANCELADO") return "naoGanhas";
  if (status === "EM ANDAMENTO" || status === "SUSPENSO") return "abertas";
  return null;
}

/** Grupo do grafico "propostas por mes" (quantidade): todos os status. */
export function grupoQuantidade(status: string): string {
  if (status === "SIM") return "ganhas";
  if (status === "NÃO" || status === "CANCELADO") return "naoGanhas";
  if (status === "NÃO ENVIADA") return "naoEnviadas";
  return "abertas";
}

export function anosDisponiveis(propostas: ReadonlyArray<PropostaLeve>): number[] {
  return [...new Set(propostas.map((p) => p.ano).filter((a) => a > 0))].sort((a, b) => b - a);
}

export function indicadoresDoAno(propostas: ReadonlyArray<PropostaLeve>, ano: number): IndicadoresAno {
  const doAno = propostas.filter((p) => p.ano === ano);
  const porStatusMapa = new Map<string, ResumoStatus>();
  for (const p of doAno) {
    const r = porStatusMapa.get(p.status) ?? { status: p.status, quantidade: 0, valor: 0 };
    r.quantidade += 1;
    r.valor += p.valor ?? 0;
    porStatusMapa.set(p.status, r);
  }
  const porStatus = [...porStatusMapa.values()]
    .map((r) => ({ ...r, valor: arredondar(r.valor) }))
    .sort((a, b) => {
      const ia = ORDEM_STATUS.indexOf(a.status);
      const ib = ORDEM_STATUS.indexOf(b.status);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
  const noIndicador = doAno.filter((p) => STATUS_DO_INDICADOR.includes(p.status));
  const apresentadas = { quantidade: noIndicador.length, valor: arredondar(noIndicador.reduce((s, p) => s + (p.valor ?? 0), 0)) };
  const ganhas = doAno.filter((p) => p.status === "SIM");
  const fechadas = { quantidade: ganhas.length, valor: arredondar(ganhas.reduce((s, p) => s + (p.valor ?? 0), 0)) };
  const taxaValor = apresentadas.valor > 0 ? fechadas.valor / apresentadas.valor : null;
  const taxaQuantidade = apresentadas.quantidade > 0 ? fechadas.quantidade / apresentadas.quantidade : null;

  const porMes = Array.from({ length: 12 }, (_, i) => ({
    mes: i + 1,
    quantidade: { ganhas: 0, naoGanhas: 0, abertas: 0, naoEnviadas: 0 } as Record<string, number>,
    valor: { ganhas: 0, naoGanhas: 0, abertas: 0 } as Record<GrupoMes, number>,
  }));
  let semData = 0;
  for (const p of doAno) {
    const mes = p.dataSolicitacao ? Number(p.dataSolicitacao.slice(5, 7)) : 0;
    if (!(mes >= 1 && mes <= 12)) {
      semData++;
      continue;
    }
    const alvo = porMes[mes - 1];
    alvo.quantidade[grupoQuantidade(p.status)] += 1;
    const g = grupoDoStatus(p.status);
    if (g) alvo.valor[g] += p.valor ?? 0;
  }

  const agrupar = (chave: (p: PropostaLeve) => string): Barra[] => {
    const mapa = new Map<string, Barra>();
    for (const p of doAno) {
      const k = chave(p);
      const b = mapa.get(k) ?? { rotulo: k, quantidade: 0, apresentado: 0, fechado: 0 };
      b.quantidade += 1;
      if (STATUS_DO_INDICADOR.includes(p.status)) b.apresentado += p.valor ?? 0;
      if (p.status === "SIM") b.fechado += p.valor ?? 0;
      mapa.set(k, b);
    }
    return [...mapa.values()].map((b) => ({ ...b, apresentado: arredondar(b.apresentado), fechado: arredondar(b.fechado) })).sort((a, b) => b.apresentado - a.apresentado || b.quantidade - a.quantidade);
  };

  const motivosMapa = new Map<string, { motivo: string; quantidade: number }>();
  for (const p of doAno) {
    if (!(p.status === "NÃO" || p.status === "CANCELADO" || p.status === "SUSPENSO") || !p.motivo) continue;
    const k = chaveTexto(p.motivo);
    if (!k) continue;
    const r = motivosMapa.get(k) ?? { motivo: p.motivo, quantidade: 0 };
    r.quantidade += 1;
    motivosMapa.set(k, r);
  }

  const abertas = doAno
    .filter((p) => p.status === "EM ANDAMENTO" || p.status === "COTAÇÃO")
    .sort((a, b) => (a.dataSolicitacao ?? "9999").localeCompare(b.dataSolicitacao ?? "9999"));

  return {
    ano,
    total: doAno.length,
    porStatus,
    apresentadas,
    fechadas,
    taxaValor,
    taxaQuantidade,
    meta: META_FECHAMENTO,
    metaAtingida: taxaValor === null ? null : taxaValor >= META_FECHAMENTO,
    porMes: porMes.map((m) => ({ ...m, valor: { ganhas: arredondar(m.valor.ganhas), naoGanhas: arredondar(m.valor.naoGanhas), abertas: arredondar(m.valor.abertas) } })),
    semData,
    porSetor: agrupar((p) => p.setor ?? "—"),
    porResponsavel: agrupar((p) => responsavelPrincipal(p.responsavel)),
    motivos: [...motivosMapa.values()].sort((a, b) => b.quantidade - a.quantidade),
    abertas,
  };
}

export type ContratoComSituacao = ContratoTela & { situacao: "VIGENTE" | "FINALIZADO" | "SEM VIGÊNCIA"; dias: number | null; alerta: boolean };

export function comSituacao(contratos: ReadonlyArray<ContratoTela>, hoje: Date): ContratoComSituacao[] {
  return contratos.map((c) => ({ ...c, ...situacaoVigencia(c.vigenciaFim, hoje) }));
}

export type IndicadoresContratos = {
  documentos: number;
  contratos: number;
  vigentes: number;
  documentosVigentes: number;
  vencemEm30: number;
  finalizados: number;
  semVigencia: number;
  porArea: { area: string; vigentes: number }[];
  proximos: ContratoComSituacao[];
};

/** Contrato = identificacao. Esta vigente se algum dos seus documentos (inicial ou aditivo) ainda esta dentro da vigencia. */
export function indicadoresContratos(contratos: ReadonlyArray<ContratoTela>, hoje: Date): IndicadoresContratos {
  const todos = comSituacao(contratos, hoje);
  const porContrato = new Map<string, ContratoComSituacao[]>();
  for (const c of todos) {
    const lista = porContrato.get(c.identificacao) ?? [];
    lista.push(c);
    porContrato.set(c.identificacao, lista);
  }
  const vigentesDoContrato: ContratoComSituacao[] = [];
  let finalizados = 0;
  let semVigencia = 0;
  for (const docs of porContrato.values()) {
    const vigentes = docs.filter((d) => d.situacao === "VIGENTE").sort((a, b) => (b.dias ?? 0) - (a.dias ?? 0));
    if (vigentes.length) vigentesDoContrato.push(vigentes[0]);
    else if (docs.some((d) => d.situacao === "FINALIZADO")) finalizados++;
    else semVigencia++;
  }
  const areas = new Map<string, number>();
  for (const c of vigentesDoContrato) areas.set(c.area ?? "—", (areas.get(c.area ?? "—") ?? 0) + 1);
  return {
    documentos: todos.length,
    contratos: porContrato.size,
    vigentes: vigentesDoContrato.length,
    documentosVigentes: todos.filter((d) => d.situacao === "VIGENTE").length,
    vencemEm30: vigentesDoContrato.filter((c) => c.alerta).length,
    finalizados,
    semVigencia,
    porArea: [...areas.entries()].map(([area, vigentes]) => ({ area, vigentes })).sort((a, b) => b.vigentes - a.vigentes),
    proximos: [...vigentesDoContrato].sort((a, b) => (a.dias ?? 0) - (b.dias ?? 0)),
  };
}
