// Rito de Gestao: a conferencia com o Resultado Operacional (PURA). Os numeros do Rito saem de `realizadoDoAno`, que soma mes a mes; o Resultado Operacional soma o periodo de uma vez com
// `resumir`. Aqui os dois caminhos sao feitos sobre as MESMAS linhas, com os MESMOS criterios, e comparados ao centavo. Se um dia divergirem, a tela avisa em vez de mostrar numero errado.

import { repartirAdm } from "../areas";
import { resumir, type LinhaDoResultado, type Opcoes } from "../resultado/calculo";

export type ItemDeConferencia = {
  id: "faturamento" | "resultado" | "custoAdm" | "lucro" | "admDaArea" | "resultadoDaArea";
  rotulo: string;
  /** Onde o numero aparece no Resultado Operacional. */
  ondeNoResultado: string;
  rito: number;
  ro: number;
  diferenca: number;
  bate: boolean;
};

export type Conferencia = { itens: ItemDeConferencia[]; bate: boolean; divergentes: number };

const arred = (v: number): number => Math.round(v * 100) / 100 || 0;
/** Um centavo de diferenca e' arredondamento (o Rito soma mes a mes, o Resultado Operacional soma o periodo de uma vez); de dois centavos para cima e' diferenca de verdade. */
export const TOLERANCIA = 0.015;

export type EntradaDaConferencia = {
  /** Todas as linhas do escopo, ja montadas com os criterios da tela (as mesmas que o Resultado Operacional montaria). */
  linhas: ReadonlyArray<LinhaDoResultado>;
  /** Meses do periodo: de janeiro ao mes de referencia. */
  idx: ReadonlyArray<number>;
  opcoes: Opcoes;
  area: "todas" | "ENGENHARIA" | "AMBIENTAL";
  cliente: string;
  /** Acumulados do Rito no mesmo periodo. `custoAdm` e `lucro` so' existem na visao da empresa. */
  rito: {
    faturamento: number; resultado: number; custoAdm: number | null; lucro: number | null;
    /** So' na visao de uma area (sem cliente): o custo dos ADM da area (ADM Engenharia; ADM Meio Ambiente e ADM Desenvolvimento Humano e Social) no mesmo periodo. */
    admDaArea?: number | null;
  };
};

export function conferirComResultadoOperacional(e: EntradaDaConferencia): Conferencia {
  const contratos = e.linhas.filter((l) => l.tipo === "CONTRATO" && (e.area === "todas" || l.area === e.area) && (!e.cliente || l.cliente === e.cliente));
  const daEmpresa = e.area === "todas" && !e.cliente;
  const adm = daEmpresa ? e.linhas.filter((l) => l.tipo === "ADMINISTRATIVO") : [];
  const rContratos = resumir(contratos, e.idx, e.opcoes);
  const itens: ItemDeConferencia[] = [];
  const add = (id: ItemDeConferencia["id"], rotulo: string, ondeNoResultado: string, rito: number, ro: number) => {
    const diferenca = arred(rito - ro);
    itens.push({ id, rotulo, ondeNoResultado, rito: arred(rito), ro: arred(ro), diferenca, bate: Math.abs(diferenca) < TOLERANCIA });
  };
  add("faturamento", "Faturamento", "Receita da linha “Total dos contratos”", e.rito.faturamento, rContratos.base);
  add("resultado", "Resultado operacional", "Resultado da linha “Total dos contratos”", e.rito.resultado, rContratos.resultado);
  if (daEmpresa && e.rito.custoAdm !== null) add("custoAdm", "Custo ADM", "Estrutura administrativa e ADM de área", e.rito.custoAdm, -resumir(adm, e.idx, e.opcoes).resultado);
  if (daEmpresa && e.rito.lucro !== null) add("lucro", "Lucro", "Resultado da empresa", e.rito.lucro, resumir([...contratos, ...adm], e.idx, e.opcoes).resultado);
  // Visao de uma area: o Resultado Operacional tira do resultado dos contratos da area o custo dos ADM da area (a linha "ADM da area"); a faixa confere as duas pontas e o resultado da area
  if (e.area !== "todas" && !e.cliente && e.rito.admDaArea !== undefined && e.rito.admDaArea !== null) {
    const { admArea } = repartirAdm(e.linhas, e.area, false);
    add("admDaArea", "ADM da área", "Linha “ADM da área”", e.rito.admDaArea, -resumir(admArea, e.idx, e.opcoes).resultado);
    add("resultadoDaArea", "Resultado da área", "Resultado da área (contratos menos o ADM da área)", e.rito.resultado - e.rito.admDaArea, resumir([...contratos, ...admArea], e.idx, e.opcoes).resultado);
  }
  const divergentes = itens.filter((i) => !i.bate).length;
  return { itens, bate: divergentes === 0, divergentes };
}
