// Rito de Gestao: a ponte "da receita ao lucro" do periodo (PURA). Cada passo sai do MESMO motor do Resultado Operacional (`resumir` e `somaInformativa`), com as mesmas opcoes da tela,
// entao a ponte do Rito e' a "Da receita ao resultado" do Resultado Operacional, com o custo ADM e o lucro no fim.

import { margemDe, resumir, retencoesDentroDosImpostos, somaInformativa, type LinhaDoResultado, type Opcoes } from "../resultado/calculo";
import { pjDoPessoal, type MetricaId } from "./variacao";

/** Uma parte de um passo (CLT e PJ no pessoal; custos dos nucleos e impostos da empresa no custo ADM): a soma das partes e' o valor do passo, ao centavo. */
export type ParteDoPasso = { rotulo: string; valor: number; pct: number | null };

export type PassoDaPonte = {
  id: "receita" | "retencoes" | "liquida" | "custos" | "impostos" | "pessoal" | "resultado" | "adm" | "lucro";
  rotulo: string;
  /** Sempre o valor do passo como ele e': um "menos" positivo e' o que sai da receita. */
  valor: number;
  tipo: "total" | "subtotal" | "menos";
  dica?: string;
  /** Quanto o passo pesa na receita considerada (liquida ou bruta, conforme a opcao); null sem receita. */
  pct: number | null;
  /** Do que o passo e' feito, logo abaixo dele na ponte (nao muda o passo: so' mostra cada coisa no seu lugar). */
  partes?: ParteDoPasso[];
};

const arred = (v: number): number => Math.round(v * 100) / 100 || 0;

/**
 * Que gaveta "de onde vem este numero" abre um passo da ponte: so' onde o numero da gaveta e' o MESMO do passo (a receita que a tela usa, os impostos e o pessoal dos contratos, o resultado
 * operacional, o custo ADM e o lucro). Retencoes e custos continuam sem gaveta propria: aparecem em "Da receita ao resultado" (abrir "custo total" para eles mostraria outro numero).
 */
export function metricaDoPasso(id: PassoDaPonte["id"], passos: ReadonlyArray<PassoDaPonte>): MetricaId | null {
  const liquida = passos.some((p) => p.id === "liquida");
  if (id === "liquida") return "fat";
  if (id === "receita") return liquida ? null : "fat";
  if (id === "impostos") return "impostos";
  if (id === "pessoal") return "pessoal";
  if (id === "resultado") return "ro";
  if (id === "adm") return "adm";
  if (id === "lucro") return "lucro";
  return null;
}

/**
 * `contratos` = os centros de contrato do escopo; `adm` = os centros administrativos (ou null quando o escopo nao tem ADM: area, cliente). `idx` = os meses do periodo.
 * Sem `adm` a ponte termina no resultado operacional; com `adm` ela segue ate o lucro, que e' o resultado de todos os centros somados.
 * `impostosNosContratos` (padrao da tela): PIS e COFINS divididos entre os contratos; false = cada imposto onde o Senior o lancou (so' muda o texto de ajuda do passo).
 */
