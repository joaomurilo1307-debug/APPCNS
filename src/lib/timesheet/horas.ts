// Horas do timesheet na conferencia do rateio (PURO, so' leitura). A conferencia mostrava, por pessoa, so' o valor e a parcela de cada centro; aqui se junta a esses numeros as HORAS que
// geraram a divisao: as horas aprovadas da pessoa no mes, as de cada centro e as sem centro de custo (ferias, atestado, atividade sem contrato), que ficam no centro onde o custo ja estava.
// A conta e' a do rateio (src/lib/timesheet/rateio.ts): parcela do centro = horas do centro / horas aprovadas. O VALOR de cada centro nao e' refeito aqui: vem da divisao em centavos
// inteiros e so' e' mostrado. Todas as horas sao minutos inteiros e somam o total da pessoa, ao minuto.

import { chavePessoa } from "../pjs/mesclar";
import type { PessoaConferida } from "./conferencia";
import { chaveDoPlano, repartirCentavos, type PlanoRateio } from "./rateio";

export type ParteComHoras = PessoaConferida["partes"][number] & {
  /** Horas do centro, em minutos: as lancadas nos contratos dele + as sem centro de custo que ficaram nele (so' no centro onde a pessoa ja estava). */
  minutos: number;
  /** So' as horas sem centro de custo que ficaram neste centro, em minutos (0 na maioria). */
  minutosSemCentro: number;
  /** Parcela das horas deste centro (minutos / horas aprovadas, de 0 a 1). Sem horas conhecidas, a parcela do valor. */
  pctHoras: number;
};

export type PessoaComHoras = Omit<PessoaConferida, "partes"> & {
  /** Horas aprovadas da pessoa no mes, em minutos. null = o plano da pessoa nao foi achado (nao deveria acontecer: so' se divide quem tem plano). */
  minutos: number | null;
  /** Horas sem centro de custo, em minutos: ficam no centro de origem. */
  minutosSemCentro: number;
  partes: ParteComHoras[];
};

/** Minutos em horas: 9600 -> "160h"; 10110 -> "168h30"; 3210 horas -> "3.210h". */
export function horasTexto(minutos: number): string {
  const m = Math.max(0, Math.round(minutos));
  const h = Math.floor(m / 60);
  const r = m % 60;
  return `${h.toLocaleString("pt-BR")}h${r ? String(r).padStart(2, "0") : ""}`;
}

/**
 * Junta as horas do plano a cada pessoa da conferencia. As horas sem centro de custo ficam nos centros de origem na proporcao do custo que cada um tinha (como o rateio faz com o
 * valor), em minutos inteiros: a soma das partes e' sempre o total de horas aprovadas.
 */
export function juntarHoras(pessoas: ReadonlyArray<PessoaConferida>, planos: ReadonlyMap<string, PlanoRateio>): PessoaComHoras[] {
  return pessoas.map((p): PessoaComHoras => {
    const plano = planos.get(chaveDoPlano(chavePessoa(p.nome), p.mes));
    if (!plano || !(plano.minutosTotais > 0)) {
      return { ...p, minutos: null, minutosSemCentro: 0, partes: p.partes.map((x) => ({ ...x, minutos: 0, minutosSemCentro: 0, pctHoras: x.pct })) };
    }
    const total = plano.minutosTotais;
    const lancados = new Map<string, number>();
    for (const x of plano.partes) lancados.set(x.codccu, (lancados.get(x.codccu) ?? 0) + x.minutos);
    const mapeados = Array.from(lancados.values()).reduce((s, v) => s + v, 0);
    const semCentro = Math.max(0, total - mapeados);

    const retidos = new Map<string, number>();
    if (semCentro > 0 && p.origem.length > 0) {
      const custo = p.origem.reduce((s, o) => s + o.valor, 0);
      const cotas = p.origem.map((o) => (custo > 0 ? (semCentro * o.valor) / custo : semCentro / p.origem.length));
      repartirCentavos(semCentro, cotas).forEach((m, i) => retidos.set(p.origem[i].codccu, (retidos.get(p.origem[i].codccu) ?? 0) + m));
    }

    const partes = p.partes.map((x): ParteComHoras => {
      const sem = retidos.get(x.codccu) ?? 0;
      const minutos = (lancados.get(x.codccu) ?? 0) + sem;
      return { ...x, minutos, minutosSemCentro: sem, pctHoras: minutos / total };
    });
    return { ...p, minutos: total, minutosSemCentro: semCentro, partes };
  });
}

