"use client";

// Rito de Gestao, aba "Por contrato": o resultado e a margem de cada contrato por area (barras), a curva ABC (Pareto: quais contratos concentram o resultado e quais o consomem) e a tabela
// mes a mes com faturamento, resultado ou margem, subtotais por area e total geral. Tudo vem dos dados dos modulos; nao ha meta digitada.

import { useMemo } from "react";
import { Cartao, Kpi } from "@/components/custos/ui";
import { moedaCompacta, percentual } from "@/lib/custos/formato";
import { margemDe } from "@/lib/resultado/calculo";
import { mesesDoAno, pareto, somar, ROTULO_AREA_RITO, type AreaDoRito, type ContratoDoRito, type ItemPareto } from "@/lib/rito/calculos";
import BarrasPorContrato from "./BarrasPorContrato";
import { CurvaABC, type PontoDaCurva } from "./graficos";
import MatrizPorContrato from "./MatrizPorContrato";
import { abrevDoMes } from "./ui";

export default function PorContrato({ ano, mesRef, mesParcial, area, contratos, temDado, onAbrir }: {
  ano: number; mesRef: number; mesParcial: string; area: "todas" | AreaDoRito; contratos: ContratoDoRito[]; temDado: boolean[]; onAbrir?: (codccu: string) => void;
}) {
  const meses = mesesDoAno(ano);
  const ate = Math.min(Math.max(mesRef, 0), 11);

  const ordenados = useMemo(() => [...contratos].sort((a, b) => b.acumulado - a.acumulado), [contratos]);
  const abc = useMemo(() => new Map<string, ItemPareto>(pareto(ordenados.map((c) => ({ chave: c.codccu, valor: c.acumulado }))).map((p): [string, ItemPareto] => [p.chave, p])), [ordenados]);

  const curva = useMemo<PontoDaCurva[]>(() => ordenados.map((c) => {
    const p = abc.get(c.codccu);
    return { chave: c.codccu, rotulo: c.nome, valor: c.acumulado, participacao: p?.participacao ?? 0, acumulada: p?.acumulada ?? 1, faixa: p?.faixa ?? "C" };
  }), [ordenados, abc]);

  const total = somar(ordenados.map((c) => c.acumulado));
  const baseTotal = somar(ordenados.map((c) => c.baseAcumulada));
  const margemTotal = margemDe(total, baseTotal);
  const faixaA = ordenados.filter((c) => abc.get(c.codccu)?.faixa === "A");
  const parteDaFaixaA = faixaA.length ? abc.get(faixaA[faixaA.length - 1].codccu)?.acumulada ?? 0 : 0;
  const negativos = ordenados.filter((c) => c.acumulado < 0);
  const somaNegativos = somar(negativos.map((c) => c.acumulado));

  if (!ordenados.length) {
    return <Cartao titulo="Por contrato"><p className="rounded-xl border border-dashed border-gray-200 px-5 py-10 text-center text-sm text-gray-500">Nenhum contrato com receita, custo ou pessoal em {ano}{area === "todas" ? "" : ` na área ${ROTULO_AREA_RITO[area]}`}.</p></Cartao>;
  }

  return (
    <div className="space-y-5">
      <section aria-label="Resumo dos contratos" className="grid grid-cols-1 gap-3 min-[700px]:grid-cols-2 min-[1200px]:grid-cols-4">
        <Kpi rotulo={`Resultado até ${abrevDoMes(meses[ate])}`} valor={moedaCompacta(total)} detalhe={`${ordenados.length} ${ordenados.length === 1 ? "contrato com movimento" : "contratos com movimento"}`} destaque />
        <Kpi rotulo="Margem acumulada" valor={margemTotal === null ? "–" : percentual(margemTotal, 1)} detalhe={baseTotal > 0 ? `${moedaCompacta(total)} de resultado sobre ${moedaCompacta(baseTotal)} de receita` : "sem receita no período"} />
        <Kpi rotulo="Faixa A" valor={`${faixaA.length} ${faixaA.length === 1 ? "contrato" : "contratos"}`} detalhe={faixaA.length ? `geram ${percentual(parteDaFaixaA, 0)} do resultado positivo` : "nenhum contrato com resultado positivo"} />
        <Kpi rotulo="Em prejuízo" valor={`${negativos.length} ${negativos.length === 1 ? "contrato" : "contratos"}`} detalhe={negativos.length ? `somam ${moedaCompacta(somaNegativos)} no acumulado` : "nenhum contrato abaixo de zero"} />
      </section>

      <BarrasPorContrato ano={ano} mesRef={ate} mesParcial={mesParcial} contratos={contratos} onAbrir={onAbrir} />

      <Cartao titulo="Curva ABC dos contratos" subtitulo="Quanto do resultado positivo os contratos somam, do maior para o menor. A faixa A concentra até 80%. Passe o mouse para ver cada contrato">
        <CurvaABC itens={curva} altura={260} />
      </Cartao>

      <MatrizPorContrato ano={ano} mesRef={ate} mesParcial={mesParcial} contratos={contratos} temDado={temDado} abc={abc} margemTotal={margemTotal} onAbrir={onAbrir} />
    </div>
  );
}
