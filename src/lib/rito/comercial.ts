// Rito de Gestao, aba "Comercial": comparativo por ano (PURO), montado com as MESMAS regras do modulo Comercial (`indicadoresDoAno`: indicador FOR 7.0.28, meta de fechamento do proprio modulo).
// Nada e' digitado nem recalculado aqui: so' se junta o que o modulo ja calcula para cada ano.

import { anosDisponiveis, indicadoresDoAno } from "../comercial/indicadores";
import type { PropostaLeve } from "../comercial/tipos";

export type AnoComercial = {
  ano: number;
  propostas: number;
  /** Valor das propostas que entram no indicador (ganhas, nao ganhas, em andamento, canceladas e suspensas). */
  apresentado: number;
  ganho: number;
  /** Apresentado e nao ganho (apresentado - ganho). */
  naoGanho: number;
  ganhas: number;
  taxa: number | null;
  meta: number;
  metaAtingida: boolean | null;
  aditivos: { quantidade: number; valor: number };
};

const arred = (v: number): number => Math.round(v * 100) / 100 || 0;

// ------------------------------------------------------------------------------------------------ por setor (as visoes "Comercial" do relatorio antigo, Ambiental e Civil)

export type SetorDoComercial = "todos" | "AMB" | "CIV";

/** As propostas do setor escolhido ("todos" = todas). Proposta sem setor so' aparece em "todos". */
export const propostasDoSetor = (propostas: ReadonlyArray<PropostaLeve>, setor: SetorDoComercial): PropostaLeve[] => (setor === "todos" ? [...propostas] : propostas.filter((p) => p.setor === setor));

export type StatusDoAno = { status: string; quantidade: number; valor: number; parte: number | null };
export type StatusDasPropostas = {
  ano: number; itens: StatusDoAno[]; quantidade: number; valor: number;
  /** Valor e quantidade das propostas que entram no indicador (SIM, NÃO, EM ANDAMENTO, CANCELADO e SUSPENSO). */
  apresentado: { quantidade: number; valor: number };
  ganho: { quantidade: number; valor: number };
  taxa: number | null; meta: number; metaAtingida: boolean | null;
};

/** Valor e quantidade por status das propostas iniciadas no ano (`ano` da proposta, o mesmo do modulo Comercial), na ordem do modulo. A `parte` e' sobre o valor de todos os status listados. */
export function statusDasPropostas(propostas: ReadonlyArray<PropostaLeve>, ano: number): StatusDasPropostas {
  const ind = indicadoresDoAno(propostas, ano);
  const valor = arred(ind.porStatus.reduce((s, x) => s + x.valor, 0));
  const itens = ind.porStatus.map((s) => ({ status: s.status, quantidade: s.quantidade, valor: s.valor, parte: valor > 0 && s.valor > 0 ? s.valor / valor : null }));
  return { ano, itens, quantidade: ind.total, valor, apresentado: ind.apresentadas, ganho: ind.fechadas, taxa: ind.taxaValor, meta: ind.meta, metaAtingida: ind.metaAtingida };
}

export type FechadoDoAno = { ano: number; ganhas: { quantidade: number; valor: number }; aditivos: { quantidade: number; valor: number }; valor: number };
export type FechadoPorAno = { anos: FechadoDoAno[]; semDataDoStatus: number };

/**
 * Valor fechado em cada ano ("contratos fechados e ativos" do relatorio antigo): propostas GANHAS (SIM) e ADITIVOS, no ano da data do status (o retorno do cliente); sem data do status vale o ano
 * da proposta (e conta em `semDataDoStatus`, para a tela avisar). Do primeiro ao ultimo ano que tem algo fechado, sem pular anos (ano sem nada fica com zero).
 */
