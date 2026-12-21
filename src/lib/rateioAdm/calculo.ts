// Rateio do custo de pessoal ADM pelos contratos (PURO: so' calculo, sem banco). Pedido do Joao (16/12/2026).
//
// O QUE SE DIVIDE: o custo de pessoal que fica nos nucleos ADM depois do timesheet (CLT e PJ que NAO fazem timesheet; quem faz ja foi dividido pelas horas, em src/lib/timesheet).
// COMO SE DIVIDE: mes a mes, entre os contratos, pelo peso de cada um:
//   peso = 60% x (pessoas do contrato / pessoas de todos os contratos) + 40% x (faturamento bruto do contrato / faturamento bruto de todos os contratos)
//   Exemplo: contrato com 20% das pessoas e 10% do faturamento = 0,6 x 20% + 0,4 x 10% = 16% do custo do mes.
// Os dois totais (pessoas e faturamento) sao os dos contratos que recebem, para os pesos fecharem em 100%: o custo todo e' distribuido.
// O TOTAL NUNCA MUDA: a divisao e' em centavos inteiros (maior resto, `repartirCentavos`), por grupo (folha, provisoes, pro-labore, PJ); a soma dos contratos e' exatamente
// o custo dos nucleos ADM, ao centavo.
// Sem faturamento (ou sem pessoas) em todos os contratos no mes, a divisao usa so' a outra parcela e avisa; sem nenhuma das duas, nada e' dividido (o custo fica nos nucleos).
// MES EM ABERTO (17/12/2026, pedido do Joao): o faturamento do mes ainda esta sendo lancado e, incompleto, faz o contrato que ja faturou ficar com parte grande demais. No mes aberto
// a parcela do faturamento usa a proporcao do ultimo mes FECHADO; a das pessoas continua sendo a do proprio mes. Fechado o mes, vale o faturamento dele. Ver `mesesAbertos`.

import { COMPONENTES, type Componentes } from "../custoPessoal/componentes";
import { repartirCentavos } from "../timesheet/rateio";

/** Peso da parcela de pessoas (o do faturamento e' o que falta para 100%). */
export const PESO_PESSOAS_PADRAO = 0.6;

export type GrupoRateio = "folha" | "provisoes" | "prolabore" | "pj";
export const GRUPOS_RATEIO: ReadonlyArray<{ id: GrupoRateio; rotulo: string }> = [
  { id: "folha", rotulo: "Folha" },
  { id: "provisoes", rotulo: "Provisões" },
  { id: "prolabore", rotulo: "Pró-labore" },
  { id: "pj", rotulo: "PJ" },
];
const IDS_GRUPO: ReadonlyArray<GrupoRateio> = GRUPOS_RATEIO.map((g) => g.id);

/** Valor por grupo de custo, em CENTAVOS INTEIROS. */
export type ValoresPorGrupo = Record<GrupoRateio, number>;
export const gruposZerados = (): ValoresPorGrupo => ({ folha: 0, provisoes: 0, prolabore: 0, pj: 0 });
export const somaDosGrupos = (v: ValoresPorGrupo): number => IDS_GRUPO.reduce((s, g) => s + v[g], 0);

/** Os centavos de uma linha da folha CLT por grupo (cada componente em centavos inteiros; os valores gravados ja sao centavos exatos). */
export function centavosDaFolha(l: Componentes): ValoresPorGrupo {
  const v = gruposZerados();
  for (const c of COMPONENTES) v[c.grupo] += Math.round(l[c.id] * 100);
  return v;
}

// ---------------------------------------------------------------- um mes: pesos e divisao em centavos

/** O que cada contrato tem no mes: pessoas (equivalentes de tempo integral, da folha CLT) e faturamento bruto (R$). */
export type BaseContrato = { codccu: string; pessoas: number; faturamento: number };

export type ContratoRateado = {
  codccu: string;
  pessoas: number;
  /** Parcela (0 a 1) das pessoas de todos os contratos. */
  pctPessoas: number;
  faturamento: number;
  /** Parcela (0 a 1) do faturamento bruto de todos os contratos. */
  pctFaturamento: number;
  /** Peso final (0 a 1): a media ponderada das duas parcelas. */
  peso: number;
  /** O que o contrato recebe, por grupo, em centavos inteiros. */
  centavos: ValoresPorGrupo;
  totalCentavos: number;
};

