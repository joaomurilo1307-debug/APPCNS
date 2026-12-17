// Rateio do custo de pessoal pelo timesheet (PURO, sem banco). Pedido do Joao (16/12/2026): quem tem o timesheet APROVADO no mes tem o custo da pessoa
// (o custo todo, com as provisoes) dividido entre os centros de custo dos contratos em que lancou horas, na proporcao das horas.
//
// Regras:
// - So' "Aprovado" ratea. Aberto, pendente, reprovado ou sem lancamento: o custo fica no centro de custo de origem (o da folha, ou o da tabela do DP para PJ).
// - Horas em contrato que nao tem centro de custo proprio (ferias, ausencias, atestado...) ficam no centro de origem: a pessoa continua com essa fatia onde ja estava.
// - O total da pessoa no mes NAO muda: so' passa a ser dividido (a soma dos centros e' sempre igual ao que era, ao centavo: a divisao e' em centavos inteiros).
// - A pessoa do timesheet e a da folha/PJ sao ligadas pelo nome (sem acento e sem caixa); sem ligacao segura, nada e' movido (nunca se adivinha).

import { chavePessoa } from "../pjs/mesclar";

export const STATUS_QUE_RATEIA = "Aprovado";
export const MES_TS = /^\d{4}-(0[1-9]|1[0-2])$/;
/** Nenhuma pessoa lanca mais que isto num mes (31 dias x 24 h, em minutos): acima disso o dado esta errado. */
export const MAX_MINUTOS_NO_MES = 31 * 24 * 60;

export type HoraTs = { mes: string; chave: string; contrato: string; minutos: number };
export type StatusTs = { mes: string; chave: string; status: string };
/** Contrato do timesheet -> centro de custo no sistema. Sem centro (null/vazio) = as horas ficam no centro de origem. */
export type ContratoTs = { nome: string; codccu: string | null };

export type ParteRateio = { codccu: string; minutos: number; fracao: number };
/** Como o custo de uma pessoa num mes se divide: `partes` vao para os centros dos contratos; `fracaoOrigem` fica onde estava. */
export type PlanoRateio = { chave: string; mes: string; partes: ParteRateio[]; fracaoOrigem: number; minutosTotais: number };

export const chaveDoPlano = (chave: string, mes: string) => `${mes}|${chave}`;
/** Contrato do timesheet casado sem diferenca de acento, caixa ou espaco. */
export const chaveContrato = (nome: string) => chavePessoa(nome);

/** Planos de rateio (pessoa x mes) a partir das horas, do status do timesheet e do mapa contrato -> centro de custo. So' entra quem esta Aprovado e tem hora em contrato com centro. */
export function montarPlanos(horas: ReadonlyArray<HoraTs>, status: ReadonlyArray<StatusTs>, contratos: ReadonlyArray<ContratoTs>): Map<string, PlanoRateio> {
  const centroDoContrato = new Map<string, string>();
  for (const c of contratos) {
    const ccu = (c.codccu ?? "").trim();
    if (ccu) centroDoContrato.set(chaveContrato(c.nome), ccu);
  }
  const aprovados = new Set<string>();
  for (const s of status) if (s.status === STATUS_QUE_RATEIA) aprovados.add(chaveDoPlano(s.chave, s.mes));

  const acumulado = new Map<string, { chave: string; mes: string; total: number; porCentro: Map<string, number> }>();
  for (const h of horas) {
    if (!(h.minutos > 0)) continue;
    const k = chaveDoPlano(h.chave, h.mes);
    if (!aprovados.has(k)) continue;
    const acc = acumulado.get(k) ?? { chave: h.chave, mes: h.mes, total: 0, porCentro: new Map<string, number>() };
    acc.total += h.minutos;
    const ccu = centroDoContrato.get(chaveContrato(h.contrato));
    if (ccu) acc.porCentro.set(ccu, (acc.porCentro.get(ccu) ?? 0) + h.minutos);
    acumulado.set(k, acc);
  }

  const planos = new Map<string, PlanoRateio>();
  for (const [k, acc] of acumulado) {
    if (acc.porCentro.size === 0 || acc.total <= 0) continue;
    const partes: ParteRateio[] = Array.from(acc.porCentro.entries())
      .sort((a, b) => a[0].localeCompare(b[0], "pt-BR", { numeric: true }))
      .map(([codccu, minutos]) => ({ codccu, minutos, fracao: minutos / acc.total }));
    const mapeados = partes.reduce((s, p) => s + p.minutos, 0);
    planos.set(k, { chave: acc.chave, mes: acc.mes, partes, fracaoOrigem: (acc.total - mapeados) / acc.total, minutosTotais: acc.total });
  }
  return planos;
}

// ---------------------------------------------------------------- ligacao das pessoas (timesheet -> folha / PJ)

const PEDACOS = (chave: string) => chave.split(" ").filter(Boolean);
/** Caractere de substituicao (U+FFFD): onde o acento se perdeu na leitura do nome. */
const SUBSTITUTO = "�";

