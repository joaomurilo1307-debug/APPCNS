// Rito de Gestao, aba "Resultado geral": de que e' feito o caminho do faturamento ate o lucro, mes a mes (PURO, sem banco). Os numeros saem dos MESMOS motores do resto do Rito (`resumir` e
// `somaInformativa`, do Resultado Operacional): custos, impostos e pessoal, cada um nos contratos e nos nucleos ADM; a soma dos dois e' o que a empresa gastou naquela coisa. A conta fecha:
//   faturamento - custos - impostos - pessoal = lucro          (empresa: contratos e ADM)
//   faturamento - custos - impostos - pessoal = resultado      (area ou cliente: so' os contratos)
// Os custos do ADM saem do proprio custo ADM da tela (custos do ADM = custo ADM - impostos - pessoal), entao a soma nunca depende de um arredondamento diferente do dos cartoes.

import { resumir, retencoesDentroDosImpostos, somaInformativa, type LinhaDoResultado, type Opcoes } from "../resultado/calculo";
import { mesesDoAno } from "./calculos";
import { pjDoPessoal } from "./variacao";

const arred = (v: number): number => Math.round(v * 100) / 100 || 0;
const doze = (f: (i: number) => number): number[] => Array.from({ length: 12 }, (_, i) => f(i));

/** Uma coisa que sai do faturamento, mes a mes: o que ficou nos contratos, o que ficou nos nucleos ADM (zero quando o escopo nao tem ADM) e a soma dos dois. */
export type CustoPorOnde = { contratos: number[]; adm: number[]; total: number[] };
export type PessoalPorOnde = CustoPorOnde & {
  /** CLT e PJ do total (contratos e ADM); null = a API nao trouxe a abertura do PJ. CLT + PJ = total, ao centavo. */
  clt: number[] | null;
  pj: number[] | null;
};

/** O faturamento (receita bruta) aberto em notas fiscais, notas de debito e medido ainda sem nota, mes a mes: a soma das tres e' a receita bruta, ao centavo. */
export type ComposicaoDaReceita = { notasFiscais: number[]; notasDeDebito: number[]; semNota: number[] };

export type PartesDoAno = {
  ano: number;
  /** A receita considerada e' a liquida? Na receita bruta as retencoes entram nos IMPOSTOS (o resultado e' o mesmo da liquida). */
  liquida: boolean;
  receitaBruta: number[];
  retencoes: number[];
  /** A receita considerada (liquida ou bruta): o faturamento da tela. */
  faturamento: number[];
  /** O faturamento em notas fiscais + notas de debito + medido sem nota; null = a API nao trouxe a abertura (ou ela nao fecha com a receita bruta). */
  composicaoDaReceita: ComposicaoDaReceita | null;
  /** Custos de fornecedores e da operacao, sem os impostos e sem o pessoal. */
  custos: CustoPorOnde;
  /** null = esta visao nao separa os impostos (ficam dentro dos custos). Na receita bruta incluem as retencoes das notas (veja `retidos`). */
  impostos: CustoPorOnde | null;
  /** Na receita bruta: a parte dos `impostos` que e' retencao das notas (o resto sao os impostos dos contratos e da empresa); null na receita liquida (elas ja saem do faturamento). */
  retidos: CustoPorOnde | null;
  /** null = sem pessoal na conta (sem acesso ou "antes do pessoal"). */
  pessoal: PessoalPorOnde | null;
};

const vazia = (): CustoPorOnde => ({ contratos: doze(() => 0), adm: doze(() => 0), total: doze(() => 0) });

/**
 * `contratos` = os centros de contrato do escopo; `adm` = os centros administrativos (ou null quando o escopo nao tem ADM: area, cliente). `meses` = os meses da API; os 12 meses de `ano` que nao
 * existem nela ficam em zero (a tela mostra "–" neles pelo `temDado` do realizado).
 */
