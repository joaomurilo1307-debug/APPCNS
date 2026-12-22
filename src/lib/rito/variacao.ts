// Rito de Gestao: o que mudou de um mes para o outro e de que e' feito cada numero (PURO, sem banco).
// Os valores saem dos MESMOS motores dos modulos: `mesDoCentro` (Resultado Operacional) e as contas do Senior do Custo por Contrato (ja na base escolhida, data de pagamento ou competencia,
// e com o desconto das notas de PJ). Nada e' digitado e nada e' recalculado por fora.
//
// Toda lista FECHA ao centavo com o numero que explica: a soma dos itens e' o total. O que o Senior nao detalha por conta entra numa linha propria ("Outros custos sem conta no Senior")
// e o que a empresa paga de imposto e a folha entram como linhas proprias (como na DRE por tipo de custo): nada some e nada e' contado duas vezes.

import { linhasDoContrato, type ContratoCusto, type TipoCusto } from "../custos/agregacao";
import { CENTROS_JUNTOS, margemDe, mesDoCentro, type LinhaDoResultado, type Opcoes } from "../resultado/calculo";
import { CODIGOS_OUTROS_IMPOSTOS, CODIGOS_PIS_COFINS } from "../resultado/impostos";
import { ROTULO_AREA_RITO, anoValido, variacaoPct } from "./calculos";

const CODIGOS_IMPOSTO = new Set<number>([...Array.from(CODIGOS_PIS_COFINS), ...Array.from(CODIGOS_OUTROS_IMPOSTOS)]);
const partesDa = (l: LinhaDoResultado): string[] => (l.codccu === CENTROS_JUNTOS.codigo ? [...CENTROS_JUNTOS.partes] : [l.codccu]);

export type Comparador = "anterior" | "media";
/**
 * Os numeros que a diretoria acompanha: faturamento, resultado operacional, custo ADM, lucro, margem e o custo total (contratos e ADM), mais o pessoal e os impostos dos contratos
 * (os passos da ponte "da receita ao lucro": cada um abre a composicao dele). Os tres do fim sao os cartoes "Custos", "Impostos" e "Custo de pessoal" da empresa inteira (contratos e
 * nucleos ADM somados): cada um abre a composicao do MESMO numero do cartao.
 */
export type MetricaId = "fat" | "ro" | "adm" | "lucro" | "custo" | "margem" | "pessoal" | "impostos" | "custos" | "impostosTotal" | "pessoalTotal";
/**
 * O que se mede em cada centro: o custo (custos + impostos + pessoal), o faturamento, o resultado, o custo depois da receita lancada no centro (o do ADM), so' o pessoal, so' os impostos
 * ou so' os custos de fornecedores e da operacao (sem impostos e sem pessoal).
 */
export type Medida = "custo" | "faturamento" | "resultado" | "custoLiquido" | "pessoal" | "impostos" | "custosOperacao";

export const ID_IMPOSTOS = "pseudo:impostos";
export const ID_PESSOAL = "pseudo:pessoal";
export const ID_RESIDUO = "pseudo:residuo";
const ROTULO_IMPOSTOS = "Impostos (contratos e empresa)";
const ROTULO_PESSOAL = "Custo de pessoal";
const ROTULO_RESIDUO = "Outros custos sem conta no Senior";

// ------------------------------------------------------------------------------------------------ periodos

export type PeriodoDaVariacao = {
  /** Meses (indices em `meses`) somados no valor "atual": um mes, ou janeiro ate o mes de referencia no acumulado. */
  atual: number[];
  /** Meses cuja MEDIA e' a base da comparacao (um so' = o mes anterior); null = nao ha comparacao (acumulado, ou sem mes anterior). */
  base: number[] | null;
  comparador: Comparador | null;
  /** Por que nao ha base quando o periodo pedia uma (ex.: janeiro de 2026 nao tem mes anterior confiavel). */
  semBase: string | null;
};

/** "2026-03" -> "2026-02"; "2026-01" -> "2025-12"; null se o texto nao for aaaa-mm. */
export function mesAnteriorDe(chave: string): string | null {
  const m = /^(\d{4})-(\d{2})$/.exec(chave);
  if (!m) return null;
  const ano = Number(m[1]);
  const n = Number(m[2]);
  if (n < 1 || n > 12) return null;
  return n === 1 ? `${ano - 1}-12` : `${ano}-${String(n - 1).padStart(2, "0")}`;
}

/**
 * Um mes contra o mes anterior ("anterior") ou contra a media dos meses fechados do mesmo ano ate o mes anterior ("media"). Sem o mes na base devolve null; sem o mes de comparacao
 * devolve o periodo com `base: null` e o motivo. O mes em andamento (`mesParcial`) nunca entra na base: os custos dele ainda nao estao completos.
 */
export function periodoDoMes(meses: ReadonlyArray<string>, mesChave: string, comparador: Comparador, mesParcial: string): PeriodoDaVariacao | null {
  const i = meses.indexOf(mesChave);
  if (i < 0) return null;
  if (comparador === "anterior") {
    const ant = mesAnteriorDe(mesChave);
    const j = ant ? meses.indexOf(ant) : -1;
    if (!ant || j < 0) return { atual: [i], base: null, comparador, semBase: "O Senior ainda não tem o mês anterior para comparar." };
    if (!anoValido(Number(ant.slice(0, 4)))) return { atual: [i], base: null, comparador, semBase: "O mês anterior é de antes de 2026, quando a competência e o custo de pessoal do Senior ainda não são confiáveis." };
    return { atual: [i], base: [j], comparador, semBase: null };
  }
  const ano = mesChave.slice(0, 4);
  const base: number[] = [];
  meses.forEach((m, k) => { if (m.startsWith(`${ano}-`) && m < mesChave && m !== mesParcial) base.push(k); });
  if (!anoValido(Number(ano)) || base.length === 0) return { atual: [i], base: null, comparador, semBase: "Ainda não há mês fechado antes deste no ano para tirar a média." };
  return { atual: [i], base, comparador, semBase: null };
}

/** De janeiro do ano ate o mes de referencia (so' os meses que existem em `meses`); sem comparacao, so' a composicao. */
export function periodoAcumulado(meses: ReadonlyArray<string>, mesChave: string): PeriodoDaVariacao | null {
  const ano = mesChave.slice(0, 4);
  const atual: number[] = [];
  meses.forEach((m, k) => { if (m.startsWith(`${ano}-`) && m <= mesChave) atual.push(k); });
  return atual.length ? { atual, base: null, comparador: null, semBase: null } : null;
}

// ------------------------------------------------------------------------------------------------ listas que fecham ao centavo

export type ItemDeVariacao = {
  id: string;
  rotulo: string;
  /** Segunda linha do item: o cliente do contrato ou o tipo de custo da conta. */
  sub: string | null;
  /** Codigo do centro quando o item e' um centro (contrato ou nucleo ADM): permite abrir a gaveta do contrato. */
  codccu: string | null;
  atual: number;
  /** Valor da comparacao (mes anterior ou media do ano); null sem comparacao. */
  base: number | null;
  delta: number | null;
  /** Variacao sobre a base; null sem base (ou base perto de zero). */
  pct: number | null;
};
export type TotalDaLista = { atual: number; base: number | null; delta: number | null; pct: number | null };
export type Lista = { itens: ItemDeVariacao[]; total: TotalDaLista };
type Bruto = { id: string; rotulo: string; sub: string | null; codccu: string | null; atual: number; base: number | null };

/**
 * Arredonda cada valor para centavos de modo que a SOMA dos arredondados seja o arredondamento da soma (o maior resto leva o centavo que sobra).
 * Assim a lista fecha ao centavo com o total, mesmo quando a base e' uma media (que tem fracao de centavo).
 */
