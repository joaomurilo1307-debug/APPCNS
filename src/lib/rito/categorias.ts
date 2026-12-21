// Rito de Gestao, aba "Custo ADM": (1) o custo ADM por categoria, o mes de referencia contra a media do ano (a visao "custo ADM por categoria" do relatorio antigo) e (2) o custo de um
// nucleo conta a conta, mes a mes (a visao "Diretoria"). PURO: as categorias saem da MESMA composicao do Resultado Operacional (`montarComposicao`) e as contas das mesmas contas do Senior
// que a tela Custos usa; nada e' digitado. Cada visao traz a conferencia: a soma das categorias (ou das contas) tem que ser o custo ADM (ou o total do nucleo) do mesmo periodo.

import { linhasDoContrato, type ContratoCusto, type TipoCusto } from "../custos/agregacao";
import type { Composicao } from "../resultado/composicao";
import { CODIGOS_OUTROS_IMPOSTOS, CODIGOS_PIS_COFINS } from "../resultado/impostos";
import { somar, variacaoPct } from "./calculos";

const arred = (v: number): number => Math.round(v * 100) / 100 || 0;
const relevante = (v: number): boolean => Math.abs(v) >= 0.005;
/** Os rotulos da DRE trazem o sinal "(−)" na frente ("(−) Custo de pessoal"); numa lista de categorias de custo ele so' atrapalha. */
export const semSinalDaDre = (rotulo: string): string => rotulo.replace(/^\(\s*[−-]\s*\)\s*/, "");
const CODIGOS_IMPOSTO = new Set<number>([...Array.from(CODIGOS_PIS_COFINS), ...Array.from(CODIGOS_OUTROS_IMPOSTOS)]);

// ------------------------------------------------------------------------------------------------ custo ADM por categoria

export type CategoriaAdm = {
  id: string;
  rotulo: string;
  origem: "tipo" | "demais" | "impostos" | "pessoal";
  /** Valor no mes de referencia. */
  mes: number;
  /** Media mensal de janeiro ate o mes de referencia, so' dos meses que tem dado; null se nenhum. */
  media: number | null;
  /** Soma de janeiro ate o mes de referencia. */
  acumulado: number;
  /** Mes contra a media (subir e' ruim, e' custo); null sem media. */
  variacao: number | null;
  /** Parte do custo ADM do mes; null com custo ADM zerado. */
  parte: number | null;
};
export type CategoriasAdm = { itens: CategoriaAdm[]; mes: number; media: number | null; acumulado: number };

/**
 * `comp` tem que ter sido montada com DOIS periodos: [o mes de referencia] e [os meses do ano com dado ate ele]. Categorias = os tipos de conta do Senior (mais "Demais tipos de custo"),
 * os impostos da empresa e o custo de pessoal (folha e PJ da sede, ja com timesheet e rateio ADM). Soma das categorias = custo ADM do periodo.
 */
export function categoriasDoCustoAdm(comp: Composicao, mesesComDado: number): CategoriasAdm {
  const n = Math.max(0, Math.trunc(mesesComDado));
  const itens: CategoriaAdm[] = [];
  for (const l of comp.linhas) {
    const origem: CategoriaAdm["origem"] | null = l.id === "custo-demais" ? "demais" : l.id.startsWith("custo-") ? "tipo" : l.id === "impostos" ? "impostos" : l.id === "pessoal" ? "pessoal" : null;
    if (origem === null) continue;
    const mes = l.valores[0] ?? 0;
    const acumulado = l.valores[1] ?? 0;
    if (!relevante(mes) && !relevante(acumulado)) continue;
    const media = n > 0 ? arred(acumulado / n) : null;
    itens.push({ id: l.id, rotulo: semSinalDaDre(l.rotulo), origem, mes, media, acumulado, variacao: media === null ? null : variacaoPct(mes, media), parte: null });
  }
  const mes = somar(itens.map((i) => i.mes));
  const acumulado = somar(itens.map((i) => i.acumulado));
  const ordem = (i: CategoriaAdm): number => (i.origem === "demais" ? 1 : 0);
  itens.sort((a, b) => ordem(a) - ordem(b) || Math.abs(b.mes) - Math.abs(a.mes) || a.rotulo.localeCompare(b.rotulo, "pt-BR"));
  return { itens: itens.map((i) => ({ ...i, parte: relevante(mes) ? i.mes / mes : null })), mes, media: n > 0 ? arred(acumulado / n) : null, acumulado };
}

