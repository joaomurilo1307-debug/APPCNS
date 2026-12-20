"use client";

// De onde vem o resultado: a composicao (receita, retencoes, custos de fornecedores por tipo, impostos da empresa, pessoal com timesheet e rateio ADM) do periodo escolhido, comparada com
// outro periodo (o anterior do mesmo tamanho, os ultimos 3 meses contra os 3 antes ou o ultimo mes contra o anterior) ou mes a mes. Mostra o que esta subindo e leva as telas de conferencia
// (rateio do timesheet, rateio ADM, custos por fornecedor, custo de pessoal do contrato). Usada na tela da empresa, na gaveta de um contrato e na aba Resultado do contrato: o calculo e'
// o de src/lib/resultado/composicao.ts (os mesmos numeros do resultado).

import Link from "next/link";
import { useMemo, useState } from "react";
import { Cartao } from "@/components/custos/ui";
import type { ContratoCusto, TipoCusto } from "@/lib/custos/agregacao";
import { mesCurto, moeda, moedaCompacta, percentual } from "@/lib/custos/formato";
import type { LinhaDoResultado, Opcoes } from "@/lib/resultado/calculo";
import { comparacoesPossiveis, maioresAltas, montarComposicao, type LinhaDaComposicao, type ModoComparacao } from "@/lib/resultado/composicao";

const curto = (v: number) => (v ? moedaCompacta(v).replace("R$ ", "") : "–");
const arred = (v: number) => Math.round(v * 100) / 100 || 0;

type Props = {
  titulo?: string;
  linhas: LinhaDoResultado[];
  /** Custo por conta de todos os centros, na base escolhida (data de pagamento ou competencia). */
  contratos: ContratoCusto[];
  meses: string[];
  /** Indices dos meses do periodo escolhido. */
  idx: number[];
  tipo: TipoCusto;
  opcoes: Opcoes;
  mesParcial: string;
  /** Centro de custo quando a composicao e' de um contrato so': os links abrem as abas dele. */
  ccu?: string | null;
  /** Quem tem o acesso ao custo de pessoal ve os links das telas de conferencia do rateio. */
  pessoalLiberado: boolean;
  /** Forma de ver que abre a tela: "comparar" (padrao, das telas do Resultado Operacional) ou "mensal" (como a DRE da Plataforma de Gestao, mes a mes, no Rito de Gestao). */
  abaInicial?: "comparar" | "mensal";
  /** Na forma mes a mes: colunas de mes mais estreitas e a coluna Total fixa na borda direita ao rolar para o lado (o Rito de Gestao mostra ate 12 meses). */
  compacto?: boolean;
};