export function ajustarCentavos(valores: ReadonlyArray<number>, alvoEmCentavos?: number): { centavos: number[]; total: number } {
  // `alvoEmCentavos`: a soma que a lista tem que dar (o valor da linha que ela abre, ja arredondado); sem ele, e' o arredondamento da soma
  const alvo = alvoEmCentavos ?? Math.round(valores.reduce((s, v) => s + v, 0) * 100);
  const piso = valores.map((v) => Math.floor(v * 100 + 1e-6));
  const restos = valores.map((v, i) => v * 100 - piso[i]);
  const centavos = [...piso];
  let falta = alvo - piso.reduce((s, x) => s + x, 0);
  const ordem = valores.map((_, i) => i).sort((a, b) => restos[b] - restos[a] || a - b);
  for (let k = 0; falta > 0 && ordem.length > 0; k = (k + 1) % ordem.length) {
    centavos[ordem[k]] += 1;
    falta -= 1;
  }
  // so' com um alvo forcado a soma dos pisos pode passar dele: o centavo sai de quem tem o menor resto
  const inversa = [...ordem].reverse();
  for (let k = 0; falta < 0 && inversa.length > 0; k = (k + 1) % inversa.length) {
    centavos[inversa[k]] -= 1;
    falta += 1;
  }
  return { centavos, total: alvo };
}

const dividir100 = (c: number): number => c / 100 || 0;

/** `manterZerados`: as origens de uma cadeia (lancado + timesheet + rateio = pessoal) aparecem sempre, mesmo em zero, para a conta ficar inteira a' vista. */
function fecharLista(brutos: ReadonlyArray<Bruto>, manterZerados = false, alvos?: { atual: number; base: number | null }): Lista {
  const temBase = brutos.some((b) => b.base !== null);
  // `alvos` (em centavos): o que abre uma linha ja arredondada soma exatamente o valor dela
  const a = ajustarCentavos(brutos.map((b) => b.atual), alvos?.atual);
  const b = temBase ? ajustarCentavos(brutos.map((x) => x.base ?? 0), alvos?.base ?? undefined) : null;
  const itens: ItemDeVariacao[] = [];
  brutos.forEach((x, i) => {
    const atual = dividir100(a.centavos[i]);
    const base = b ? dividir100(b.centavos[i]) : null;
    if (!manterZerados && atual === 0 && (base === null || base === 0)) return;
    itens.push({ id: x.id, rotulo: x.rotulo, sub: x.sub, codccu: x.codccu, atual, base, delta: b ? dividir100(a.centavos[i] - b.centavos[i]) : null, pct: base === null ? null : variacaoPct(atual, base) });
  });
  const atual = dividir100(a.total);
  const base = b ? dividir100(b.total) : null;
  return { itens, total: { atual, base, delta: b ? dividir100(a.total - b.total) : null, pct: base === null ? null : variacaoPct(atual, base) } };
}

const somaDe = (idx: ReadonlyArray<number>, f: (i: number) => number): number => idx.reduce((s, i) => s + f(i), 0);
const mediaDe = (idx: ReadonlyArray<number>, f: (i: number) => number): number => (idx.length ? somaDe(idx, f) / idx.length : 0);
/** Valor de um item no periodo: a soma dos meses "atuais" e a media dos meses da base. */
function valorNoPeriodo(per: PeriodoDaVariacao, f: (i: number) => number): { atual: number; base: number | null } {
  return { atual: somaDe(per.atual, f), base: per.base ? mediaDe(per.base, f) : null };
}

// ------------------------------------------------------------------------------------------------ por centro (contrato ou nucleo ADM)

function valorDaMedida(l: LinhaDoResultado, i: number, o: Opcoes, medida: Medida): number {
  const m = mesDoCentro(l, i, o);
  if (medida === "faturamento") return o.liquida ? m.receitaLiquida : m.receita;
  if (medida === "resultado") return m.resultado;
  if (medida === "custoLiquido") return -m.resultado;
  if (medida === "pessoal") return m.pessoal;
  if (medida === "impostos") return l.impostos?.[i] ?? 0;
  if (medida === "custosOperacao") return m.custo - (l.impostos?.[i] ?? 0);
  return m.custo + m.pessoal;
}

/** Cada centro (contrato ou nucleo ADM) no periodo: o custo (custos + impostos + pessoal), o faturamento ou o resultado dele. */
export function listaPorCentro(linhas: ReadonlyArray<LinhaDoResultado>, per: PeriodoDaVariacao, o: Opcoes, medida: Medida): Lista {
  return fecharLista(linhas.map((l) => {
    const v = valorNoPeriodo(per, (i) => valorDaMedida(l, i, o, medida));
    return { id: l.codccu, rotulo: l.nome, sub: l.tipo === "CONTRATO" ? l.cliente : "Núcleo administrativo", codccu: l.codccu, atual: v.atual, base: v.base };
  }));
}

/** O faturamento por area (Engenharia, Ambiental e os contratos ainda sem area). */
export function listaPorArea(contratos: ReadonlyArray<LinhaDoResultado>, per: PeriodoDaVariacao, o: Opcoes): Lista {
  const grupos = new Map<string, Bruto>();
  for (const l of contratos) {
    const chave = l.area === "ENGENHARIA" || l.area === "AMBIENTAL" ? l.area : "SEM_AREA";
    const v = valorNoPeriodo(per, (i) => valorDaMedida(l, i, o, "faturamento"));
    const g = grupos.get(chave) ?? { id: chave, rotulo: chave === "SEM_AREA" ? "Sem área no cadastro" : ROTULO_AREA_RITO[chave], sub: null, codccu: null, atual: 0, base: per.base ? 0 : null };
    g.atual += v.atual;
    if (g.base !== null && v.base !== null) g.base += v.base;
    grupos.set(chave, g);
  }
  return fecharLista(Array.from(grupos.values()));
}

// ------------------------------------------------------------------------------------------------ por conta e por tipo de custo

type CelulaDeConta = { codccu: string; rotulo: string; sub: string | null; atual: number; base: number | null };
export type ContaDoEscopo = { id: string; rotulo: string; grupoCodigo: string; grupoNome: string; porCentro: Map<string, CelulaDeConta> };

// O grupo "Pessoal" do plano financeiro do Senior (contas a pagar) nao e' a folha: o rotulo deixa isso claro (como na DRE por tipo de custo).
const rotuloDoGrupo = (nome: string): string => (nome.trim().toLowerCase() === "pessoal" ? "Pessoal · contas a pagar (fora da folha)" : nome);

/**
 * As contas do Senior dos centros do escopo no periodo, por centro. Os impostos da empresa, o custo de pessoal e o que o Senior nao detalha por conta entram em linhas proprias, para a soma
 * de tudo fechar com o custo dos centros (`custo` + pessoal): as contas de imposto saem do detalhe nos centros que tem a linha de impostos (como na DRE por tipo de custo).
 */
