// Composicao do resultado (PURO, so' calculo): de onde vem o resultado de um centro, de uma area ou da empresa e o que mudou entre dois periodos (ou mes a mes).
// Receita bruta - retencoes = receita liquida; custos de fornecedores e da operacao (abertos por tipo de conta do Senior); impostos da empresa; custo de pessoal (pessoas lancadas no centro,
// timesheet e rateio ADM); resultado. Os numeros sao os MESMOS de `resumir`/`mesDoCentro`: nada e' recalculado por fora, e as linhas fecham com o resultado ao centavo.

import { linhasDoContrato, type ContratoCusto, type TipoCusto } from "../custos/agregacao";
import { CODIGOS_OUTROS_IMPOSTOS, CODIGOS_PIS_COFINS } from "./impostos";
import { CENTROS_JUNTOS, mesDoCentro, type LinhaDoResultado, type Opcoes } from "./calculo";

const arred = (v: number) => Math.round(v * 100) / 100 || 0;
const CODIGOS_IMPOSTO = new Set<number>([...Array.from(CODIGOS_PIS_COFINS), ...Array.from(CODIGOS_OUTROS_IMPOSTOS)]);
const relevante = (v: number) => Math.abs(v) >= 0.005;

// O grupo "Pessoal" do plano financeiro do Senior (contas a pagar) nao e' a folha: a folha CLT e os PJ da sede estao em "Custo de pessoal". O rotulo deixa isso claro.
const ehGrupoPessoal = (nome: string) => nome.trim().toLowerCase() === "pessoal";
const rotuloDoTipo = (nome: string) => (ehGrupoPessoal(nome) ? "Pessoal · contas a pagar (fora da folha)" : nome);
const dicaDoTipo = (nome: string) =>
  ehGrupoPessoal(nome)
    ? "Contas do grupo Pessoal do plano financeiro do Senior, pagas como contas a pagar. A folha CLT e os PJ da sede lançados pelo DP estão em Custo de pessoal."
    : "Tipo de conta do plano financeiro do Senior.";

export type LinhaDaComposicao = {
  id: string;
  rotulo: string;
  nivel: 0 | 1;
  /** "receita": subir e' bom; "custo": subir e' ruim; "neutro": so' informa. */
  sentido: "receita" | "custo" | "neutro";
  destaque?: "subtotal" | "resultado";
  /** Uma coluna por periodo pedido. */
  valores: number[];
  /** Nas linhas de detalhe: de qual linha principal vem ("Custos" ou "Pessoal"). */
  pai?: string;
  /** A linha principal tem detalhes logo abaixo. */
  comDetalhe?: boolean;
  /** Linha de saida de custo (valores negativos): diminuir a saida nao e' "custo que subiu", entao ela nao entra em "o que mais subiu". */
  ignorarNasAltas?: boolean;
  dica?: string;
};

export type Composicao = {
  linhas: LinhaDaComposicao[];
  /** Receita considerada (liquida ou bruta) de cada periodo: a base do "% da receita" e da margem. */
  base: number[];
};

export type GrupoDeCusto = { codigo: string; nome: string; serie: number[] };

/**
 * Custos dos `contratos` (ja na base escolhida: data de pagamento ou competencia) por tipo de conta do plano do Senior, mes a mes. Mesmos filtros e mesmas contas de `serieDeCustoContrato`
 * (a conta cujo total no ano e' zero fica fora). Nos centros de `semImpostos` as contas de imposto ficam de fora: a tela mostra o imposto numa linha propria.
 */
export function custosPorGrupo(contratos: ReadonlyArray<ContratoCusto>, meses: ReadonlyArray<string>, tipo: TipoCusto, semImpostos: ReadonlySet<string>): GrupoDeCusto[] {
  const filtros = { de: meses[0] ?? "", ate: meses[meses.length - 1] ?? "", tipo, grupo: "todos" };
  const mapa = new Map<string, GrupoDeCusto>();
  for (const c of contratos) {
    for (const l of linhasDoContrato(c, filtros, meses).filter((x) => x.total !== 0)) {
      if (semImpostos.has(c.codccu) && l.conta.codigo !== null && CODIGOS_IMPOSTO.has(l.conta.codigo)) continue;
      let g = mapa.get(l.conta.grupoCodigo);
      if (!g) {
        g = { codigo: l.conta.grupoCodigo, nome: l.conta.grupoNome, serie: meses.map(() => 0) };
        mapa.set(g.codigo, g);
      }
      const alvo = g;
      l.serie.forEach((v, i) => { alvo.serie[i] += v; });
    }
  }
  return Array.from(mapa.values()).map((g) => ({ ...g, serie: g.serie.map(arred) }));
}