export type ResultadoRateioAdm = {
  /** Os pesos que valeram: os pedidos ou, se faltou pessoas ou faturamento no mes, so' o que existe. */
  pesosUsados: { pessoas: number; faturamento: number };
  /** Os totais dos contratos (a base das parcelas). */
  totais: { pessoas: number; faturamento: number };
  contratos: ContratoRateado[];
  /** O que foi distribuido, por grupo, em centavos. */
  distribuido: ValoresPorGrupo;
  /** Centavos que ficaram sem destino (so' diferente de zero quando nenhum contrato pode receber). */
  naoDistribuido: number;
  aviso: string | null;
};

/**
 * Divide `pool` (centavos inteiros por grupo) entre os contratos de `base`. `pesoPessoas` (0 a 1) e' o peso da parcela de pessoas; o do faturamento e' 1 - isso.
 * Contrato sem pessoas e sem faturamento fica de fora. Valor negativo de pessoas ou faturamento conta como zero. Centro repetido na base se soma.
 */
export function ratearAdm(pool: ValoresPorGrupo, base: ReadonlyArray<BaseContrato>, pesoPessoas: number = PESO_PESSOAS_PADRAO): ResultadoRateioAdm {
  const pedido = Number.isFinite(pesoPessoas) ? Math.min(1, Math.max(0, pesoPessoas)) : PESO_PESSOAS_PADRAO;
  const porCentro = new Map<string, { pessoas: number; faturamento: number }>();
  for (const b of base) {
    const a = porCentro.get(b.codccu) ?? { pessoas: 0, faturamento: 0 };
    a.pessoas += b.pessoas > 0 ? b.pessoas : 0;
    a.faturamento += b.faturamento > 0 ? b.faturamento : 0;
    porCentro.set(b.codccu, a);
  }
  const itens = Array.from(porCentro.entries())
    .filter(([, v]) => v.pessoas > 0 || v.faturamento > 0)
    .sort((a, b) => a[0].localeCompare(b[0], "pt-BR", { numeric: true })) // ordem fixa: e' ela que desempata os centavos
    .map(([codccu, v]) => ({ codccu, pessoas: v.pessoas, faturamento: v.faturamento }));
  const totalPessoas = itens.reduce((s, b) => s + b.pessoas, 0);
  const totalFaturamento = itens.reduce((s, b) => s + b.faturamento, 0);
  const temPessoas = totalPessoas > 0;
  const temFaturamento = totalFaturamento > 0;

  // sem uma das parcelas em todos os contratos, a divisao usa so' a outra (senao parte do custo ficaria sem destino)
  let wp = pedido;
  let wf = 1 - pedido;
  if (!temPessoas) {
    wp = 0;
    wf = temFaturamento ? 1 : 0;
  }
  if (!temFaturamento) {
    wf = 0;
    wp = temPessoas ? 1 : 0;
  }
  let aviso: string | null = null;
  if (!temPessoas && !temFaturamento) aviso = "Nenhum contrato tem pessoas na folha nem faturamento neste mês: nada foi dividido (o custo fica nos núcleos ADM).";
  else if (!temFaturamento && pedido < 1) aviso = "Nenhum contrato faturou neste mês: a divisão usou só o número de pessoas.";
  else if (!temPessoas && pedido > 0) aviso = "Nenhum contrato tem pessoas na folha neste mês: a divisão usou só o faturamento.";

  const contratos: ContratoRateado[] = itens.map((b) => {
    const pctPessoas = temPessoas ? b.pessoas / totalPessoas : 0;
    const pctFaturamento = temFaturamento ? b.faturamento / totalFaturamento : 0;
    return { codccu: b.codccu, pessoas: b.pessoas, pctPessoas, faturamento: b.faturamento, pctFaturamento, peso: wp * pctPessoas + wf * pctFaturamento, centavos: gruposZerados(), totalCentavos: 0 };
  });
  const destinos = contratos.filter((c) => c.peso > 0);
  const distribuido = gruposZerados();
  if (destinos.length > 0) {
    for (const g of IDS_GRUPO) {
      const total = Math.round(pool[g]);
      const partes = repartirCentavos(total, destinos.map((d) => total * d.peso));
      destinos.forEach((d, i) => {
        d.centavos[g] = partes[i];
        distribuido[g] += partes[i];
      });
    }
    for (const d of destinos) d.totalCentavos = somaDosGrupos(d.centavos);
  }
  const poolTotal = IDS_GRUPO.reduce((s, g) => s + Math.round(pool[g]), 0);
  return { pesosUsados: { pessoas: wp, faturamento: wf }, totais: { pessoas: totalPessoas, faturamento: totalFaturamento }, contratos, distribuido, naoDistribuido: poolTotal - somaDosGrupos(distribuido), aviso };
}