export function contasDoEscopo(linhas: ReadonlyArray<LinhaDoResultado>, contratos: ReadonlyArray<ContratoCusto>, meses: ReadonlyArray<string>, tipo: TipoCusto, o: Opcoes, per: PeriodoDaVariacao): ContaDoEscopo[] {
  const porCodigo = new Map(contratos.map((c) => [c.codccu, c] as const));
  const filtros = { de: meses[0] ?? "", ate: meses[meses.length - 1] ?? "", tipo, grupo: "todos" };
  const saida = new Map<string, ContaDoEscopo>();
  const somar = (id: string, rotulo: string, grupoCodigo: string, grupoNome: string, l: LinhaDoResultado, v: { atual: number; base: number | null }) => {
    let conta = saida.get(id);
    if (!conta) {
      conta = { id, rotulo, grupoCodigo, grupoNome, porCentro: new Map() };
      saida.set(id, conta);
    }
    const c = conta.porCentro.get(l.codccu) ?? { codccu: l.codccu, rotulo: l.nome, sub: l.tipo === "CONTRATO" ? l.cliente : "Núcleo administrativo", atual: 0, base: per.base ? 0 : null };
    c.atual += v.atual;
    if (c.base !== null && v.base !== null) c.base += v.base;
    conta.porCentro.set(l.codccu, c);
  };
  for (const l of linhas) {
    const semImpostos = l.impostos !== undefined;
    let contasAtual = 0;
    let contasBase = 0;
    for (const cod of partesDa(l)) {
      const c = porCodigo.get(cod);
      if (!c) continue;
      for (const x of linhasDoContrato(c, filtros, meses)) {
        if (semImpostos && x.conta.codigo !== null && CODIGOS_IMPOSTO.has(x.conta.codigo)) continue;
        const v = valorNoPeriodo(per, (i) => x.serie[i] ?? 0);
        const id = x.conta.codigo != null ? `cod:${x.conta.codigo}` : `nome:${x.conta.contaFinanceira}`;
        somar(id, x.conta.contaFinanceira, x.conta.grupoCodigo, x.conta.grupoNome, l, v);
        contasAtual += v.atual;
        contasBase += v.base ?? 0;
      }
    }
    const custo = valorNoPeriodo(per, (i) => mesDoCentro(l, i, o).custo);
    const imposto = valorNoPeriodo(per, (i) => l.impostos?.[i] ?? 0);
    const pessoal = valorNoPeriodo(per, (i) => mesDoCentro(l, i, o).pessoal);
    const residuo = { atual: custo.atual - imposto.atual - contasAtual, base: custo.base === null || imposto.base === null ? null : custo.base - imposto.base - contasBase };
    // receita bruta no Rito: as retencoes das notas estao dentro dos impostos do centro; o nome da linha diz isso
    const rotuloImpostos = linhas.some((x) => x.retencoesNosImpostos) ? "Impostos (inclui as retenções das notas)" : ROTULO_IMPOSTOS;
    somar(ID_IMPOSTOS, rotuloImpostos, ID_IMPOSTOS, rotuloImpostos, l, imposto);
    somar(ID_PESSOAL, ROTULO_PESSOAL, ID_PESSOAL, ROTULO_PESSOAL, l, pessoal);
    somar(ID_RESIDUO, ROTULO_RESIDUO, ID_RESIDUO, ROTULO_RESIDUO, l, residuo);
  }
  return Array.from(saida.values());
}

const totalDaConta = (c: ContaDoEscopo): { atual: number; base: number | null } => {
  let atual = 0;
  let base: number | null = null;
  for (const x of c.porCentro.values()) {
    atual += x.atual;
    if (x.base !== null) base = (base ?? 0) + x.base;
  }
  return { atual, base };
};

/** Cada conta do Senior (mais impostos, pessoal e o que nao tem conta) com o custo de todos os centros do escopo no periodo. */
export function listaPorConta(contas: ReadonlyArray<ContaDoEscopo>): Lista {
  return fecharLista(contas.map((c) => ({ id: c.id, rotulo: c.rotulo, sub: rotuloDoGrupo(c.grupoNome), codccu: null, ...totalDaConta(c) })));
}

/** O mesmo custo agrupado pelo tipo de conta do Senior (o grupo do plano financeiro). */
export function listaPorTipo(contas: ReadonlyArray<ContaDoEscopo>): Lista {
  const grupos = new Map<string, Bruto>();
  for (const c of contas) {
    const t = totalDaConta(c);
    const g = grupos.get(c.grupoCodigo) ?? { id: `grupo:${c.grupoCodigo}`, rotulo: rotuloDoGrupo(c.grupoNome), sub: null, codccu: null, atual: 0, base: null };
    g.atual += t.atual;
    if (t.base !== null) g.base = (g.base ?? 0) + t.base;
    grupos.set(c.grupoCodigo, g);
  }
  return fecharLista(Array.from(grupos.values()));
}

/** Os centros (contratos e nucleos ADM) que mais pesaram numa conta: a resposta a "de onde veio esse aumento". */
export function centrosDaConta(contas: ReadonlyArray<ContaDoEscopo>, id: string): Lista {
  const conta = contas.find((c) => c.id === id);
  return fecharLista(conta ? Array.from(conta.porCentro.values()).map((c) => ({ id: c.codccu, rotulo: c.rotulo, sub: c.sub, codccu: c.codccu, atual: c.atual, base: c.base })) : []);
}

// ------------------------------------------------------------------------------------------------ da receita ao resultado (natureza)

/**
 * O resultado operacional (ou o lucro) aberto na natureza de cada parte, com sinal de DRE: faturamento (+), custos de fornecedores e da operacao (-), impostos (-), pessoal (-) e, no lucro,
 * o custo ADM (-). A soma dos itens e' o resultado operacional (so' contratos) ou o lucro (contratos e ADM).
 */
export function listaDaNatureza(contratos: ReadonlyArray<LinhaDoResultado>, adm: ReadonlyArray<LinhaDoResultado> | null, per: PeriodoDaVariacao, o: Opcoes): Lista {
  const em = (linhas: ReadonlyArray<LinhaDoResultado>, f: (l: LinhaDoResultado, i: number) => number) => valorNoPeriodo(per, (i) => linhas.reduce((s, l) => s + f(l, i), 0));
  const fat = em(contratos, (l, i) => valorDaMedida(l, i, o, "faturamento"));
  const custoTotal = em(contratos, (l, i) => mesDoCentro(l, i, o).custo);
  const imposto = em(contratos, (l, i) => l.impostos?.[i] ?? 0);
  const pessoal = em(contratos, (l, i) => mesDoCentro(l, i, o).pessoal);
  const negativo = (v: { atual: number; base: number | null }) => ({ atual: -v.atual, base: v.base === null ? null : -v.base });
  const custos = { atual: custoTotal.atual - imposto.atual, base: custoTotal.base === null || imposto.base === null ? null : custoTotal.base - imposto.base };
  const brutos: Bruto[] = [
    { id: "natureza:faturamento", rotulo: o.liquida ? "Faturamento (receita líquida)" : "Faturamento (receita bruta)", sub: null, codccu: null, ...fat },
    { id: "natureza:custos", rotulo: "(−) Custos de fornecedores e da operação", sub: null, codccu: null, ...negativo(custos) },
    { id: "natureza:impostos", rotulo: contratos.some((l) => l.retencoesNosImpostos) ? "(−) Impostos (retenções das notas + dos contratos)" : "(−) Impostos dos contratos", sub: null, codccu: null, ...negativo(imposto) },
  ];
  if (o.comPessoal) brutos.push({ id: "natureza:pessoal", rotulo: adm ? "(−) Custo de pessoal dos contratos" : "(−) Custo de pessoal", sub: null, codccu: null, ...negativo(pessoal) });
  if (adm) brutos.push({ id: "natureza:adm", rotulo: "(−) Custo ADM", sub: null, codccu: null, ...negativo(em(adm, (l, i) => valorDaMedida(l, i, o, "custoLiquido"))) });
  return fecharLista(brutos);
}

// ------------------------------------------------------------------------------------------------ margem

export type ItemDeMargem = {
  id: string;
  rotulo: string;
  sub: string | null;
  codccu: string;
  faturamento: number;
  resultado: number;
  /** Margem do proprio contrato no periodo; null sem faturamento. */
  margem: number | null;
  /** Quanto o contrato empurrou a margem da empresa (em fracao: 0,012 = 1,2 p.p.): o resultado dele menos o que daria com a margem da base, sobre o faturamento da empresa. A soma e' a variacao da margem. */
  contribuicao: number | null;
};
export type ListaDeMargem = {
  atual: number | null;
  base: number | null;
  /** Variacao da margem em fracao (0,012 = 1,2 pontos percentuais). */
  delta: number | null;
  faturamento: { atual: number; base: number | null };
  resultado: { atual: number; base: number | null };
  itens: ItemDeMargem[];
  /** Por que a margem (ou a decomposicao) nao existe: sem faturamento no periodo ou na base. */
  semMargem: string | null;
};

const arred = (v: number): number => Math.round(v * 100) / 100 || 0;

/**
 * A margem (resultado operacional / faturamento) no periodo contra a base, e quanto cada contrato empurrou a margem da empresa para cima ou para baixo. A conta e' exata:
 * margem do periodo - margem da base = soma, nos contratos, de (resultado do contrato - margem da base x faturamento do contrato) / faturamento do periodo.
 */