export type EntradaComposicao = {
  /** Os centros do escopo (empresa, area ou um contrato so'). */
  linhas: ReadonlyArray<LinhaDoResultado>;
  /** Custo por conta de todos os centros, ja na base escolhida; a funcao pega os do escopo. */
  contratos: ReadonlyArray<ContratoCusto>;
  meses: ReadonlyArray<string>;
  tipo: TipoCusto;
  opcoes: Opcoes;
  /** Cada periodo = indices dos meses (ex.: [periodo atual, periodo anterior], ou um periodo por mes). */
  periodos: ReadonlyArray<ReadonlyArray<number>>;
  /** Quantos tipos de custo mostrar antes de juntar o resto em "Demais tipos de custo". */
  maxTipos?: number;
};

/** Codigos dos centros de custo de uma linha (210 + 230 e' uma linha so' feita de dois centros). */
const partesDa = (l: LinhaDoResultado): string[] => (l.codccu === CENTROS_JUNTOS.codigo ? [...CENTROS_JUNTOS.partes] : [l.codccu]);

export function montarComposicao(e: EntradaComposicao): Composicao {
  const { linhas, opcoes, periodos, meses } = e;
  const maxTipos = e.maxTipos ?? 6;
  const soma = (f: (l: LinhaDoResultado, i: number) => number): number[] => periodos.map((p) => arred(linhas.reduce((s, l) => s + p.reduce((t, i) => t + f(l, i), 0), 0)));
  const mes = (l: LinhaDoResultado, i: number) => mesDoCentro(l, i, opcoes);

  const receita = soma((l, i) => mes(l, i).receita);
  const retencoes = soma((l, i) => mes(l, i).retencoes);
  const base = receita.map((v, k) => (opcoes.liquida ? arred(v - retencoes[k]) : v));
  const custoTotal = soma((l, i) => mes(l, i).custo);
  const impostosTotais = soma((l, i) => l.impostos?.[i] ?? 0);
  // receita bruta no Rito: as retencoes das notas estao dentro do custo e dos impostos do centro; aqui elas viram uma linha propria e o resto dos impostos e' o da empresa
  const retidos = soma((l, i) => (l.retencoesNosImpostos ? mes(l, i).retencoes : 0));
  const impostos = impostosTotais.map((v, k) => arred(v - retidos[k]));
  const custos = custoTotal.map((v, k) => arred(v - impostosTotais[k]));
  const pessoal = soma((l, i) => mes(l, i).pessoal);
  const comPessoal = opcoes.comPessoal && linhas.some((l) => !!l.pessoal);
  const resultado = base.map((v, k) => arred(v - custoTotal[k] - pessoal[k]));

  const out: LinhaDaComposicao[] = [];
  out.push({ id: "receita", rotulo: "Receita bruta", nivel: 0, sentido: "receita", valores: receita, dica: "Medição faturada em nota fiscal + notas de débito + o medido ainda sem nota." });
  if (opcoes.liquida) {
    out.push({ id: "retencoes", rotulo: "(−) Retenções", nivel: 0, sentido: "neutro", valores: retencoes, dica: "Impostos retidos pelo cliente nas notas fiscais (valor bruto da nota menos o líquido)." });
    out.push({ id: "receita-liquida", rotulo: "= Receita líquida", nivel: 0, sentido: "receita", destaque: "subtotal", valores: base });
  }

  // custos de fornecedores e da operacao, abertos por tipo de conta
  const codigos = new Set<string>(linhas.flatMap(partesDa));
  const semImpostos = new Set<string>(linhas.filter((l) => l.impostos !== undefined).flatMap(partesDa));
  const tipos = custosPorGrupo(e.contratos.filter((c) => codigos.has(c.codccu)), meses, e.tipo, semImpostos)
    .map((g) => ({ g, v: periodos.map((p) => arred(p.reduce((s, i) => s + (g.serie[i] ?? 0), 0))) }))
    .filter((x) => x.v.some(relevante))
    .sort((a, b) => b.v.reduce((s, n) => s + Math.abs(n), 0) - a.v.reduce((s, n) => s + Math.abs(n), 0));
  const principais = tipos.slice(0, maxTipos);
  const demais = custos.map((v, k) => arred(v - principais.reduce((s, x) => s + x.v[k], 0)));
  const temDemais = demais.some(relevante);
  out.push({
    id: "custos", rotulo: "(−) Custos de fornecedores e da operação", nivel: 0, sentido: "custo", valores: custos, comDetalhe: principais.length > 0,
    dica: "Custo realizado no Senior (pago a fornecedores e à operação do contrato), sem os impostos da empresa e sem o pessoal. Aberto por tipo de conta.",
  });
  for (const x of principais) out.push({ id: `custo-${x.g.codigo}`, rotulo: rotuloDoTipo(x.g.nome), nivel: 1, sentido: "custo", valores: x.v, pai: "Custos", dica: dicaDoTipo(x.g.nome) });
  if (principais.length > 0 && temDemais) out.push({ id: "custo-demais", rotulo: "Demais tipos de custo", nivel: 1, sentido: "custo", valores: demais, pai: "Custos" });

  if (retidos.some(relevante)) {
    out.push({ id: "retidos", rotulo: "(−) Impostos retidos pelo cliente nas notas", nivel: 0, sentido: "custo", valores: retidos, dica: "Na receita bruta, o que o cliente retém nas notas fiscais (ISS, INSS, PIS, COFINS, IRRF...) entra aqui, em impostos. Na receita líquida esse valor já sai da receita." });
  }
  if (impostos.some(relevante)) {
    out.push({ id: "impostos", rotulo: "(−) Impostos da empresa", nivel: 0, sentido: "custo", valores: impostos, dica: "PIS, COFINS, IRPJ, CSLL, IPTU e taxas que a empresa paga por conta própria. Com a opção “Nos contratos”, o PIS e a COFINS são divididos entre os contratos pela receita de cada mês e os demais vão para o ADM Financeiro." });
  }

  if (comPessoal) {
    const parte = (campo: "timesheet" | "rateioAdm", tipoDeParte: "liquido" | "recebido" | "enviado"): number[] =>
      soma((l, i) => {
        if (!l.pessoal) return 0;
        const v = l[campo]?.[i] ?? 0;
        return tipoDeParte === "liquido" ? v : tipoDeParte === "recebido" ? Math.max(0, v) : Math.min(0, v);
      });
    const tsLiquido = parte("timesheet", "liquido");
    const radLiquido = parte("rateioAdm", "liquido");
    const proprio = pessoal.map((v, k) => arred(v - tsLiquido[k] - radLiquido[k]));
    const unico = linhas.length === 1;
    const detalhes: LinhaDaComposicao[] = [
      { id: "pessoal-proprio", rotulo: unico ? "Pessoas lançadas neste centro (folha CLT e PJ da sede)" : "Pessoas lançadas nos centros (folha CLT e PJ da sede)", nivel: 1, sentido: "custo", valores: proprio, pai: "Pessoal", dica: "O custo das pessoas que estão lançadas no centro, antes de qualquer divisão por timesheet ou rateio ADM." },
    ];
    const rotulos = {
      timesheet: { liquido: "Timesheet: horas deste centro em outros contratos (−) e de outros centros aqui (+)", recebido: "Timesheet: custo recebido de outros centros", enviado: "Timesheet: custo enviado a outros centros", dica: "Quem faz timesheet tem o custo dividido pelas horas aprovadas em cada contrato." },
      rateioAdm: { liquido: "Rateio ADM: parte do custo dos núcleos ADM", recebido: "Rateio ADM: custo recebido dos núcleos ADM", enviado: "Rateio ADM: custo enviado aos contratos", dica: "O custo de pessoal dos núcleos ADM é dividido entre os contratos: 60% pelo número de pessoas e 40% pelo faturamento." },
    } as const;
    for (const campo of ["timesheet", "rateioAdm"] as const) {
      const r = rotulos[campo];
      if (unico) {
        const v = parte(campo, "liquido");
        if (v.some(relevante)) detalhes.push({ id: `pessoal-${campo}`, rotulo: r.liquido, nivel: 1, sentido: "custo", valores: v, pai: "Pessoal", dica: r.dica });
      } else {
        const rec = parte(campo, "recebido");
        const env = parte(campo, "enviado");
        if (rec.some(relevante)) detalhes.push({ id: `pessoal-${campo}-recebido`, rotulo: r.recebido, nivel: 1, sentido: "custo", valores: rec, pai: "Pessoal", dica: r.dica });
        if (env.some(relevante)) detalhes.push({ id: `pessoal-${campo}-enviado`, rotulo: r.enviado, nivel: 1, sentido: "custo", valores: env, pai: "Pessoal", dica: r.dica, ignorarNasAltas: true });
      }
    }
    out.push({ id: "pessoal", rotulo: "(−) Custo de pessoal", nivel: 0, sentido: "custo", valores: pessoal, comDetalhe: true, dica: "Folha CLT, encargos, provisões, pró-labore e PJ da sede lançados pelo DP." });
    out.push(...detalhes);
  }

  out.push({ id: "resultado", rotulo: "= Resultado", nivel: 0, sentido: "receita", destaque: "resultado", valores: resultado });
  return { linhas: out, base };
}