/** As partes somam as horas aprovadas da pessoa, ao minuto. Sem horas conhecidas nao ha o que conferir (true). */
export function horasFecham(p: PessoaComHoras): boolean {
  return p.minutos === null || p.partes.reduce((s, x) => s + x.minutos, 0) === p.minutos;
}

export type HorasDoMes = {
  mes: string;
  /** Horas aprovadas das pessoas divididas no mes (minutos). */
  minutos: number;
  /** Delas, as lancadas em contratos com centro de custo (entram no rateio). */
  minutosEmContratos: number;
  /** E as sem centro de custo (ficam no centro de origem). */
  minutosSemCentro: number;
};

/** Horas do mes. Cada pessoa conta uma vez, mesmo com CLT e PJ no mesmo mes (o plano de horas e' o mesmo). */
export function horasPorMes(pessoas: ReadonlyArray<PessoaComHoras>): HorasDoMes[] {
  const vistos = new Set<string>();
  const meses = new Map<string, HorasDoMes>();
  for (const p of pessoas) {
    if (p.minutos === null) continue;
    const k = `${p.mes}|${chavePessoa(p.nome)}`;
    if (vistos.has(k)) continue;
    vistos.add(k);
    const m = meses.get(p.mes) ?? { mes: p.mes, minutos: 0, minutosEmContratos: 0, minutosSemCentro: 0 };
    m.minutos += p.minutos;
    m.minutosSemCentro += p.minutosSemCentro;
    m.minutosEmContratos += p.minutos - p.minutosSemCentro;
    meses.set(p.mes, m);
  }
  return Array.from(meses.values()).sort((a, b) => a.mes.localeCompare(b.mes));
}

export type QuemMovimentou = {
  /** Pessoas que tiveram custo SAINDO do centro no mes. */
  pessoasSairam: number;
  /** Pessoas que tiveram custo ENTRANDO no centro no mes. */
  pessoasEntraram: number;
  /** Horas lancadas no centro (minutos) pelas pessoas que tiveram custo entrando. */
  minutosEntraram: number;
};

/**
 * Por mes e centro ("aaaa-mm|codccu"): quantas pessoas enviaram e quantas receberam custo e as horas das que receberam. So' contagens e horas, sem nome.
 * Mesma regra do "enviou e recebeu": o saldo da pessoa no centro (depois menos antes) decide se ela enviou ou recebeu.
 */
export function quemMovimentou(pessoas: ReadonlyArray<PessoaComHoras>): Map<string, QuemMovimentou> {
  const centavos = (v: number) => Math.round(v * 100);
  const acc = new Map<string, { sairam: Set<string>; entraram: Map<string, number> }>();
  for (const p of pessoas) {
    const quem = chavePessoa(p.nome);
    const antes = new Map<string, number>();
    for (const o of p.origem) antes.set(o.codccu, (antes.get(o.codccu) ?? 0) + centavos(o.valor));
    const depois = new Map<string, number>();
    const lancadas = new Map<string, number>();
    for (const x of p.partes) {
      depois.set(x.codccu, (depois.get(x.codccu) ?? 0) + centavos(x.valor));
      lancadas.set(x.codccu, (lancadas.get(x.codccu) ?? 0) + x.minutos - x.minutosSemCentro);
    }
    const centros = new Set<string>(Array.from(antes.keys()).concat(Array.from(depois.keys())));
    centros.forEach((cc) => {
      const delta = (depois.get(cc) ?? 0) - (antes.get(cc) ?? 0);
      if (delta === 0) return;
      const k = `${p.mes}|${cc}`;
      const a = acc.get(k) ?? { sairam: new Set<string>(), entraram: new Map<string, number>() };
      if (delta < 0) a.sairam.add(quem);
      else a.entraram.set(quem, Math.max(a.entraram.get(quem) ?? 0, lancadas.get(cc) ?? 0));
      acc.set(k, a);
    });
  }
  const saida = new Map<string, QuemMovimentou>();
  acc.forEach((a, k) => saida.set(k, { pessoasSairam: a.sairam.size, pessoasEntraram: a.entraram.size, minutosEntraram: Array.from(a.entraram.values()).reduce((s, v) => s + v, 0) }));
  return saida;
}