export function listaDeMargem(contratos: ReadonlyArray<LinhaDoResultado>, per: PeriodoDaVariacao, o: Opcoes): ListaDeMargem {
  const por = contratos.map((l) => ({
    l,
    fat: valorNoPeriodo(per, (i) => valorDaMedida(l, i, o, "faturamento")),
    res: valorNoPeriodo(per, (i) => valorDaMedida(l, i, o, "resultado")),
  }));
  const F1 = por.reduce((s, x) => s + x.fat.atual, 0);
  const R1 = por.reduce((s, x) => s + x.res.atual, 0);
  const F0 = per.base ? por.reduce((s, x) => s + (x.fat.base ?? 0), 0) : null;
  const R0 = per.base ? por.reduce((s, x) => s + (x.res.base ?? 0), 0) : null;
  const atual = margemDe(R1, F1);
  const base = F0 !== null && R0 !== null ? margemDe(R0, F0) : null;
  const semMargem = atual === null ? "Não há faturamento no período: a margem não existe." : per.base && base === null ? "Não há faturamento na base de comparação: a variação da margem não existe." : null;
  const itens: ItemDeMargem[] = por
    .filter((x) => Math.abs(x.fat.atual) >= 0.005 || Math.abs(x.res.atual) >= 0.005)
    .map((x) => ({
      id: x.l.codccu, rotulo: x.l.nome, sub: x.l.cliente, codccu: x.l.codccu, faturamento: arred(x.fat.atual), resultado: arred(x.res.atual), margem: margemDe(x.res.atual, x.fat.atual),
      contribuicao: base !== null && atual !== null ? (x.res.atual - base * x.fat.atual) / F1 : null,
    }));
  return { atual, base, delta: atual !== null && base !== null ? atual - base : null, faturamento: { atual: arred(F1), base: F0 === null ? null : arred(F0) }, resultado: { atual: arred(R1), base: R0 === null ? null : arred(R0) }, itens, semMargem };
}

// ------------------------------------------------------------------------------------------------ pessoal e impostos abertos (CLT e PJ, de onde vem, onde estao)

export const ID_CLT = "pessoal:clt";
export const ID_PJ = "pessoal:pj";
export const ID_LANCADO = "pessoal:lancado";
export const ID_TIMESHEET = "pessoal:timesheet";
export const ID_RATEIO = "pessoal:rateio";

type ParteDePessoal = { total: number; clt: number; pj: number };
type PessoalAberto = { total: number; clt: number; pj: number; lancado: ParteDePessoal; timesheet: ParteDePessoal; rateio: ParteDePessoal };
const PARTE_ZERO: ParteDePessoal = { total: 0, clt: 0, pj: 0 };
const PESSOAL_ZERO: PessoalAberto = { total: 0, clt: 0, pj: 0, lancado: PARTE_ZERO, timesheet: PARTE_ZERO, rateio: PARTE_ZERO };

/**
 * O pessoal de um centro num mes: o total (o `pessoal` da tela), o PJ que a API trouxe (`pj`) e o CLT, que e' o que sobra; e cada um por origem (lancado no centro, timesheet e rateio ADM).
 * CLT + PJ e' sempre o total e lancado + timesheet + rateio e' sempre o total: a abertura nao cria nem perde um centavo.
 */
function pessoalAberto(l: LinhaDoResultado, i: number, o: Opcoes): PessoalAberto {
  if (!o.comPessoal || !l.pessoal) return PESSOAL_ZERO;
  const total = l.pessoal[i] ?? 0;
  const ts = l.timesheet?.[i] ?? 0;
  const ra = l.rateioAdm?.[i] ?? 0;
  const pjL = l.pj?.lancado?.[i] ?? 0;
  const pjT = l.pj?.timesheet?.[i] ?? 0;
  const pjR = l.pj?.rateioAdm?.[i] ?? 0;
  const pj = pjL + pjT + pjR;
  const parte = (t: number, p: number): ParteDePessoal => ({ total: t, pj: p, clt: t - p });
  return { total, pj, clt: total - pj, lancado: parte(total - ts - ra, pjL), timesheet: parte(ts, pjT), rateio: parte(ra, pjR) };
}

const somaDoPessoal = (linhas: ReadonlyArray<LinhaDoResultado>, per: PeriodoDaVariacao, o: Opcoes, f: (p: PessoalAberto) => number) =>
  valorNoPeriodo(per, (i) => linhas.reduce((s, l) => s + f(pessoalAberto(l, i, o)), 0));

/** A API traz a abertura do PJ em algum centro? Sem ela o pessoal nao se abre em CLT e PJ (a tela nao inventa a divisao). */
export const temAberturaDePj = (linhas: ReadonlyArray<LinhaDoResultado>): boolean => linhas.some((l) => !!l.pj);

/** O PJ do pessoal dos centros nos meses `idx` (lancado + timesheet + rateio ADM), em reais; null sem a abertura do PJ. O CLT e' o resto: pessoal menos PJ (CLT + PJ e' o pessoal, ao centavo). */
export function pjDoPessoal(linhas: ReadonlyArray<LinhaDoResultado>, idx: ReadonlyArray<number>, o: Opcoes): number | null {
  if (!o.comPessoal || !temAberturaDePj(linhas)) return null;
  let pj = 0;
  for (const l of linhas) for (const i of idx) pj += pessoalAberto(l, i, o).pj;
  return arred(pj);
}

const PARTES_DO_PESSOAL: ReadonlyArray<{ id: string; chave: "lancado" | "timesheet" | "rateio"; rotulo: string; sub: string }> = [
  { id: ID_LANCADO, chave: "lancado", rotulo: "Lançado nos contratos", sub: "folha CLT e PJ da sede, antes de dividir por timesheet" },
  { id: ID_TIMESHEET, chave: "timesheet", rotulo: "Timesheet", sub: "custo que passa de um centro para outro pelas horas aprovadas; entre todos os centros soma zero" },
  { id: ID_RATEIO, chave: "rateio", rotulo: "Rateio ADM", sub: "custo dos núcleos ADM dividido entre os contratos" },
];

/** O pessoal dos centros no periodo em CLT e PJ. */
export function listaPorVinculo(linhas: ReadonlyArray<LinhaDoResultado>, per: PeriodoDaVariacao, o: Opcoes): Lista {
  return fecharLista([
    { id: ID_CLT, rotulo: "CLT", sub: "folha, encargos, provisões e pró-labore", codccu: null, ...somaDoPessoal(linhas, per, o, (p) => p.clt) },
    { id: ID_PJ, rotulo: "PJ", sub: "PJ da sede, lançado pelo DP", codccu: null, ...somaDoPessoal(linhas, per, o, (p) => p.pj) },
  ]);
}

/** O pessoal dos centros no periodo por origem: o que foi lancado neles, o que o timesheet moveu e o que veio do rateio ADM. */
export function listaPorOrigemDePessoal(linhas: ReadonlyArray<LinhaDoResultado>, per: PeriodoDaVariacao, o: Opcoes): Lista {
  return fecharLista(PARTES_DO_PESSOAL.map((x) => ({ id: x.id, rotulo: x.rotulo, sub: x.sub, codccu: null, ...somaDoPessoal(linhas, per, o, (p) => p[x.chave].total) })), true);
}

export type DetalheDoItem = { rotulo: string; itens: ItemDeVariacao[] };
export type EntradaDeDetalhe = {
  metrica: MetricaId;
  dimId: DimensaoDaExplicacao["id"];
  itemId: string;
  contratos: ReadonlyArray<LinhaDoResultado>;
  adm: ReadonlyArray<LinhaDoResultado> | null;
  periodo: PeriodoDaVariacao;
  opcoes: Opcoes;
  /** PIS e COFINS divididos entre os contratos (padrao) ou cada imposto onde foi lancado: so' muda a explicacao dos impostos do ADM. */
  impostosNosContratos?: boolean;
};

/**
 * O que ha dentro de uma linha das composicoes do pessoal e da "receita ao resultado": o pessoal em CLT e PJ, de onde vem (lancado, timesheet, rateio ADM), quais contratos, e o que ha no
 * custo ADM (custos, pessoal e impostos da empresa). Cada lista fecha ao centavo com a linha que abre. Sem o que abrir devolve null: a linha fica sem o botao de detalhar.
 */