/** Dois pedacos de nome iguais; o caractere de substituicao (acento perdido na leitura do Senior) vale por 0 a 2 letras. */
function pedacoIgual(a: string, b: string): boolean {
  if (a === b) return true;
  const [com, sem] = a.includes(SUBSTITUTO) ? [a, b] : b.includes(SUBSTITUTO) ? [b, a] : ["", ""];
  if (!com) return false;
  const molde = com.split(SUBSTITUTO).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".{0,2}");
  return new RegExp(`^${molde}$`).test(sem);
}

/**
 * Liga cada nome do timesheet ao nome da folha/PJ: igual (sem acento e caixa) ou, se nao houver igual, o UNICO nome com o mesmo primeiro e o mesmo ultimo nome em que todos os
 * nomes de um lado estao no outro ("Fulana de Tal" x "FULANA MARIA DE TAL"). Ambiguo ou sem candidato: fica sem ligacao e nada e' movido.
 * Devolve timesheet -> custo e a lista das ligacoes feitas por aproximacao (para conferir).
 */
export function ligarChaves(chavesTs: Iterable<string>, chavesCusto: Iterable<string>): { ligacoes: Map<string, string>; aproximadas: { timesheet: string; custo: string }[] } {
  const custo = Array.from(new Set(chavesCusto));
  const existe = new Set(custo);
  const pedacosDoCusto = custo.map((c) => ({ c, p: PEDACOS(c) }));
  const ligacoes = new Map<string, string>();
  const aproximadas: { timesheet: string; custo: string }[] = [];
  for (const k of new Set(chavesTs)) {
    if (existe.has(k)) {
      ligacoes.set(k, k);
      continue;
    }
    const t = PEDACOS(k);
    if (t.length < 2) continue;
    const candidatos = pedacosDoCusto.filter(({ p }) => {
      if (p.length < 2) return false;
      if (!pedacoIgual(p[0], t[0]) || !pedacoIgual(p[p.length - 1], t[t.length - 1])) return false;
      const [curto, longo] = t.length <= p.length ? [t, p] : [p, t];
      return curto.every((x) => longo.some((y) => pedacoIgual(x, y)));
    });
    if (candidatos.length === 1) {
      ligacoes.set(k, candidatos[0].c);
      aproximadas.push({ timesheet: k, custo: candidatos[0].c });
    }
  }
  return { ligacoes, aproximadas };
}

/** Passa os planos da chave do timesheet para a chave da folha/PJ. Duas pessoas do timesheet na mesma pessoa da folha no mesmo mes: fica a primeira e conta como conflito. */
export function religarPlanos(planos: ReadonlyMap<string, PlanoRateio>, ligacoes: ReadonlyMap<string, string>): { planos: Map<string, PlanoRateio>; conflitos: number } {
  const saida = new Map<string, PlanoRateio>();
  let conflitos = 0;
  for (const p of planos.values()) {
    const chaveCusto = ligacoes.get(p.chave);
    if (!chaveCusto) continue;
    const k = chaveDoPlano(chaveCusto, p.mes);
    if (saida.has(k)) {
      conflitos++;
      continue;
    }
    saida.set(k, { ...p, chave: chaveCusto });
  }
  return { planos: saida, conflitos };
}

// ---------------------------------------------------------------- aplicar o plano as linhas de custo

// ---- dividir o dinheiro em centavos inteiros (ratear nao muda o total, nem por um centavo)

/** Abaixo disto uma cota e' tratada como inteira (ruido do ponto flutuante: as cotas de verdade diferem de um inteiro por muito mais que isso). */
const EPS_CENTAVO = 1e-6;

/**
 * Divide `total` (centavos INTEIROS; pode ser negativo) entre partes, cada uma com a sua cota ideal (em centavos, com fracao). Cada parte leva o piso da sua cota e os centavos que
 * sobram vao, um a um, para as maiores sobras (empate: quem vem primeiro). A soma do resultado e' SEMPRE exatamente `total`: dividir nao cria nem perde um centavo.
 */
export function repartirCentavos(total: number, cotas: ReadonlyArray<number>): number[] {
  const n = cotas.length;
  if (n === 0) return [];
  const pisos = cotas.map((c) => Math.floor(c + EPS_CENTAVO));
  const sobras = cotas.map((c, i) => Math.round(Math.max(0, c - pisos[i]) * 1e6));
  let resta = total - pisos.reduce((s, p) => s + p, 0);
  const base = Math.floor(resta / n); // 0 quando as cotas fecham no total (o normal); so' corrige cotas que nao fecham
  resta -= base * n;
  const ordem = cotas.map((_, i) => i).sort((a, b) => sobras[b] - sobras[a] || a - b);
  const saida = pisos.map((p) => p + base);
  for (let k = 0; k < resta; k++) saida[ordem[k]] += 1;
  return saida;
}