// ---------------------------------------------------------------- todos os meses: do custo ja dividido pelo timesheet ao resultado da tela

export type CentroDaFicha = { nome: string; tipo: "CONTRATO" | "ADMINISTRATIVO" };

export type EntradaRateioAdm = {
  /** aaaa-mm, em ordem. */
  meses: ReadonlyArray<string>;
  /** Folha CLT JA dividida pelo timesheet (`pct` = parcela da pessoa no centro; null = linha inteira). */
  clt: ReadonlyArray<{ linha: Componentes & { codccu: string; mes: string }; pct: number | null }>;
  /** PJ da sede (DP) ja dividido pelo timesheet. */
  pj: ReadonlyArray<{ linha: { codccu: string; mes: string; valor: number }; pct: number | null }>;
  /** Os nucleos ADM de onde sai o custo: codccu -> nome. */
  origens: ReadonlyMap<string, string>;
  /** Ficha de cada centro de custo. Centro administrativo fora dos nucleos nao recebe nem entra na base (fica onde esta). */
  centros: ReadonlyMap<string, CentroDaFicha>;
  /** Faturamento bruto de cada centro, mes a mes (alinhado a `meses`). */
  faturamento: ReadonlyMap<string, ReadonlyArray<number>>;
  pesoPessoas?: number;
  /**
   * Meses ainda EM ABERTO (depois do ultimo mes fechado): o faturamento deles ainda esta sendo lancado e, incompleto, faria o contrato que ja faturou receber mais do que deve.
   * Neles a parcela do faturamento usa a proporcao do ULTIMO MES FECHADO; a parcela das pessoas continua sendo a do proprio mes. Sem mes anterior fechado (ou sem faturamento nele)
   * o mes usa o proprio faturamento.
   */
  mesesAbertos?: ReadonlyArray<string>;
};

export type OrigemDoRateio = { codccu: string; nome: string; folha: number; provisoes: number; prolabore: number; pj: number; total: number };
export type ContratoDoRateio = {
  codccu: string;
  nome: string;
  pessoas: number;
  pctPessoas: number;
  faturamento: number;
  pctFaturamento: number;
  peso: number;
  folha: number;
  provisoes: number;
  prolabore: number;
  pj: number;
  /** O que o contrato recebe no mes (R$). */
  valor: number;
};
export type MesDoRateioAdm = {
  mes: string;
  /** O custo que sai dos nucleos ADM no mes (R$). */
  pool: { folha: number; provisoes: number; prolabore: number; pj: number; total: number };
  origens: OrigemDoRateio[];
  totais: { pessoas: number; faturamento: number };
  pesosUsados: { pessoas: number; faturamento: number };
  contratos: ContratoDoRateio[];
  /** Soma do que os contratos recebem (R$). */
  distribuido: number;
  /** Custo dos nucleos menos o distribuido (R$): tem que ser 0,00. */
  diferenca: number;
  /** Centros administrativos fora dos nucleos com custo de pessoal no mes: ficam onde estao. */
  foraDoRateio: { codccu: string; nome: string; total: number }[];
  aviso: string | null;
  /** Mes aberto: o mes (fechado) de onde veio a proporcao do faturamento. null = o faturamento e' o do proprio mes. */
  faturamentoDe: string | null;
};

const porCodigo = (a: string, b: string) => a.localeCompare(b, "pt-BR", { numeric: true });