export function fechadoPorAno(propostas: ReadonlyArray<PropostaLeve>): FechadoPorAno {
  const porAno = new Map<number, FechadoDoAno>();
  let semDataDoStatus = 0;
  for (const p of propostas) {
    if (p.status !== "SIM" && p.status !== "ADITIVO") continue;
    const doStatus = p.dataStatus ? Number(p.dataStatus.slice(0, 4)) : NaN;
    const ano = Number.isInteger(doStatus) && doStatus > 1900 ? doStatus : p.ano;
    if (!(ano > 0)) continue;
    if (!(Number.isInteger(doStatus) && doStatus > 1900)) semDataDoStatus++;
    const r = porAno.get(ano) ?? { ano, ganhas: { quantidade: 0, valor: 0 }, aditivos: { quantidade: 0, valor: 0 }, valor: 0 };
    const alvo = p.status === "SIM" ? r.ganhas : r.aditivos;
    alvo.quantidade += 1;
    alvo.valor += p.valor ?? 0;
    porAno.set(ano, r);
  }
  if (porAno.size === 0) return { anos: [], semDataDoStatus };
  const primeiro = Math.min(...porAno.keys());
  const ultimo = Math.max(...porAno.keys());
  const anos: FechadoDoAno[] = [];
  for (let a = primeiro; a <= ultimo; a++) {
    const r = porAno.get(a) ?? { ano: a, ganhas: { quantidade: 0, valor: 0 }, aditivos: { quantidade: 0, valor: 0 }, valor: 0 };
    anos.push({ ano: a, ganhas: { quantidade: r.ganhas.quantidade, valor: arred(r.ganhas.valor) }, aditivos: { quantidade: r.aditivos.quantidade, valor: arred(r.aditivos.valor) }, valor: arred(r.ganhas.valor + r.aditivos.valor) });
  }
  return { anos, semDataDoStatus };
}

/** Dias entre `iso` ("aaaa-mm-dd") e `hojeIso`; null se alguma das datas for invalida. Positivo = passou. */
export function diasEntre(iso: string | null, hojeIso: string): number | null {
  if (!iso) return null;
  const a = Date.parse(`${iso}T12:00:00Z`);
  const b = Date.parse(`${hojeIso}T12:00:00Z`);
  return Number.isNaN(a) || Number.isNaN(b) ? null : Math.round((b - a) / 86_400_000);
}

export type PropostaEmAberto = { id: string; numero: string; cliente: string | null; objeto: string | null; setor: string | null; valor: number | null; dataSolicitacao: string | null; dias: number | null };
export type EmAndamento = { itens: PropostaEmAberto[]; quantidade: number; valor: number; semValor: number };

/** Propostas EM ANDAMENTO de todos os anos, das mais antigas para as mais novas (quem esta ha mais tempo sem resposta vem primeiro); sem data de solicitacao vao por ultimo. */
export function propostasEmAndamento(propostas: ReadonlyArray<PropostaLeve>, hojeIso: string): EmAndamento {
  const itens: PropostaEmAberto[] = propostas
    .filter((p) => p.status === "EM ANDAMENTO")
    .map((p) => ({ id: p.id, numero: p.numero, cliente: p.cliente, objeto: p.objeto, setor: p.setor, valor: p.valor, dataSolicitacao: p.dataSolicitacao, dias: diasEntre(p.dataSolicitacao, hojeIso) }))
    .sort((a, b) => (b.dias ?? -Infinity) - (a.dias ?? -Infinity) || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }));
  return { itens, quantidade: itens.length, valor: arred(itens.reduce((s, p) => s + (p.valor ?? 0), 0)), semValor: itens.filter((p) => p.valor === null || p.valor === 0).length };
}

/** Propostas do ano (ano da proposta no modulo), das mais novas para as mais antigas pela data de solicitacao. */
export function propostasDoAno(propostas: ReadonlyArray<PropostaLeve>, ano: number): PropostaLeve[] {
  return propostas.filter((p) => p.ano === ano).sort((a, b) => (b.dataSolicitacao ?? "").localeCompare(a.dataSolicitacao ?? "") || b.numero.localeCompare(a.numero, "pt-BR", { numeric: true }));
}

/** Os `maximo` anos mais recentes que tem proposta, do mais antigo para o mais novo. */
export function comparativoPorAno(propostas: PropostaLeve[], maximo = 6): AnoComercial[] {
  const anos = anosDisponiveis(propostas).slice(0, maximo).sort((a, b) => a - b);
  return anos.map((ano) => {
    const ind = indicadoresDoAno(propostas, ano);
    const aditivo = ind.porStatus.find((s) => s.status === "ADITIVO");
    return {
      ano,
      propostas: ind.total,
      apresentado: ind.apresentadas.valor,
      ganho: ind.fechadas.valor,
      naoGanho: arred(Math.max(0, ind.apresentadas.valor - ind.fechadas.valor)),
      ganhas: ind.fechadas.quantidade,
      taxa: ind.taxaValor,
      meta: ind.meta,
      metaAtingida: ind.metaAtingida,
      aditivos: { quantidade: aditivo?.quantidade ?? 0, valor: aditivo?.valor ?? 0 },
    };
  });
}