export function detalheDaComposicao(e: EntradaDeDetalhe): DetalheDoItem | null {
  const { metrica, dimId, itemId, contratos, adm, periodo: per, opcoes: o } = e;
  const dosContratos = (f: (p: PessoalAberto) => number) => somaDoPessoal(contratos, per, o, f);
  if (metrica === "pessoal") {
    if (dimId === "vinculo" && (itemId === ID_CLT || itemId === ID_PJ)) {
      const k = itemId === ID_CLT ? "clt" : "pj";
      return { rotulo: "De onde vem", itens: fecharLista(PARTES_DO_PESSOAL.map((x) => ({ id: `${itemId}|${x.id}`, rotulo: x.rotulo, sub: null, codccu: null, ...dosContratos((p) => p[x.chave][k]) })), true).itens };
    }
    if (dimId === "origem") {
      const parte = PARTES_DO_PESSOAL.find((x) => x.id === itemId);
      if (!parte) return null;
      return { rotulo: "Quais contratos", itens: fecharLista(contratos.map((l) => ({ id: l.codccu, rotulo: l.nome, sub: l.cliente, codccu: l.codccu, ...valorNoPeriodo(per, (i) => pessoalAberto(l, i, o)[parte.chave].total) }))).itens };
    }
    if (dimId === "contrato" && temAberturaDePj(contratos)) {
      const l = contratos.find((x) => x.codccu === itemId);
      if (!l) return null;
      return {
        rotulo: "CLT e PJ",
        itens: fecharLista([
          { id: `${itemId}|clt`, rotulo: "CLT", sub: null, codccu: null, ...valorNoPeriodo(per, (i) => pessoalAberto(l, i, o).clt) },
          { id: `${itemId}|pj`, rotulo: "PJ", sub: null, codccu: null, ...valorNoPeriodo(per, (i) => pessoalAberto(l, i, o).pj) },
        ]).itens,
      };
    }
    return null;
  }
  if (metrica === "pessoalTotal") {
    // o pessoal da empresa (contratos e nucleos ADM): o CLT e o PJ abrem em "onde esta" (nos contratos e nos nucleos); cada centro abre em CLT e PJ
    const centros = [...contratos, ...(adm ?? [])];
    if (dimId === "vinculo" && (itemId === ID_CLT || itemId === ID_PJ)) {
      const k = itemId === ID_CLT ? "clt" : "pj";
      const partes = [{ id: `${itemId}|contratos`, rotulo: "Nos contratos", sub: "inclui o timesheet e o rateio ADM que chegaram aos contratos", codccu: null, ...somaDoPessoal(contratos, per, o, (p) => p[k]) }];
      if (adm && adm.length > 0) partes.push({ id: `${itemId}|nucleos`, rotulo: "Nos núcleos ADM", sub: "o que sobrou nos núcleos administrativos depois do rateio", codccu: null, ...somaDoPessoal(adm, per, o, (p) => p[k]) });
      return { rotulo: "Onde está", itens: fecharLista(partes, true).itens };
    }
    if (dimId === "centro" && temAberturaDePj(centros)) {
      const l = centros.find((x) => x.codccu === itemId);
      if (!l) return null;
      return {
        rotulo: "CLT e PJ",
        itens: fecharLista([
          { id: `${itemId}|clt`, rotulo: "CLT", sub: null, codccu: null, ...valorNoPeriodo(per, (i) => pessoalAberto(l, i, o).clt) },
          { id: `${itemId}|pj`, rotulo: "PJ", sub: null, codccu: null, ...valorNoPeriodo(per, (i) => pessoalAberto(l, i, o).pj) },
        ]).itens,
      };
    }
    return null;
  }
  if (dimId === "natureza") {
    const negativo = (v: { atual: number; base: number | null }) => ({ atual: -v.atual, base: v.base === null ? null : -v.base });
    if (itemId === "natureza:pessoal" && o.comPessoal && temAberturaDePj(contratos)) {
      return {
        rotulo: "CLT e PJ",
        itens: fecharLista([
          { id: "natureza:pessoal|clt", rotulo: "CLT", sub: "folha, encargos, provisões e pró-labore", codccu: null, ...negativo(dosContratos((p) => p.clt)) },
          { id: "natureza:pessoal|pj", rotulo: "PJ", sub: "PJ da sede, lançado pelo DP", codccu: null, ...negativo(dosContratos((p) => p.pj)) },
        ]).itens,
      };
    }
    if (itemId === "natureza:adm" && adm && adm.length > 0) {
      const total = valorNoPeriodo(per, (i) => adm.reduce((s, l) => s + valorDaMedida(l, i, o, "custoLiquido"), 0));
      const pessoal = somaDoPessoal(adm, per, o, (p) => p.total);
      const impostos = valorNoPeriodo(per, (i) => adm.reduce((s, l) => s + (l.impostos?.[i] ?? 0), 0));
      const resto = { atual: total.atual - pessoal.atual - impostos.atual, base: total.base === null || pessoal.base === null || impostos.base === null ? null : total.base - pessoal.base - impostos.base };
      const subImpostos = e.impostosNosContratos === false ? "PIS, COFINS e os demais impostos, onde o Senior os lançou" : "IRPJ, CSLL, IPTU, ITR, parcelamentos, taxas e IR dos sócios";
      return {
        rotulo: "O que há no ADM",
        itens: fecharLista([
          { id: "natureza:adm|custos", rotulo: "Custos e despesas dos núcleos", sub: "fornecedores e operação dos centros administrativos", codccu: null, ...negativo(resto) },
          ...(o.comPessoal ? [{ id: "natureza:adm|pessoal", rotulo: "Pessoal dos núcleos", sub: "o que sobrou nos núcleos depois do rateio ADM", codccu: null, ...negativo(pessoal) }] : []),
          { id: "natureza:adm|impostos", rotulo: "Impostos da empresa", sub: subImpostos, codccu: null, ...negativo(impostos) },
        ]).itens,
      };
    }
  }
  return null;
}

/** Uma linha do quadro "onde esta cada coisa": o valor no periodo (e na base), a parte da receita bruta e, no pessoal, o CLT e o PJ dela. */
export type LinhaDoQuadro = {
  id: string; rotulo: string; sub: string | null; atual: number; base: number | null; esteNumero: boolean; pct: number | null; partes: { rotulo: string; valor: number }[];
  /** O que ha dentro da linha, centro a centro (contratos ou nucleos ADM): cada lista soma, ao centavo, o valor da linha. Sem o que abrir, a linha nao tem o botao. */
  detalhe?: DetalheDoItem;
};
export type QuadroDaExplicacao = {
  titulo: string;
  linhas: LinhaDoQuadro[];
  total: LinhaDoQuadro;
  /** Quando existe, o percentual de cada linha e' sobre esta receita bruta (a dos contratos no periodo). */
  baseDoPct: number | null;
  nota: string | null;
};
type LinhaBruta = { id: string; rotulo: string; sub: string | null; atual: number; base: number | null; esteNumero?: boolean; partes?: { rotulo: string; valor: number }[]; detalhe?: { rotulo: string; itens: ReadonlyArray<Bruto> } };

/** Os centros de um escopo (contratos ou nucleos ADM) com o que cada um tem numa medida do periodo: e' o que abre uma linha do quadro. */
function porCentros(linhas: ReadonlyArray<LinhaDoResultado>, per: PeriodoDaVariacao, f: (l: LinhaDoResultado, i: number) => number): Bruto[] {
  return linhas.map((l) => ({ id: l.codccu, rotulo: l.nome, sub: l.tipo === "CONTRATO" ? l.cliente : "Núcleo administrativo", codccu: l.codccu, ...valorNoPeriodo(per, (i) => f(l, i)) }));
}