export function partesDoAno(contratos: ReadonlyArray<LinhaDoResultado>, adm: ReadonlyArray<LinhaDoResultado> | null, meses: ReadonlyArray<string>, ano: number, o: Opcoes): PartesDoAno {
  const posicao = mesesDoAno(ano).map((m) => meses.indexOf(m));
  const todos = [...contratos, ...(adm ?? [])];
  const comImpostos = todos.some((l) => !!l.impostos);
  const comPessoal = o.comPessoal && todos.some((l) => !!l.pessoal);
  const comAberturaDePj = comPessoal && todos.some((l) => !!l.pj);
  const comRetidos = todos.some((l) => !!l.retencoesNosImpostos);
  const comNotas = contratos.some((l) => !!l.nf && !!l.nd);
  const receitaBruta = doze(() => 0);
  const retencoes = doze(() => 0);
  const faturamento = doze(() => 0);
  const custos = vazia();
  const impostos = vazia();
  const retidos = vazia();
  const pessoal = vazia();
  const clt = doze(() => 0);
  const pj = doze(() => 0);
  const notasFiscais = doze(() => 0);
  const notasDeDebito = doze(() => 0);
  const semNota = doze(() => 0);
  let notasFecham = true;
  posicao.forEach((p, i) => {
    if (p < 0) return;
    const c = resumir(contratos, [p], o);
    receitaBruta[i] = c.receita;
    retencoes[i] = c.retencoes;
    faturamento[i] = c.base;
    if (comNotas) {
      notasFiscais[i] = somaInformativa(contratos, [p], "nf");
      notasDeDebito[i] = somaInformativa(contratos, [p], "nd");
      semNota[i] = somaInformativa(contratos, [p], "semNota");
      // a abertura so' vale se as tres partes fecham com a receita bruta (senao a tela nao mostra uma abertura que nao bate)
      if (Math.abs(arred(notasFiscais[i] + notasDeDebito[i] + semNota[i]) - c.receita) >= 0.01) notasFecham = false;
    }
    if (comRetidos) {
      retidos.contratos[i] = retencoesDentroDosImpostos(contratos, [p]);
      retidos.adm[i] = adm ? retencoesDentroDosImpostos(adm, [p]) : 0;
      retidos.total[i] = arred(retidos.contratos[i] + retidos.adm[i]);
    }
    const impostoC = comImpostos ? somaInformativa(contratos, [p], "impostos") : 0;
    custos.contratos[i] = arred(c.custo - impostoC);
    impostos.contratos[i] = impostoC;
    pessoal.contratos[i] = comPessoal ? c.pessoal : 0;
    let impostoA = 0;
    let pessoalA = 0;
    if (adm) {
      const a = resumir(adm, [p], o);
      const custoAdm = arred(-a.resultado);
      impostoA = comImpostos ? somaInformativa(adm, [p], "impostos") : 0;
      pessoalA = comPessoal ? a.pessoal : 0;
      custos.adm[i] = arred(custoAdm - impostoA - pessoalA);
    }
    impostos.adm[i] = impostoA;
    pessoal.adm[i] = pessoalA;
    custos.total[i] = arred(custos.contratos[i] + custos.adm[i]);
    impostos.total[i] = arred(impostos.contratos[i] + impostos.adm[i]);
    pessoal.total[i] = arred(pessoal.contratos[i] + pessoal.adm[i]);
    if (comAberturaDePj) {
      pj[i] = arred((pjDoPessoal(contratos, [p], o) ?? 0) + (adm ? pjDoPessoal(adm, [p], o) ?? 0 : 0));
      clt[i] = arred(pessoal.total[i] - pj[i]);
    }
  });
  return {
    ano, liquida: o.liquida, receitaBruta, retencoes, faturamento, custos,
    composicaoDaReceita: comNotas && notasFecham ? { notasFiscais, notasDeDebito, semNota } : null,
    impostos: comImpostos ? impostos : null,
    retidos: comRetidos && comImpostos ? retidos : null,
    pessoal: comPessoal ? { ...pessoal, clt: comAberturaDePj ? clt : null, pj: comAberturaDePj ? pj : null } : null,
  };
}

/** A conta da diretoria em centavos inteiros: o que sobra de `inicio` depois de tirar as `saidas`, menos o `resultado` que a tela mostra. Zero = fecha ao centavo. */
export function diferencaDaConta(inicio: number, saidas: ReadonlyArray<number>, resultado: number): number {
  const c = (v: number): number => Math.round(v * 100);
  return c(inicio) - saidas.reduce((s, v) => s + c(v), 0) - c(resultado);
}
