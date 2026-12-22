// Junta o que a API de resultado entrega (ficha, receita, retencoes, pessoal) com o custo da tela de custos (o mesmo ContratoCusto, a mesma base e os mesmos filtros),
// centro de custo a centro de custo, tudo alinhado aos mesmos meses. PURO.

import { chaveMes, contratosNaBase, type BaseMes, type ContratoCusto, type TipoCusto } from "../custos/agregacao";
import { serieDeCustoContrato } from "../contratos/curvas";
import { areaDoCentro } from "../areas";
import type { FichaDoCentro, LinhaDoResultado, PjDoCentro } from "./calculo";
import type { ImpostosDoCentro } from "./impostos";

/** Impostos da empresa de um centro, nas duas bases do custo (o navegador escolhe a da tela). */
export type ImpostosApi = Partial<Record<BaseMes, ImpostosDoCentro>>;

export type CentroDaApi = FichaDoCentro & {
  receita: number[]; retencoes: number[]; semNota: number[]; nf?: number[]; nd?: number[]; pessoal: number[] | null; rateioAdm?: number[] | null; timesheet?: number[] | null; pj?: PjDoCentro | null; impostosEmpresa?: ImpostosApi | null;
};

/** Escolhas da tela que mudam onde cada custo cai (nenhuma muda a soma da empresa). */
export type OpcoesDeMontagem = {
  base: BaseMes;
  tipo: TipoCusto;
  /** PIS e COFINS divididos entre os contratos e demais impostos no ADM Financeiro (padrao); false = cada imposto fica no centro onde foi lancado no Senior. */
  impostosNosContratos?: boolean;
  /** Custo dos nucleos ADM dividido entre os contratos (padrao); false = fica nos nucleos. */
  rateioAdmNosContratos?: boolean;
  /**
   * Receita bruta (Rito de Gestao): as retencoes (impostos que o cliente retem nas notas) entram DENTRO do custo e dos impostos de cada centro. O resultado fica igual ao da receita liquida
   * (o resultado operacional comeca sempre pela receita liquida) e a retencao aparece em Impostos. Padrao desligado: o Resultado Operacional continua como era.
   */
  retencoesComoImposto?: boolean;
};

const centavos = (v: number) => Math.round(v * 100) / 100 || 0;

export function montarLinhas(
  centros: ReadonlyArray<CentroDaApi>,
  contratosCusto: ReadonlyArray<ContratoCusto>,
  meses: ReadonlyArray<string>,
  f: OpcoesDeMontagem,
): LinhaDoResultado[] {
  const custos = new Map(contratosNaBase(contratosCusto, f.base).map((c) => [c.codccu, c]));
  const filtros = { de: meses[0] ?? "", ate: meses[meses.length - 1] ?? "", tipo: f.tipo, grupo: "todos" };
  const serie = (c: ContratoCusto | undefined) => (c ? serieDeCustoContrato(c, filtros, meses).map(centavos) : meses.map(() => 0));
  const nosContratos = f.impostosNosContratos !== false;
  const rateioAdmNosContratos = f.rateioAdmNosContratos !== false;
  const linhas: LinhaDoResultado[] = centros.map((c) => {
    const { impostosEmpresa, ...resto } = c;
    let custo = serie(custos.get(c.codccu));
    // impostos da empresa: so' contam nas contas proprias (os impostos nao sao reembolsaveis); a soma dos centros nao muda
    const imp = f.tipo === "reembolsavel" ? undefined : impostosEmpresa?.[f.base];
    let impostos: number[] | undefined;
    if (imp && imp.lancado.length === meses.length && imp.rateado.length === meses.length) {
      if (nosContratos) {
        const antes = custo;
        custo = antes.map((v, i) => centavos(v - imp.lancado[i] + imp.rateado[i]));
        impostos = imp.rateado.map(centavos);
      } else {
        impostos = imp.lancado.map(centavos);
      }
    }
    // rateio ADM nos nucleos: tira do pessoal dos contratos o que veio dos nucleos (o dos nucleos volta a ter o custo)
    let pessoal = c.pessoal;
    let rateioAdm = c.rateioAdm;
    let pj = c.pj;
    if (!rateioAdmNosContratos && c.pessoal && c.rateioAdm) {
      const rateio = c.rateioAdm;
      pessoal = c.pessoal.map((v, i) => centavos(v - (rateio[i] ?? 0)));
      rateioAdm = meses.map(() => 0);
      if (pj) pj = { ...pj, rateioAdm: meses.map(() => 0) }; // a parte PJ do rateio volta junto: CLT + PJ continua sendo o pessoal
    }
    // receita bruta no Rito: a retencao e' imposto, entao entra no custo e nos impostos do centro (a soma da empresa so' muda de nome: receita - custo continua dando o resultado da receita liquida)
    const retidas = f.retencoesComoImposto ? c.retencoes : null;
    if (retidas && retidas.some((v) => v !== 0)) {
      custo = custo.map((v, i) => centavos(v + (retidas[i] ?? 0)));
      impostos = (impostos ?? meses.map(() => 0)).map((v, i) => centavos(v + (retidas[i] ?? 0)));
    }
    return { ...resto, pessoal, rateioAdm, ...(pj !== undefined ? { pj } : {}), custo, ...(impostos ? { impostos } : {}), ...(f.retencoesComoImposto ? { retencoesNosImpostos: true } : {}) };
  });
  // centro que so' tem custo (sem ficha, sem receita, sem folha): aparece mesmo assim, para o custo nao sumir do total
  const conhecidos = new Set(centros.map((c) => c.codccu));
  for (const [codccu, contrato] of custos) {
    if (conhecidos.has(codccu)) continue;
    const custo = serie(contrato);
    if (custo.every((v) => v === 0)) continue;
    linhas.push({
      codccu, nome: contrato.nome || `CCU ${codccu}`, tipo: "CONTRATO", status: "ATIVO", area: areaDoCentro(codccu), cliente: null, numero: null, objeto: null,
      vigenciaInicio: null, vigenciaFim: null, valorContrato: null, receita: meses.map(() => 0), retencoes: meses.map(() => 0), semNota: meses.map(() => 0), pessoal: null, custo,
    });
  }
  return linhas;
}

/** Meses que o custo cobre, em ordem, no formato aaaa-mm. */
export const mesesComCusto = (mesesDoCusto: ReadonlyArray<string>) => Array.from(new Set(mesesDoCusto.map(chaveMes))).sort();