/** As linhas arredondadas de modo que a soma delas seja o total mostrado (ao centavo); o que abre cada linha soma o valor dela, tambem ao centavo. */
function montarQuadro(titulo: string, brutas: ReadonlyArray<LinhaBruta>, rotuloDoTotal: string, subDoTotal: string | null, partesDoTotal: { rotulo: string; valor: number }[], receitaBruta: number | null, nota: string | null, totalEsteNumero = false): QuadroDaExplicacao {
  const temBase = brutas.every((b) => b.base !== null);
  const a = ajustarCentavos(brutas.map((b) => b.atual));
  const b = temBase ? ajustarCentavos(brutas.map((x) => x.base ?? 0)) : null;
  const pct = (v: number): number | null => (receitaBruta !== null && Math.abs(receitaBruta) >= 0.005 ? v / receitaBruta : null);
  const linhas: LinhaDoQuadro[] = brutas.map((x, i) => {
    const atual = dividir100(a.centavos[i]);
    // o que abre a linha soma o valor ARREDONDADO dela (a linha pode ter levado ou perdido um centavo no ajuste do quadro): os centavos do detalhe fecham com o mesmo alvo
    const itens = x.detalhe ? fecharLista(b ? x.detalhe.itens : x.detalhe.itens.map((y) => ({ ...y, base: null })), false, { atual: a.centavos[i], base: b ? b.centavos[i] : null }).itens : [];
    return {
      id: x.id, rotulo: x.rotulo, sub: x.sub, atual, base: b ? dividir100(b.centavos[i]) : null, esteNumero: !!x.esteNumero, pct: pct(atual), partes: x.partes ?? [],
      ...(x.detalhe && itens.length > 0 ? { detalhe: { rotulo: x.detalhe.rotulo, itens } } : {}),
    };
  });
  const atual = dividir100(a.total);
  return { titulo, linhas, total: { id: "total", rotulo: rotuloDoTotal, sub: subDoTotal, atual, base: b ? dividir100(b.total) : null, esteNumero: totalEsteNumero, pct: pct(atual), partes: partesDoTotal }, baseDoPct: receitaBruta, nota };
}

/** Onde esta o pessoal da empresa: nos contratos (o numero da gaveta) e nos nucleos ADM (o que sobrou depois do rateio); so' na visao da empresa, que tem o ADM. */
function quadroDoPessoal(contratos: ReadonlyArray<LinhaDoResultado>, adm: ReadonlyArray<LinhaDoResultado> | null, per: PeriodoDaVariacao, o: Opcoes, totalDaEmpresa = false): QuadroDaExplicacao | null {
  if (!adm || adm.length === 0 || !o.comPessoal) return null;
  const aberto = temAberturaDePj(contratos) || temAberturaDePj(adm);
  const nosContratos = somaDoPessoal(contratos, per, o, (p) => p.total);
  const nosNucleos = somaDoPessoal(adm, per, o, (p) => p.total);
  const partes = (linhas: ReadonlyArray<LinhaDoResultado>) => (aberto ? [{ rotulo: "CLT", valor: somaDoPessoal(linhas, per, o, (p) => p.clt).atual }, { rotulo: "PJ", valor: somaDoPessoal(linhas, per, o, (p) => p.pj).atual }] : []);
  const todos = [...contratos, ...adm];
  const rateio = somaDoPessoal(contratos, per, o, (p) => p.rateio.total).atual;
  const receita = valorNoPeriodo(per, (i) => contratos.reduce((s, l) => s + mesDoCentro(l, i, o).receita, 0)).atual;
  return montarQuadro(
    "Onde está o custo de pessoal da empresa",
    [
      { id: "contratos", rotulo: "Nos contratos", sub: "inclui o timesheet e o rateio ADM que chegaram aos contratos", atual: nosContratos.atual, base: nosContratos.base, esteNumero: !totalDaEmpresa, partes: partes(contratos), detalhe: { rotulo: "Quais contratos", itens: porCentros(contratos, per, (l, i) => pessoalAberto(l, i, o).total) } },
      { id: "nucleos", rotulo: "Nos núcleos ADM", sub: "o que sobrou nos núcleos administrativos depois do rateio", atual: nosNucleos.atual, base: nosNucleos.base, partes: partes(adm), detalhe: { rotulo: "Quais núcleos", itens: porCentros(adm, per, (l, i) => pessoalAberto(l, i, o).total) } },
    ],
    "Pessoal da empresa", "CLT e PJ juntos", partes(todos), receita,
    Math.abs(rateio) >= 0.005 ? "O rateio ADM só muda o custo de lugar: o que sai dos núcleos entra nos contratos, e o total da empresa não muda." : null,
    totalDaEmpresa,
  );
}

/** Onde estao os impostos: os retidos pelo cliente nas notas, os dos contratos (o numero da gaveta) e os da empresa no ADM; o total e a parte de cada um na receita bruta. */
function quadroDeImpostos(e: EntradaDeExplicacao, per: PeriodoDaVariacao, somaDaEmpresa = false): QuadroDaExplicacao {
  const { contratos, adm, opcoes: o } = e;
  const nos = e.impostosNosContratos !== false;
  const receita = valorNoPeriodo(per, (i) => contratos.reduce((s, l) => s + mesDoCentro(l, i, o).receita, 0));
  const retidos = valorNoPeriodo(per, (i) => contratos.reduce((s, l) => s + mesDoCentro(l, i, o).retencoes, 0));
  // receita bruta no Rito: as retencoes ja estao DENTRO de `impostos` de cada centro; aqui saem dos impostos dos contratos para nao contar duas vezes e passam a ser parte do numero do cartao
  const comRetidos = contratos.some((l) => !!l.retencoesNosImpostos);
  const semRetidas = (l: LinhaDoResultado, i: number): number => (l.impostos?.[i] ?? 0) - (l.retencoesNosImpostos ? mesDoCentro(l, i, o).retencoes : 0);
  const dosContratos = valorNoPeriodo(per, (i) => contratos.reduce((s, l) => s + semRetidas(l, i), 0));
  const daEmpresa = adm && adm.length > 0 ? valorNoPeriodo(per, (i) => adm.reduce((s, l) => s + semRetidas(l, i), 0)) : null;
  const oQueE = "o que o cliente retém ao pagar a nota fiscal (como PIS, COFINS, CSLL, IRRF e ISS): a diferença entre o valor bruto e o líquido da nota";
  const brutas: LinhaBruta[] = [
    { id: "retidos", rotulo: "Retenções nas notas", sub: o.liquida ? `${oQueE}. Na receita líquida já saem direto do faturamento: não estão neste número` : comRetidos ? `${oQueE}. Na receita bruta entram aqui, em Impostos, e o resultado é o mesmo da receita líquida` : `${oQueE}. A receita está em bruta: estes impostos não entram no resultado`, atual: retidos.atual, base: retidos.base, esteNumero: comRetidos, detalhe: { rotulo: "Quais contratos", itens: porCentros(contratos, per, (l, i) => mesDoCentro(l, i, o).retencoes) } },
    { id: "contratos", rotulo: "Impostos dos contratos", sub: nos ? "PIS e COFINS da empresa, divididos entre os contratos pela receita bruta de cada mês" : "o que o Senior lançou nos próprios contratos", atual: dosContratos.atual, base: dosContratos.base, esteNumero: true, detalhe: { rotulo: "Quais contratos", itens: porCentros(contratos, per, semRetidas) } },
  ];
  // no cartao "Impostos" (a soma da empresa) o numero e' o dos contratos mais o da empresa no ADM: as duas linhas levam a marca
  if (daEmpresa && adm) brutas.push({ id: "empresa", rotulo: "Impostos da empresa no ADM", sub: nos ? "IRPJ, CSLL, IPTU, ITR, parcelamentos, taxas e IR dos sócios (ADM Financeiro)" : "PIS, COFINS e os demais impostos, onde o Senior os lançou nos núcleos ADM", atual: daEmpresa.atual, base: daEmpresa.base, esteNumero: somaDaEmpresa, detalhe: { rotulo: "Quais núcleos", itens: porCentros(adm, per, semRetidas) } });
  // o total soma as retencoes nas duas receitas; na liquida o numero da tela nao as leva (ja saíram do faturamento), entao a frase diz qual e' qual
  const soma = daEmpresa ? "retenções + contratos + empresa" : "retenções + contratos";
  const subDoTotal = comRetidos ? `${soma}: é o número desta tela` : o.liquida ? `${soma}. O número desta tela não leva as retenções: na receita líquida elas já saíram do faturamento` : soma;
  return montarQuadro(
    "Onde estão os impostos",
    brutas,
    daEmpresa ? "Total de impostos" : "Total nestes contratos", subDoTotal, [], receita.atual,
    daEmpresa ? null : "Os impostos da empresa no ADM só aparecem na visão da empresa inteira.",
    comRetidos,
  );
}

