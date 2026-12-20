// Rito de Gestao: a ponte "da receita ao lucro" do periodo (PURA). Cada passo sai do MESMO motor do Resultado Operacional (`resumir` e `somaInformativa`), com as mesmas opcoes da tela,
// entao a ponte do Rito e' a "Da receita ao resultado" do Resultado Operacional, com o custo ADM e o lucro no fim.

import { margemDe, resumir, somaInformativa, type LinhaDoResultado, type Opcoes } from "../resultado/calculo";

export type PassoDaPonte = {
  id: "receita" | "retencoes" | "liquida" | "custos" | "impostos" | "pessoal" | "resultado" | "adm" | "lucro";
  rotulo: string;
  /** Sempre o valor do passo como ele e': um "menos" positivo e' o que sai da receita. */
  valor: number;
  tipo: "total" | "subtotal" | "menos";
  dica?: string;
  /** Quanto o passo pesa na receita considerada (liquida ou bruta, conforme a opcao); null sem receita. */
  pct: number | null;
};

const arred = (v: number): number => Math.round(v * 100) / 100 || 0;

/**
 * `contratos` = os centros de contrato do escopo; `adm` = os centros administrativos (ou null quando o escopo nao tem ADM: area, cliente). `idx` = os meses do periodo.
 * Sem `adm` a ponte termina no resultado operacional; com `adm` ela segue ate o lucro, que e' o resultado de todos os centros somados.
 */
export function ponteDoAno(contratos: ReadonlyArray<LinhaDoResultado>, adm: ReadonlyArray<LinhaDoResultado> | null, idx: ReadonlyArray<number>, o: Opcoes): PassoDaPonte[] {
  const r = resumir(contratos, idx, o);
  const pct = (v: number): number | null => margemDe(v, r.base);
  const imposto = arred(somaInformativa(contratos, idx, "impostos"));
  const passos: PassoDaPonte[] = [{ id: "receita", rotulo: "Receita bruta", valor: r.receita, tipo: "total", pct: pct(r.receita) }];
  if (o.liquida) {
    passos.push({ id: "retencoes", rotulo: "Retenções", valor: r.retencoes, tipo: "menos", dica: "impostos retidos pelo cliente nas notas fiscais", pct: pct(r.retencoes) });
    passos.push({ id: "liquida", rotulo: "Receita líquida", valor: r.receitaLiquida, tipo: "subtotal", pct: pct(r.receitaLiquida) });
  }
  const custos = arred(r.custo - imposto);
  passos.push({ id: "custos", rotulo: "Custos", valor: custos, tipo: "menos", dica: Math.abs(imposto) >= 0.005 ? "fornecedores e operação, sem os impostos da empresa" : "fornecedores e operação", pct: pct(custos) });
  if (Math.abs(imposto) >= 0.005) passos.push({ id: "impostos", rotulo: "Impostos", valor: imposto, tipo: "menos", dica: "PIS, COFINS e outros impostos que a empresa paga, na parte que cabe a estes contratos", pct: pct(imposto) });
  if (o.comPessoal) passos.push({ id: "pessoal", rotulo: "Pessoal", valor: r.pessoal, tipo: "menos", dica: "folha CLT, encargos, provisões e PJ da sede", pct: pct(r.pessoal) });
  passos.push({ id: "resultado", rotulo: "Resultado operacional", valor: r.resultado, tipo: adm ? "subtotal" : "total", dica: "antes do custo ADM", pct: pct(r.resultado) });
  if (adm) {
    const custoAdm = arred(-resumir(adm, idx, o).resultado);
    passos.push({ id: "adm", rotulo: "Custo ADM", valor: custoAdm, tipo: "menos", dica: "custos e pessoal dos centros administrativos", pct: pct(custoAdm) });
    const lucro = arred(r.resultado - custoAdm);
    passos.push({ id: "lucro", rotulo: "Lucro", valor: lucro, tipo: "total", pct: pct(lucro) });
  }
  return passos;
}