export type OpcoesRateio<T> = {
  /** Chave da pessoa (chavePessoa do nome). */
  chave: (l: T) => string;
  /** aaaa-mm */
  mes: (l: T) => string;
  codccu: (l: T) => string;
  /** O que pesa no custo da linha (total da folha com pro-labore; valor do PJ): so' para saber a parcela de cada centro. */
  peso: (l: T) => number;
  comCentro: (l: T, codccu: string) => T;
  /** Os valores da linha que se dividem, em CENTAVOS INTEIROS e sempre na mesma ordem (ex.: cada componente da folha; o valor do PJ). */
  emCentavos: (l: T) => number[];
  /** A linha com esses valores (centavos inteiros, na ordem de `emCentavos`). O que deriva deles (como o total da folha) e' refeito aqui. */
  deCentavos: (l: T, centavos: number[]) => T;
};
/** Uma fatia do custo da pessoa: o centro, a linha que serve de base (atributos) e a cota ideal de cada valor, em centavos. */
type FatiaRateio<T> = { codccu: string; base: T; cotas: number[] };
/** `pct` = parcela do custo da pessoa neste centro no mes (0 a 1); null = linha que nao foi rateada. */
export type LinhaRateada<T> = { linha: T; pct: number | null };
/** `porMes`: quantas pessoas foram divididas em cada mes e quanto custo (soma dos pesos) passou pela divisao. */
export type ResultadoRateio<T> = { linhas: LinhaRateada<T>[]; pessoasRateadas: number; porMes: { mes: string; pessoas: number; peso: number }[] };

/**
 * Aplica os planos. Pessoa sem plano passa igual. Pessoa com plano: tudo o que ela tem no mes (em qualquer centro de origem) e' somado e dividido -
 * as partes vao para os centros dos contratos e a fatia sem contrato fica em cada centro de origem, na proporcao de antes.
 * O dinheiro e' dividido em CENTAVOS INTEIROS (maior resto, `repartirCentavos`), valor a valor: a soma dos centros e' EXATAMENTE a de antes, ao centavo, em qualquer tela que some.
 * Linhas da mesma pessoa no mesmo centro se juntam numa so'. Sem custo na pessoa (peso <= 0), nada e' dividido.
 */
export function ratearLinhas<T>(linhas: ReadonlyArray<T>, planos: ReadonlyMap<string, PlanoRateio>, o: OpcoesRateio<T>): ResultadoRateio<T> {
  const grupos = new Map<string, T[]>();
  for (const l of linhas) {
    const k = chaveDoPlano(o.chave(l), o.mes(l));
    const g = grupos.get(k);
    if (g) g.push(l);
    else grupos.set(k, [l]);
  }
  const saida: LinhaRateada<T>[] = [];
  const meses = new Map<string, { pessoas: number; peso: number }>();
  let pessoasRateadas = 0;
  for (const [k, g] of grupos) {
    const plano = planos.get(k);
    const pesoTotal = g.reduce((s, l) => s + o.peso(l), 0);
    if (!plano || !(pesoTotal > 0)) {
      for (const l of g) saida.push({ linha: l, pct: null });
      continue;
    }
    pessoasRateadas++;
    const acum = meses.get(plano.mes) ?? { pessoas: 0, peso: 0 };
    acum.pessoas++;
    acum.peso += pesoTotal;
    meses.set(plano.mes, acum);

    // fatias: a que fica em cada centro de origem (na proporcao de antes) e uma por centro de contrato; a ordem fixa desempata os centavos
    const origem = g.map((l) => o.emCentavos(l));
    const totais = origem[0].map((_, c) => origem.reduce((s, v) => s + v[c], 0));
    const fatias: FatiaRateio<T>[] = [];
    if (plano.fracaoOrigem > 0) g.forEach((l, i) => fatias.push({ codccu: o.codccu(l), base: l, cotas: origem[i].map((v) => v * plano.fracaoOrigem) }));
    for (const p of plano.partes) fatias.push({ codccu: p.codccu, base: o.comCentro(g[0], p.codccu), cotas: totais.map((t) => t * p.fracao) });

    // cada valor e' dividido em centavos inteiros (maior resto): a soma das fatias e' EXATAMENTE a de antes, valor a valor
    const centavos = fatias.map(() => new Array<number>(totais.length).fill(0));
    totais.forEach((t, c) => repartirCentavos(t, fatias.map((f) => f.cotas[c])).forEach((v, i) => { centavos[i][c] = v; }));

    const porCentro = new Map<string, { base: T; centavos: number[] }>();
    fatias.forEach((f, i) => {
      const ja = porCentro.get(f.codccu);
      if (ja) ja.centavos = ja.centavos.map((v, c) => v + centavos[i][c]);
      else porCentro.set(f.codccu, { base: f.base, centavos: centavos[i] });
    });
    for (const [, x] of porCentro) {
      const linha = o.deCentavos(x.base, x.centavos);
      saida.push({ linha, pct: o.peso(linha) / pesoTotal });
    }
  }
  return { linhas: saida, pessoasRateadas, porMes: Array.from(meses.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([mes, v]) => ({ mes, pessoas: v.pessoas, peso: v.peso })) };
}