/** O rateio ADM de cada mes com custo de pessoal, a partir da folha e do PJ ja divididos pelo timesheet. */
export function montarRateioAdm(e: EntradaRateioAdm): MesDoRateioAdm[] {
  const ehOrigem = (cc: string) => e.origens.has(cc);
  const ehContrato = (cc: string) => !ehOrigem(cc) && e.centros.get(cc)?.tipo !== "ADMINISTRATIVO";
  const nomeDe = (cc: string) => e.origens.get(cc) ?? e.centros.get(cc)?.nome ?? `CCU ${cc}`;

  type DoMes = { origens: Map<string, ValoresPorGrupo>; pessoas: Map<string, number>; fora: Map<string, number>; temFolha: boolean };
  const porMes = new Map<string, DoMes>(e.meses.map((m): [string, DoMes] => [m, { origens: new Map(), pessoas: new Map(), fora: new Map(), temFolha: false }]));
  const somarNaOrigem = (a: DoMes, cc: string, v: ValoresPorGrupo) => {
    const atual = a.origens.get(cc) ?? gruposZerados();
    for (const g of IDS_GRUPO) atual[g] += v[g];
    a.origens.set(cc, atual);
  };
  const somarFora = (a: DoMes, cc: string, centavos: number) => {
    a.fora.set(cc, (a.fora.get(cc) ?? 0) + centavos);
  };

  for (const r of e.clt) {
    const a = porMes.get(r.linha.mes);
    if (!a) continue;
    a.temFolha = true;
    const cc = r.linha.codccu;
    if (ehOrigem(cc)) somarNaOrigem(a, cc, centavosDaFolha(r.linha));
    else if (ehContrato(cc)) a.pessoas.set(cc, (a.pessoas.get(cc) ?? 0) + (r.pct ?? 1));
    else somarFora(a, cc, somaDosGrupos(centavosDaFolha(r.linha)));
  }
  for (const r of e.pj) {
    const a = porMes.get(r.linha.mes);
    if (!a) continue;
    const cc = r.linha.codccu;
    const centavos = Math.round(r.linha.valor * 100);
    if (ehOrigem(cc)) somarNaOrigem(a, cc, { ...gruposZerados(), pj: centavos });
    else if (!ehContrato(cc)) somarFora(a, cc, centavos);
  }

  // mes aberto: o faturamento de referencia e' o do ultimo mes anterior que nao esta aberto e tem faturamento nos contratos (senao, o proprio mes)
  const abertos = new Set<string>(e.mesesAbertos ?? []);
  const faturamentoDosContratos = (j: number) => {
    let total = 0;
    e.faturamento.forEach((serie, cc) => {
      if (ehContrato(cc)) total += Math.max(0, serie[j] ?? 0);
    });
    return total;
  };
  const indiceDoFaturamento = (i: number): number => {
    if (!abertos.has(e.meses[i])) return i;
    for (let j = i - 1; j >= 0; j--) if (!abertos.has(e.meses[j]) && faturamentoDosContratos(j) > 0) return j;
    return i;
  };

  const reais = (centavos: number) => centavos / 100;
  const saida: MesDoRateioAdm[] = [];
  e.meses.forEach((mes, i) => {
    const a = porMes.get(mes)!;
    const pool = gruposZerados();
    for (const v of Array.from(a.origens.values())) for (const g of IDS_GRUPO) pool[g] += v[g];
    if (!a.temFolha && somaDosGrupos(pool) === 0) return; // mes sem folha: nada a dividir

    const j = indiceDoFaturamento(i);
    const codigos = new Set<string>(Array.from(a.pessoas.keys()));
    e.faturamento.forEach((serie, cc) => {
      if (ehContrato(cc) && (serie[j] ?? 0) > 0) codigos.add(cc);
    });
    const base: BaseContrato[] = Array.from(codigos).map((cc) => ({ codccu: cc, pessoas: a.pessoas.get(cc) ?? 0, faturamento: e.faturamento.get(cc)?.[j] ?? 0 }));
    const r = ratearAdm(pool, base, e.pesoPessoas);

    const origens: OrigemDoRateio[] = Array.from(a.origens.entries())
      .map(([cc, v]) => ({ codccu: cc, nome: nomeDe(cc), folha: reais(v.folha), provisoes: reais(v.provisoes), prolabore: reais(v.prolabore), pj: reais(v.pj), total: reais(somaDosGrupos(v)) }))
      .filter((o) => o.total !== 0)
      .sort((x, y) => y.total - x.total || porCodigo(x.codccu, y.codccu));
    const contratos: ContratoDoRateio[] = r.contratos
      .map((c) => ({
        codccu: c.codccu, nome: nomeDe(c.codccu), pessoas: c.pessoas, pctPessoas: c.pctPessoas, faturamento: c.faturamento, pctFaturamento: c.pctFaturamento, peso: c.peso,
        folha: reais(c.centavos.folha), provisoes: reais(c.centavos.provisoes), prolabore: reais(c.centavos.prolabore), pj: reais(c.centavos.pj), valor: reais(c.totalCentavos),
      }))
      .sort((x, y) => y.valor - x.valor || porCodigo(x.codccu, y.codccu));
    const foraDoRateio = Array.from(a.fora.entries())
      .map(([cc, c]) => ({ codccu: cc, nome: nomeDe(cc), total: reais(c) }))
      .filter((f) => f.total !== 0)
      .sort((x, y) => y.total - x.total || porCodigo(x.codccu, y.codccu));
    saida.push({
      mes,
      pool: { folha: reais(pool.folha), provisoes: reais(pool.provisoes), prolabore: reais(pool.prolabore), pj: reais(pool.pj), total: reais(somaDosGrupos(pool)) },
      origens,
      totais: r.totais,
      pesosUsados: r.pesosUsados,
      contratos,
      distribuido: reais(somaDosGrupos(r.distribuido)),
      diferenca: reais(r.naoDistribuido),
      foraDoRateio,
      aviso: r.aviso,
      faturamentoDe: j === i ? null : e.meses[j],
    });
  });
  return saida;
}