// ------------------------------------------------------------------------------------------------ custo de um nucleo, conta a conta

export type LinhaDeConta = { id: string; rotulo: string; grupo: string; meses: number[]; total: number };
export type ContasDoNucleo = {
  contas: LinhaDeConta[];
  /** Impostos da empresa lancados no centro (so' o ADM Financeiro), ja fora das contas; null = o centro nao tem. */
  impostos: number[] | null;
  /** Custo de pessoal (folha e PJ da sede, com timesheet e rateio ADM) do centro; null = sem acesso ao pessoal. */
  pessoal: number[] | null;
  /** Custo do nucleo mes a mes = contas + impostos + pessoal. */
  total: number[];
  somaTotal: number;
};

/**
 * `contratos` = o custo por conta dos centros do nucleo (na base escolhida), `meses` = todos os meses da API, `idxDoAno` = a posicao de cada um dos 12 meses do ano em `meses` (-1 = sem dado).
 * `impostosDoCentro` / `pessoalDoCentro`: as series de 12 meses do centro (as mesmas que a tela soma em "Custo ADM"). As contas de imposto saem das contas quando o centro tem a linha de impostos.
 */
export function contasDoNucleo(e: {
  contratos: ReadonlyArray<ContratoCusto>;
  meses: ReadonlyArray<string>;
  idxDoAno: ReadonlyArray<number>;
  tipo: TipoCusto;
  impostosDoCentro: number[] | null;
  pessoalDoCentro: number[] | null;
}): ContasDoNucleo {
  const filtros = { de: e.meses[0] ?? "", ate: e.meses[e.meses.length - 1] ?? "", tipo: e.tipo, grupo: "todos" };
  const mapa = new Map<string, LinhaDeConta>();
  for (const c of e.contratos) {
    for (const l of linhasDoContrato(c, filtros, e.meses).filter((x) => x.total !== 0)) {
      if (e.impostosDoCentro !== null && l.conta.codigo !== null && CODIGOS_IMPOSTO.has(l.conta.codigo)) continue;
      const k = `${l.conta.grupoCodigo}|${l.conta.codigo ?? l.conta.contaFinanceira}`;
      let alvo = mapa.get(k);
      if (!alvo) {
        alvo = { id: k, rotulo: l.conta.contaFinanceira, grupo: l.conta.grupoNome, meses: Array.from({ length: 12 }, () => 0), total: 0 };
        mapa.set(k, alvo);
      }
      e.idxDoAno.forEach((p, i) => { if (p >= 0) alvo!.meses[i] += l.serie[p] ?? 0; });
    }
  }
  const contas = Array.from(mapa.values())
    .map((c) => ({ ...c, meses: c.meses.map(arred), total: somar(c.meses) }))
    .filter((c) => relevante(c.total) || c.meses.some(relevante))
    .sort((a, b) => a.grupo.localeCompare(b.grupo, "pt-BR") || Math.abs(b.total) - Math.abs(a.total) || a.rotulo.localeCompare(b.rotulo, "pt-BR"));
  const total = Array.from({ length: 12 }, (_, i) => somar([...contas.map((c) => c.meses[i]), e.impostosDoCentro?.[i] ?? 0, e.pessoalDoCentro?.[i] ?? 0]));
  return { contas, impostos: e.impostosDoCentro, pessoal: e.pessoalDoCentro, total, somaTotal: somar(total) };
}