/**
 * De que e' feito o faturamento: notas fiscais + notas de debito + o medido ainda sem nota = receita bruta; na receita liquida, menos as retencoes (so' as notas fiscais retem imposto, a nota de
 * debito nao). null quando a API nao trouxe a abertura ou as tres partes nao fecham com a receita bruta (a tela nao mostra uma abertura que nao bate).
 */
function quadroDaReceita(e: EntradaDeExplicacao, per: PeriodoDaVariacao): QuadroDaExplicacao | null {
  const { contratos, opcoes: o } = e;
  if (!contratos.some((l) => !!l.nf && !!l.nd)) return null;
  const doCampo = (campo: "nf" | "nd" | "semNota") => valorNoPeriodo(per, (i) => contratos.reduce((s, l) => s + (l[campo]?.[i] ?? 0), 0));
  const nf = doCampo("nf");
  const nd = doCampo("nd");
  const semNota = doCampo("semNota");
  const receita = valorNoPeriodo(per, (i) => contratos.reduce((s, l) => s + mesDoCentro(l, i, o).receita, 0));
  const retidos = valorNoPeriodo(per, (i) => contratos.reduce((s, l) => s + mesDoCentro(l, i, o).retencoes, 0));
  if (Math.abs(nf.atual + nd.atual + semNota.atual - receita.atual) >= 0.01) return null;
  const centros = (f: (l: LinhaDoResultado, i: number) => number) => ({ rotulo: "Quais contratos", itens: porCentros(contratos, per, f) });
  const brutas: LinhaBruta[] = [
    { id: "nf", rotulo: "Notas fiscais", sub: "medição faturada em nota fiscal (valor bruto da nota)", atual: nf.atual, base: nf.base, detalhe: centros((l, i) => l.nf?.[i] ?? 0) },
    { id: "nd", rotulo: "Notas de débito", sub: "fazem parte do faturamento e não têm retenção", atual: nd.atual, base: nd.base, detalhe: centros((l, i) => l.nd?.[i] ?? 0) },
    { id: "sem-nota", rotulo: "Medido ainda sem nota", sub: "medição já feita e ainda não faturada: conta no faturamento, sem retenção", atual: semNota.atual, base: semNota.base, detalhe: centros((l, i) => l.semNota?.[i] ?? 0) },
  ];
  if (o.liquida) brutas.push({ id: "retencoes", rotulo: "(−) Retenções", sub: "o que o cliente retém ao pagar a nota fiscal (como PIS, COFINS, CSLL, IRRF e ISS); nota de débito não tem. Em Impostos, só na receita bruta", atual: -retidos.atual, base: retidos.base === null ? null : -retidos.base, detalhe: centros((l, i) => -mesDoCentro(l, i, o).retencoes) });
  return montarQuadro(
    "De que é feito o faturamento",
    brutas,
    o.liquida ? "Faturamento (receita líquida)" : "Faturamento (receita bruta)",
    o.liquida ? "notas fiscais + notas de débito + medido sem nota − retenções" : "notas fiscais + notas de débito + medido sem nota",
    [], receita.atual,
    o.liquida ? "Só as notas fiscais têm retenção. Na receita bruta as retenções não saem do faturamento: entram em Impostos." : "As retenções não saem daqui: entram em Impostos, e o resultado operacional é o mesmo da receita líquida.",
    true,
  );
}

// ------------------------------------------------------------------------------------------------ a explicacao de um numero

export type DimensaoDaExplicacao = {
  id: "contrato" | "area" | "natureza" | "nucleo" | "centro" | "tipo" | "conta" | "vinculo" | "origem";
  rotulo: string;
  /** "maior" = quanto mais, melhor (faturamento, resultado); "menor" = quanto menos, melhor (custo). Define a cor da variacao de cada item. */
  sentido: "maior" | "menor";
  lista: Lista;
  /** A soma dos itens e' o numero que a tela mostra (ao centavo). */
  fecha: boolean;
};
export type Explicacao = {
  metrica: MetricaId;
  formato: "moeda" | "percentual";
  sentido: "maior" | "menor";
  atual: number | null;
  base: number | null;
  delta: number | null;
  pct: number | null;
  dimensoes: DimensaoDaExplicacao[];
  /** So' na margem: a decomposicao por contrato. */
  margem: ListaDeMargem | null;
  semBase: string | null;
  /** Onde esse numero se encaixa no todo (os impostos retidos, dos contratos e da empresa; o pessoal dos contratos e dos nucleos ADM); null quando nao ha. */
  quadro?: QuadroDaExplicacao | null;
};
export type EntradaDeExplicacao = {
  metrica: MetricaId;
  /** Os contratos do escopo (empresa, area ou cliente). */
  contratos: ReadonlyArray<LinhaDoResultado>;
  /** Os centros ADM do escopo; null = o escopo nao tem ADM (area ou cliente). */
  adm: ReadonlyArray<LinhaDoResultado> | null;
  /** Custo por conta de todos os centros, ja na base escolhida e com o desconto das notas de PJ. */
  custos: ReadonlyArray<ContratoCusto>;
  meses: ReadonlyArray<string>;
  tipo: TipoCusto;
  opcoes: Opcoes;
  periodo: PeriodoDaVariacao;
  /** PIS e COFINS divididos entre os contratos (padrao) ou cada imposto onde foi lancado: so' muda a explicacao dos impostos. */
  impostosNosContratos?: boolean;
};

const fechaCom = (lista: Lista, atual: number, base: number | null): boolean =>
  Math.abs(lista.total.atual - atual) < 0.005 && (base === null ? lista.total.base === null : lista.total.base !== null && Math.abs(lista.total.base - base) < 0.005);

/**
 * De que e' feito um numero e o que mudou nele. Cada dimensao e' uma forma de abrir o mesmo numero (por contrato, por conta, por tipo de custo...) e `fecha` diz se a soma dela
 * e' o numero da tela. Sem os centros que o numero precisa (ex.: custo ADM sem centros ADM) devolve null.
 */