export default function ComposicaoDoResultado({ titulo = "De onde vem o resultado", linhas, contratos, meses, idx, tipo, opcoes, mesParcial, ccu, pessoalLiberado, abaInicial = "comparar", compacto = false }: Props) {
  const [aba, setAba] = useState<"comparar" | "mensal">(abaInicial);
  const [modo, setModo] = useState<ModoComparacao | null>(null);
  const n = idx.length;
  // comparacoes que cabem no periodo escolhido: a primeira abre a tela (no periodo padrao, que nao tem "periodo anterior", sao os ultimos 3 meses contra os 3 antes)
  const opcoesCmp = useMemo(() => comparacoesPossiveis(meses, idx, mesParcial), [meses, idx, mesParcial]);
  const cmp = opcoesCmp.find((o) => o.modo === modo) ?? (opcoesCmp.length > 0 ? opcoesCmp[0] : null);
  // comparando outro recorte (ex.: ultimos 3 meses) o periodo escolhido continua numa coluna propria: e' a que fecha com os indicadores da tela
  const outroRecorte = cmp !== null && cmp.modo !== "periodo";
  const colAtual = outroRecorte ? 1 : 0;
  const colAnterior = outroRecorte ? 2 : 1;
  const comparar = useMemo(
    () => montarComposicao({ linhas, contratos, meses, tipo, opcoes, periodos: cmp ? (outroRecorte ? [idx, cmp.atual, cmp.anterior] : [idx, cmp.anterior]) : [idx] }),
    [linhas, contratos, meses, tipo, opcoes, idx, cmp, outroRecorte],
  );
  const mensal = useMemo(() => (aba === "mensal" ? montarComposicao({ linhas, contratos, meses, tipo, opcoes, periodos: idx.map((i) => [i]) }) : null), [aba, linhas, contratos, meses, tipo, opcoes, idx]);
  const altas = useMemo(() => (cmp ? maioresAltas(comparar, 3, colAtual, colAnterior) : []), [cmp, comparar, colAtual, colAnterior]);
  if (n === 0) return null;
  const nw = compacto ? "whitespace-nowrap" : "";

  const periodo = (indices: number[]) => (indices.length === 1 ? mesCurto(meses[indices[0]]) : `${mesCurto(meses[indices[0]])} a ${mesCurto(meses[indices[indices.length - 1]])}`);
  const margem = (resultado: number, base: number) => (Math.abs(base) < 0.005 ? null : resultado / base);
  const resultadoDe = (c: { linhas: LinhaDaComposicao[] }) => c.linhas.find((l) => l.id === "resultado")?.valores ?? [];
  const corDaVariacao = (l: LinhaDaComposicao, d: number) => {
    if (l.destaque === "resultado") return d > 0 ? "text-emerald-300" : d < 0 ? "text-red-300" : "text-gray-300";
    if (l.sentido === "neutro" || Math.abs(d) < 0.5) return "text-gray-500";
    const bom = l.sentido === "receita" ? d > 0 : d < 0;
    return bom ? "text-emerald-700" : "text-red-600";
  };
  const estiloLinha = (l: LinhaDaComposicao) =>
    l.destaque === "resultado" ? "border-t-2 border-gray-300 bg-gray-900 font-semibold text-white" : l.destaque === "subtotal" ? "border-t border-gray-200 bg-gray-50 font-semibold text-gray-900" : l.nivel === 1 ? "border-t border-gray-50 text-gray-600" : "border-t border-gray-100 font-medium text-gray-900";
  const rotuloDaLinha = (l: LinhaDaComposicao) => (
    <span title={l.dica} className={l.nivel === 1 ? "pl-6 text-[12.5px]" : undefined}>{l.nivel === 1 && <span aria-hidden className="mr-1.5 text-gray-300">└</span>}{l.rotulo}</span>
  );

  const baseAtual = comparar.base[0] ?? 0;
  const receitaBruta = comparar.linhas.find((l) => l.id === "receita")?.valores[0] ?? 0;
  const resultados = resultadoDe(comparar);
  // "% da receita": retencoes e receita liquida pela receita bruta; as demais linhas pela receita usada no resultado (liquida ou bruta). Sempre do periodo escolhido (primeira coluna).
  const pctDaReceita = (l: LinhaDaComposicao, valor: number): number | null => {
    if (l.id === "receita") return null;
    const denominador = l.id === "retencoes" || l.id === "receita-liquida" ? receitaBruta : baseAtual;
    return Math.abs(denominador) < 0.005 ? null : valor / denominador;
  };
  const margemDaColuna = (k: number) => {
    const m = margem(resultados[k] ?? 0, comparar.base[k] ?? 0);
    return m === null ? "–" : percentual(m, 1);
  };
  const bordaEsquerda = "border-l border-gray-200";

  return (
    <Cartao
      titulo={titulo}
      subtitulo="Cada linha tira uma parte da receita até chegar ao resultado · compare períodos ou veja mês a mês para entender o que está subindo"
      acao={(
        <div className="flex gap-1.5" role="tablist" aria-label="Forma de ver a composição">
          {([["comparar", "Comparar períodos"], ["mensal", "Mês a mês"]] as const).map(([id, rotulo]) => (
            <button key={id} type="button" role="tab" aria-selected={aba === id} onClick={() => setAba(id)} className={`rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition ${aba === id ? "border-brand bg-brand text-white" : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"}`}>{rotulo}</button>
          ))}
        </div>
      )}
    >
      {aba === "comparar" && opcoesCmp.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Comparar com">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500">Comparar</span>
          {opcoesCmp.map((o) => (
            <button key={o.modo} type="button" aria-pressed={cmp?.modo === o.modo} onClick={() => setModo(o.modo)} className={`rounded-full border px-3 py-1 text-[12.5px] font-medium transition ${cmp?.modo === o.modo ? "border-brand bg-brand text-white" : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"}`}>{o.rotulo}</button>
          ))}
        </div>
      )}

      {aba === "comparar" && cmp && altas.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-[12.5px]" aria-label="O que mais subiu">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">O que mais subiu</span>
          {altas.map((a) => (
            <span key={`${a.pai ?? ""}|${a.rotulo}`} className="rounded-full bg-red-50 px-2.5 py-1 text-red-800" title={`${moeda(a.anterior)} → ${moeda(a.atual)}`}>
              {a.pai ? `${a.pai} · ` : ""}{a.rotulo}: <b>+{moedaCompacta(a.delta)}</b>{a.pct !== null ? ` (+${percentual(a.pct, 0)})` : ""}
            </span>
          ))}
        </div>
      )}

      {aba === "comparar" ? (
        <div className="overflow-x-auto rounded-xl border border-gray-100">
          <table className="w-full min-w-[760px] text-[13px] tabular-nums">
            <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-3 py-2 text-left">Linha</th>
                <th className="px-3 py-2 text-right" title="O período escolhido na tela: o que fecha com os indicadores do topo.">{periodo(idx)}</th>
                <th className="px-3 py-2 text-right" title="Retenções e receita líquida: sobre a receita bruta. As demais linhas: sobre a receita usada no resultado (líquida ou bruta, conforme o filtro).">% da receita</th>
                {cmp && outroRecorte && <th className={`${bordaEsquerda} px-3 py-2 text-right`}>{periodo(cmp.atual)}</th>}
                {cmp && <th className={`${outroRecorte ? "" : `${bordaEsquerda} `}px-3 py-2 text-right`}>{periodo(cmp.anterior)}</th>}
                {cmp && <th className="px-3 py-2 text-right">Variação</th>}
                {cmp && <th className="px-3 py-2 text-right">%</th>}
              </tr>
            </thead>
            <tbody>
              {comparar.linhas.map((l) => {
                const total = l.valores[0] ?? 0;
                const atual = l.valores[colAtual] ?? 0;
                const ant = l.valores[colAnterior] ?? 0;
                const delta = arred(atual - ant);
                const pct = Math.abs(ant) >= 0.005 ? (atual - ant) / Math.abs(ant) : null;
                const pr = pctDaReceita(l, total);
                const escuro = l.destaque === "resultado";
                const cinza = escuro ? "text-gray-300" : "text-gray-500";
                return (
                  <tr key={l.id} className={estiloLinha(l)}>
                    <td className="px-3 py-1.5">{rotuloDaLinha(l)}</td>
                    <td className="px-3 py-1.5 text-right" title={moeda(total)}>{total ? moedaCompacta(total) : "–"}</td>
                    <td className={`px-3 py-1.5 text-right ${cinza}`}>{pr === null ? "–" : percentual(pr, 1)}</td>
                    {cmp && outroRecorte && <td className={`${bordaEsquerda} px-3 py-1.5 text-right`} title={moeda(atual)}>{atual ? moedaCompacta(atual) : "–"}</td>}
                    {cmp && <td className={`${outroRecorte ? "" : `${bordaEsquerda} `}px-3 py-1.5 text-right ${cinza}`} title={moeda(ant)}>{ant ? moedaCompacta(ant) : "–"}</td>}
                    {cmp && <td className={`px-3 py-1.5 text-right font-medium ${corDaVariacao(l, delta)}`} title={moeda(delta)}>{Math.abs(delta) < 0.5 ? "–" : `${delta > 0 ? "+" : "−"}${moedaCompacta(Math.abs(delta))}`}</td>}
                    {cmp && <td className={`px-3 py-1.5 text-right ${corDaVariacao(l, delta)}`}>{pct === null || Math.abs(delta) < 0.5 ? "–" : `${pct > 0 ? "+" : "−"}${percentual(Math.abs(pct), Math.abs(pct) < 0.1 ? 1 : 0)}`}</td>}
                  </tr>
                );
              })}
              <tr className="border-t border-gray-100 text-gray-700">
                <td className="px-3 py-1.5">Margem <span className="text-[11px] text-gray-400">resultado ÷ receita {opcoes.liquida ? "líquida" : "bruta"}</span></td>
                <td className="px-3 py-1.5 text-right">{margemDaColuna(0)}</td>
                <td />
                {cmp && outroRecorte && <td className={`${bordaEsquerda} px-3 py-1.5 text-right`}>{margemDaColuna(colAtual)}</td>}
                {cmp && <td className={`${outroRecorte ? "" : `${bordaEsquerda} `}px-3 py-1.5 text-right text-gray-500`}>{margemDaColuna(colAnterior)}</td>}
                {cmp && <td colSpan={2} />}
              </tr>
            </tbody>
          </table>
          {!cmp && <p className="border-t border-gray-100 px-3 py-2 text-[12px] text-gray-500">Não há um mês anterior para comparar: o período escolhido começa no primeiro mês com dados ({mesCurto(meses[idx[0]] ?? meses[0] ?? "")}). Veja mês a mês.</p>}
        </div>
      ) : mensal && (
        <div className="overflow-x-auto rounded-xl border border-gray-100">
          <table className="w-full text-[12.5px] tabular-nums" style={{ minWidth: compacto ? 240 + n * 70 : 280 + n * 84 }}>
            <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
              <tr>
                <th className="sticky left-0 z-10 bg-gray-50 px-3 py-2 text-left">Linha</th>
                {idx.map((i) => <th key={meses[i]} className={`px-2 py-2 text-right ${nw}`}>{mesCurto(meses[i])}{meses[i] === mesParcial ? "*" : ""}</th>)}
                <th className={`border-l border-gray-200 px-3 py-2 text-right ${nw} ${compacto ? "md:sticky md:right-0 md:z-10 bg-gray-50" : ""}`}>Total</th>
              </tr>
            </thead>
            <tbody>
              {mensal.linhas.map((l) => {
                const total = arred(l.valores.reduce((s, v) => s + v, 0));
                const escuro = l.destaque === "resultado";
                const fundo = escuro ? "bg-gray-900" : l.destaque === "subtotal" ? "bg-gray-50" : "bg-white";
                return (
                  <tr key={l.id} className={estiloLinha(l)}>
                    <td className={`sticky left-0 z-10 max-w-[300px] px-3 py-1.5 ${fundo}`}>{rotuloDaLinha(l)}</td>
                    {l.valores.map((v, k) => <td key={idx[k]} className={`px-2 py-1.5 text-right ${nw}`} title={moeda(v)}>{curto(v)}</td>)}
                    <td className={`border-l border-gray-200 px-3 py-1.5 text-right ${nw} ${compacto ? `md:sticky md:right-0 md:z-10 ${fundo}` : ""}`} title={moeda(total)}>{moedaCompacta(total)}</td>
                  </tr>
                );
              })}
              <tr className="border-t border-gray-100 text-gray-700">
                <td className="sticky left-0 z-10 bg-white px-3 py-1.5">Margem</td>
                {mensal.base.map((b, k) => { const m = margem(resultadoDe(mensal)[k] ?? 0, b); return <td key={idx[k]} className={`px-2 py-1.5 text-right ${nw}`}>{m === null ? "–" : percentual(m, 0)}</td>; })}
                <td className={`border-l border-gray-200 px-3 py-1.5 text-right ${nw} ${compacto ? "md:sticky md:right-0 md:z-10 bg-white" : ""}`}>{margem(resultados[0] ?? 0, baseAtual) === null ? "–" : percentual(margem(resultados[0] ?? 0, baseAtual)!, 1)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] font-medium">
        {ccu ? <Link href={`/contratos/${ccu}?aba=custos`} className="text-brand hover:text-brand-dark">Fornecedores e custos deste contrato →</Link> : <Link href="/custos/plano-de-contas" className="text-brand hover:text-brand-dark">Custos por fornecedor e por conta →</Link>}
        {pessoalLiberado && ccu && <Link href={`/contratos/${ccu}?aba=pessoal`} className="text-brand hover:text-brand-dark">Custo de pessoal deste contrato →</Link>}
        {pessoalLiberado && <Link href="/custo-pessoal?aba=rateio-timesheet" className="text-brand hover:text-brand-dark">Conferir o rateio do timesheet →</Link>}
        {pessoalLiberado && <Link href="/custo-pessoal?aba=rateio-adm" className="text-brand hover:text-brand-dark">Conferir o rateio ADM →</Link>}
      </div>
    </Cartao>
  );
}