// ---------------------------------------------------------------- do rateio as telas que somam o custo por centro (Resultado Operacional)

/** Um movimento de custo de pessoal de um centro em um mes (R$): negativo = o custo SAI do centro (nucleo ADM); positivo = ENTRA no centro (contrato). */
export type MovimentoRateioAdm = { codccu: string; mes: string; valor: number };

/**
 * Os movimentos que o rateio faz no custo de pessoal de cada centro, para as telas que somam o custo por centro (Resultado Operacional, ligado em 16/12/2026):
 * o custo dos nucleos ADM SAI deles e ENTRA nos contratos, mes a mes. A soma dos movimentos de cada mes e' exatamente ZERO centavos: o total da empresa nunca muda.
 * So' gera movimento o mes em que o que sai dos nucleos e o que entra nos contratos fecham ao centavo; mes sem contrato que possa receber (a aba avisa) nao move nada
 * e o custo fica nos nucleos. Valores em R$, em centavos exatos.
 */
export function movimentosDoRateioAdm(meses: ReadonlyArray<MesDoRateioAdm>): MovimentoRateioAdm[] {
  const cent = (v: number) => Math.round(v * 100);
  const saida: MovimentoRateioAdm[] = [];
  for (const m of meses) {
    const sai = m.origens.reduce((s, o) => s + cent(o.total), 0);
    const entra = m.contratos.reduce((s, c) => s + cent(c.valor), 0);
    if (sai !== entra) continue;
    for (const o of m.origens) if (cent(o.total) !== 0) saida.push({ codccu: o.codccu, mes: m.mes, valor: -cent(o.total) / 100 });
    for (const c of m.contratos) if (cent(c.valor) !== 0) saida.push({ codccu: c.codccu, mes: m.mes, valor: cent(c.valor) / 100 });
  }
  return saida;
}

/**
 * So' a parte PJ dos mesmos movimentos (Rito de Gestao, 21/12/2026): para abrir o custo de pessoal de cada centro em CLT e PJ. Vale a MESMA regra de `movimentosDoRateioAdm`: so' o mes em que
 * o que sai dos nucleos e o que entra nos contratos fecham ao centavo move alguma coisa. O CLT e' o resto (movimento total - movimento PJ), entao CLT + PJ e' sempre o movimento todo.
 */
export function movimentosPjDoRateioAdm(meses: ReadonlyArray<MesDoRateioAdm>): MovimentoRateioAdm[] {
  const cent = (v: number) => Math.round(v * 100);
  const saida: MovimentoRateioAdm[] = [];
  for (const m of meses) {
    const sai = m.origens.reduce((s, o) => s + cent(o.total), 0);
    const entra = m.contratos.reduce((s, c) => s + cent(c.valor), 0);
    if (sai !== entra) continue;
    for (const o of m.origens) if (cent(o.pj) !== 0) saida.push({ codccu: o.codccu, mes: m.mes, valor: -cent(o.pj) / 100 });
    for (const c of m.contratos) if (cent(c.pj) !== 0) saida.push({ codccu: c.codccu, mes: m.mes, valor: cent(c.pj) / 100 });
  }
  return saida;
}