export function explicar(e: EntradaDeExplicacao): Explicacao | null {
  const { metrica, contratos, adm, custos, meses, tipo, opcoes: o, periodo: per } = e;
  const todos = [...contratos, ...(adm ?? [])];
  const cabecalho = { semBase: per.semBase, margem: null as ListaDeMargem | null };
  const dim = (id: DimensaoDaExplicacao["id"], rotulo: string, sentido: "maior" | "menor", lista: Lista): DimensaoDaExplicacao => ({ id, rotulo, sentido, lista, fecha: true });
  const montar = (formatoMetrica: Explicacao["sentido"], dims: DimensaoDaExplicacao[]): Explicacao | null => {
    if (dims.length === 0) return null;
    const t = dims[0].lista.total;
    return {
      metrica, formato: "moeda", sentido: formatoMetrica, atual: t.atual, base: t.base, delta: t.delta, pct: t.pct, ...cabecalho,
      dimensoes: dims.map((d) => ({ ...d, fecha: fechaCom(d.lista, t.atual, t.base) })),
    };
  };
  const contasDe = (linhas: ReadonlyArray<LinhaDoResultado>) => contasDoEscopo(linhas, custos, meses, tipo, o, per);

  if (metrica === "fat") {
    if (contratos.length === 0) return null;
    const dims = [dim("contrato", "Por contrato", "maior", listaPorCentro(contratos, per, o, "faturamento"))];
    const areas = listaPorArea(contratos, per, o);
    if (areas.itens.length >= 2) dims.push(dim("area", "Por área", "maior", areas));
    const x = montar("maior", dims);
    return x ? { ...x, quadro: quadroDaReceita(e, per) } : null;
  }
  if (metrica === "ro") {
    if (contratos.length === 0) return null;
    return montar("maior", [dim("contrato", "Por contrato", "maior", listaPorCentro(contratos, per, o, "resultado")), dim("natureza", "Da receita ao resultado", "maior", listaDaNatureza(contratos, null, per, o))]);
  }
  if (metrica === "lucro") {
    if (!adm || adm.length === 0 || contratos.length === 0) return null;
    return montar("maior", [dim("natureza", "Da receita ao lucro", "maior", listaDaNatureza(contratos, adm, per, o)), dim("centro", "Por centro (contratos e núcleos ADM)", "maior", listaPorCentro(todos, per, o, "resultado"))]);
  }
  if (metrica === "adm") {
    if (!adm || adm.length === 0) return null;
    const contas = contasDe(adm);
    return montar("menor", [dim("nucleo", "Por núcleo", "menor", listaPorCentro(adm, per, o, "custoLiquido")), dim("tipo", "Por tipo de custo", "menor", listaPorTipo(contas)), dim("conta", "Por conta", "menor", listaPorConta(contas))]);
  }
  if (metrica === "custo") {
    if (todos.length === 0) return null;
    const contas = contasDe(todos);
    return montar("menor", [dim("centro", adm && contratos.length > 0 ? "Por centro (contratos e núcleos ADM)" : adm ? "Por núcleo" : "Por contrato", "menor", listaPorCentro(todos, per, o, "custo")), dim("tipo", "Por tipo de custo", "menor", listaPorTipo(contas)), dim("conta", "Por conta", "menor", listaPorConta(contas))]);
  }
  if (metrica === "pessoal") {
    // o pessoal dos contratos (o passo "Pessoal" da ponte): em CLT e PJ, de onde vem (lancado, timesheet e rateio ADM) e por contrato; o quadro mostra o dos nucleos ADM e o total da empresa
    if (!o.comPessoal || contratos.length === 0 || !contratos.some((l) => !!l.pessoal)) return null;
    const dims: DimensaoDaExplicacao[] = [];
    if (temAberturaDePj(contratos)) dims.push(dim("vinculo", "CLT e PJ", "menor", listaPorVinculo(contratos, per, o)));
    dims.push(dim("origem", "De onde vem", "menor", listaPorOrigemDePessoal(contratos, per, o)), dim("contrato", "Por contrato", "menor", listaPorCentro(contratos, per, o, "pessoal")));
    const x = montar("menor", dims);
    return x ? { ...x, quadro: quadroDoPessoal(contratos, adm, per, o) } : null;
  }
  if (metrica === "impostos") {
    // os impostos dos contratos (o passo "Impostos" da ponte): por contrato; o quadro mostra os retidos nas notas, os da empresa no ADM e o total
    if (contratos.length === 0 || !contratos.some((l) => !!l.impostos)) return null;
    const x = montar("menor", [dim("contrato", "Por contrato", "menor", listaPorCentro(contratos, per, o, "impostos"))]);
    return x ? { ...x, quadro: quadroDeImpostos(e, per) } : null;
  }
  // Os tres cartoes da segunda fileira (a empresa inteira: contratos e nucleos ADM somados; numa area ou cliente, so' os contratos). Cada lista fecha com o numero do cartao, ao centavo.
  if (metrica === "custos") {
    // custos de fornecedores e da operacao: sem os impostos e sem o pessoal, que tem cartao proprio (as contas de imposto e de pessoal saem da lista por conta e por tipo)
    if (todos.length === 0) return null;
    const contas = contasDe(todos).filter((c) => c.grupoCodigo !== ID_IMPOSTOS && c.grupoCodigo !== ID_PESSOAL);
    return montar("menor", [dim("centro", adm && contratos.length > 0 ? "Por centro (contratos e núcleos ADM)" : adm ? "Por núcleo" : "Por contrato", "menor", listaPorCentro(todos, per, o, "custosOperacao")), dim("tipo", "Por tipo de custo", "menor", listaPorTipo(contas)), dim("conta", "Por conta", "menor", listaPorConta(contas))]);
  }
  if (metrica === "impostosTotal") {
    // os impostos dos contratos (PIS e COFINS divididos) mais os da empresa no ADM; o quadro mostra tambem os retidos pelo cliente, que ja saem da receita liquida
    if (todos.length === 0 || !todos.some((l) => !!l.impostos)) return null;
    const x = montar("menor", [dim("centro", adm && contratos.length > 0 ? "Por centro (contratos e núcleos ADM)" : adm ? "Por núcleo" : "Por contrato", "menor", listaPorCentro(todos, per, o, "impostos"))]);
    return x ? { ...x, quadro: quadroDeImpostos(e, per, true) } : null;
  }
  if (metrica === "pessoalTotal") {
    // CLT e PJ juntos, nos contratos e nos nucleos: o timesheet e o rateio ADM so' mudam o custo de lugar, entao o total da empresa e' o mesmo com eles ligados ou desligados
    if (!o.comPessoal || todos.length === 0 || !todos.some((l) => !!l.pessoal)) return null;
    const dims: DimensaoDaExplicacao[] = [];
    if (temAberturaDePj(todos)) dims.push(dim("vinculo", "CLT e PJ", "menor", listaPorVinculo(todos, per, o)));
    dims.push(dim("centro", adm && contratos.length > 0 ? "Por centro (contratos e núcleos ADM)" : adm ? "Por núcleo" : "Por contrato", "menor", listaPorCentro(todos, per, o, "pessoal")));
    const x = montar("menor", dims);
    return x ? { ...x, quadro: quadroDoPessoal(contratos, adm, per, o, true) } : null;
  }
  // margem: o numero e' uma razao, entao a decomposicao e' por contrato (em pontos percentuais) e nao ha lista em reais; abaixo dela, de que e' feito o resultado (a conta da margem)
  if (contratos.length === 0) return null;
  const m = listaDeMargem(contratos, per, o);
  const natureza = listaDaNatureza(contratos, null, per, o);
  const resultadoFecha = fechaCom(natureza, m.resultado.atual, m.resultado.base);
  return {
    metrica, formato: "percentual", sentido: "maior", atual: m.atual, base: m.base, delta: m.delta, pct: null,
    dimensoes: [{ id: "natureza", rotulo: "Da receita ao resultado", sentido: "maior", lista: natureza, fecha: resultadoFecha }], margem: m, semBase: per.semBase,
  };
}

// ------------------------------------------------------------------------------------------------ ordenacao

const porNome = (a: ItemDeVariacao, b: ItemDeVariacao): number => a.rotulo.localeCompare(b.rotulo, "pt-BR");

/** As maiores altas (delta > 0, da maior para a menor) e as maiores quedas (delta < 0, da maior queda para a menor) entre os itens. */
export function altasEQuedas(itens: ReadonlyArray<ItemDeVariacao>): { altas: ItemDeVariacao[]; quedas: ItemDeVariacao[] } {
  const comDelta = itens.filter((x) => x.delta !== null && Math.abs(x.delta) >= 0.005);
  return {
    altas: comDelta.filter((x) => (x.delta as number) > 0).sort((a, b) => (b.delta as number) - (a.delta as number) || porNome(a, b)),
    quedas: comDelta.filter((x) => (x.delta as number) < 0).sort((a, b) => (a.delta as number) - (b.delta as number) || porNome(a, b)),
  };
}

/** Do maior para o menor valor no periodo (a composicao). */
export const porValor = (itens: ReadonlyArray<ItemDeVariacao>): ItemDeVariacao[] => [...itens].sort((a, b) => Math.abs(b.atual) - Math.abs(a.atual) || porNome(a, b));
/** Do que mais mudou (em modulo) para o que menos mudou. */
export const porImpacto = (itens: ReadonlyArray<ItemDeVariacao>): ItemDeVariacao[] => [...itens].sort((a, b) => Math.abs(b.delta ?? 0) - Math.abs(a.delta ?? 0) || porNome(a, b));