export type Alta = { rotulo: string; pai?: string; atual: number; anterior: number; delta: number; pct: number | null };

/**
 * As linhas de custo que mais SUBIRAM do periodo anterior (coluna `colAnterior`, padrao 1) para o atual (coluna `colAtual`, padrao 0), em reais. So' as linhas folha (as que nao tem
 * detalhe logo abaixo).
 */
export function maioresAltas(c: Composicao, n = 3, colAtual = 0, colAnterior = 1): Alta[] {
  return c.linhas
    .filter((l) => l.sentido === "custo" && !l.comDetalhe && !l.ignorarNasAltas && l.valores.length > Math.max(colAtual, colAnterior))
    .map((l) => {
      const atual = l.valores[colAtual];
      const anterior = l.valores[colAnterior];
      return { rotulo: l.rotulo, pai: l.pai, atual, anterior, delta: arred(atual - anterior), pct: Math.abs(anterior) >= 0.005 ? (atual - anterior) / Math.abs(anterior) : null };
    })
    .filter((x) => x.delta >= 1)
    .sort((a, b) => b.delta - a.delta)
    .slice(0, n);
}

export type ModoComparacao = "periodo" | "ultimos3" | "ultimo";
/** Uma comparacao possivel: indices dos meses do recorte atual e do anterior (mesmo tamanho). */
export type Comparacao = { modo: ModoComparacao; rotulo: string; atual: number[]; anterior: number[] };