export function ponteDoAno(contratos: ReadonlyArray<LinhaDoResultado>, adm: ReadonlyArray<LinhaDoResultado> | null, idx: ReadonlyArray<number>, o: Opcoes, impostosNosContratos = true): PassoDaPonte[] {
  const r = resumir(contratos, idx, o);
  const pct = (v: number): number | null => margemDe(v, r.base);
  const imposto = arred(somaInformativa(contratos, idx, "impostos"));
  const passos: PassoDaPonte[] = [{ id: "receita", rotulo: "Receita bruta", valor: r.receita, tipo: "total", pct: pct(r.receita) }];
  if (o.liquida) {
    passos.push({ id: "retencoes", rotulo: "Retenções", valor: r.retencoes, tipo: "menos", dica: "impostos retidos pelo cliente nas notas fiscais", pct: pct(r.retencoes) });
    passos.push({ id: "liquida", rotulo: "Receita líquida", valor: r.receitaLiquida, tipo: "subtotal", pct: pct(r.receitaLiquida) });
  }
  const custos = arred(r.custo - imposto);
  passos.push({ id: "custos", rotulo: "Custos", valor: custos, tipo: "menos", dica: Math.abs(imposto) >= 0.005 ? "fornecedores e operação, sem os impostos" : "fornecedores e operação", pct: pct(custos) });
  if (Math.abs(imposto) >= 0.005) {
    // receita bruta: as retencoes das notas estao dentro dos impostos (o resultado e' o mesmo da receita liquida); o passo mostra cada coisa no seu lugar
    const retidos = arred(retencoesDentroDosImpostos(contratos, idx));
    const demais = arred(imposto - retidos);
    const dosContratos = impostosNosContratos ? "PIS e COFINS da empresa, divididos entre os contratos pela receita" : "impostos que o Senior lançou nos próprios contratos";
    const partes: ParteDoPasso[] | undefined = Math.abs(retidos) >= 0.005
      ? [{ rotulo: "Retenções nas notas", valor: retidos, pct: pct(retidos) }, ...(Math.abs(demais) >= 0.005 ? [{ rotulo: "Impostos dos contratos", valor: demais, pct: pct(demais) }] : [])]
      : undefined;
    passos.push({
      id: "impostos", rotulo: partes ? "Impostos" : "Impostos dos contratos", valor: imposto, tipo: "menos",
      dica: partes ? `retenções das notas (retidas pelo cliente) + ${dosContratos}` : dosContratos, pct: pct(imposto), ...(partes ? { partes } : {}),
    });
  }
  if (o.comPessoal) {
    // o pessoal e' um passo so' (CLT e PJ somados); a abertura em CLT e PJ aparece logo abaixo e fecha com ele
    const pj = pjDoPessoal(contratos, idx, o);
    const clt = pj === null ? null : arred(r.pessoal - pj);
    const partes: ParteDoPasso[] | undefined = pj !== null && clt !== null && Math.abs(r.pessoal) >= 0.005 ? [{ rotulo: "CLT", valor: clt, pct: pct(clt) }, { rotulo: "PJ da sede", valor: pj, pct: pct(pj) }] : undefined;
    passos.push({ id: "pessoal", rotulo: "Pessoal", valor: r.pessoal, tipo: "menos", dica: "folha CLT, encargos, provisões e PJ da sede", pct: pct(r.pessoal), ...(partes ? { partes } : {}) });
  }
  passos.push({ id: "resultado", rotulo: "Resultado operacional", valor: r.resultado, tipo: adm ? "subtotal" : "total", dica: "antes do custo ADM", pct: pct(r.resultado) });
  if (adm) {
    const custoAdm = arred(-resumir(adm, idx, o).resultado);
    // os impostos da empresa (IRPJ, CSLL, IPTU, taxas...) ficam no custo ADM: aparecem abaixo dele, cada coisa no seu lugar
    const impostoAdm = arred(somaInformativa(adm, idx, "impostos"));
    const partes: ParteDoPasso[] | undefined = Math.abs(impostoAdm) >= 0.005 ? [{ rotulo: "Custos e pessoal dos núcleos", valor: arred(custoAdm - impostoAdm), pct: pct(arred(custoAdm - impostoAdm)) }, { rotulo: "Impostos da empresa", valor: impostoAdm, pct: pct(impostoAdm) }] : undefined;
    passos.push({ id: "adm", rotulo: "Custo ADM", valor: custoAdm, tipo: "menos", dica: "custos, pessoal e impostos da empresa nos centros administrativos", pct: pct(custoAdm), ...(partes ? { partes } : {}) });
    const lucro = arred(r.resultado - custoAdm);
    passos.push({ id: "lucro", rotulo: "Lucro", valor: lucro, tipo: "total", pct: pct(lucro) });
  }
  return passos;
}