const faixa = (de: number, n: number): number[] => Array.from({ length: n }, (_, k) => de + k);

/**
 * As comparacoes que cabem no periodo escolhido na tela (`idx` = indices dos meses, em ordem); a primeira e' a que a tela abre:
 *  - "periodo": o periodo inteiro contra o anterior do mesmo tamanho (so' existe se o anterior nao comecar antes do primeiro mes);
 *  - "ultimos3": os 3 ultimos meses fechados do periodo contra os 3 meses antes deles (os 3 atuais tem que estar dentro do periodo);
 *  - "ultimo": o ultimo mes fechado do periodo contra o mes anterior.
 * O mes em andamento (`mesParcial`) nao entra em "ultimos3" nem em "ultimo": ainda nao fechou. Comparacao igual a outra ja listada nao se repete.
 * Assim, mesmo no periodo padrao (do primeiro mes ao ultimo fechado, que nao tem "periodo anterior"), sempre ha o que comparar.
 */
export function comparacoesPossiveis(meses: ReadonlyArray<string>, idx: ReadonlyArray<number>, mesParcial: string): Comparacao[] {
  const n = idx.length;
  if (n === 0) return [];
  const out: Comparacao[] = [];
  const jaTem = (atual: number[]) => out.some((o) => o.atual.length === atual.length && o.atual.every((v, k) => v === atual[k]));
  if (idx[0] - n >= 0) out.push({ modo: "periodo", rotulo: "Período escolhido × período anterior", atual: [...idx], anterior: faixa(idx[0] - n, n) });
  const fechados = idx.filter((i) => meses[i] !== mesParcial);
  if (fechados.length === 0) return out;
  const ultimo = fechados[fechados.length - 1];
  const tres = faixa(ultimo - 2, 3);
  if (ultimo - 5 >= 0 && tres.every((i) => idx.includes(i)) && !jaTem(tres)) out.push({ modo: "ultimos3", rotulo: "Últimos 3 meses × 3 meses antes", atual: tres, anterior: faixa(ultimo - 5, 3) });
  if (ultimo - 1 >= 0 && !jaTem([ultimo])) out.push({ modo: "ultimo", rotulo: "Último mês × mês anterior", atual: [ultimo], anterior: [ultimo - 1] });
  return out;
}
