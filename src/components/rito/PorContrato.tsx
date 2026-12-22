"use client";

// Rito de Gestao, aba "Por contrato": o resultado e a margem de cada contrato por area (barras), a curva ABC (Pareto: quais contratos concentram o resultado e quais o consomem) e a tabela
// mes a mes com faturamento, resultado ou margem, subtotais por area e total geral. Tudo vem dos dados dos modulos; nao ha meta digitada.
// 22/12/2026, pedido do Joao: o resumo de quatro cartoes do topo (resultado ate o mes, margem acumulada, faixa A e contratos em prejuizo) saiu da tela: os valores nao batiam com os cartoes da primeira
// pagina e o acumulado nao dizia do que era.

import { useMemo } from "react";
import { Cartao } from "@/components/custos/ui";
import { margemDe } from "@/lib/resultado/calculo";
import { pareto, somar, ROTULO_AREA_RITO, type AreaDoRito, type ContratoDoRito, type ItemPareto } from "@/lib/rito/calculos";
import BarrasPorContrato from "./BarrasPorContrato";
import { CurvaABC, type PontoDaCurva } from "./graficos";
import MatrizPorContrato from "./MatrizPorContrato";

export default function PorContrato({ ano, mesRef, mesParcial, area, contratos, temDado, onAbrir }: {
  ano: number; mesRef: number; mesParcial: string; area: "todas" | AreaDoRito; contratos: ContratoDoRito[]; temDado: boolean[]; onAbrir?: (codccu: string) => void;
}) {
  const ate = Math.min(Math.max(mesRef, 0), 11);

  const ordenados = useMemo(() => [...contratos].sort((a, b) => b.acumulado - a.acumulado), [contratos]);
  const abc = useMemo(() => new Map<string, ItemPareto>(pareto(ordenados.map((c) => ({ chave: c.codccu, valor: c.acumulado }))).map((p): [string, ItemPareto] => [p.chave, p])), [ordenados]);

  const curva = useMemo<PontoDaCurva[]>(() => ordenados.map((c) => {
    const p = abc.get(c.codccu);
    return { chave: c.codccu, rotulo: c.nome, valor: c.acumulado, participacao: p?.participacao ?? 0, acumulada: p?.acumulada ?? 1, faixa: p?.faixa ?? "C" };
  }), [ordenados, abc]);

  // a margem de todos os contratos listados e' a referencia de cor da tabela mes a mes (verde acima, ambar abaixo)
  const total = somar(ordenados.map((c) => c.acumulado));
  const baseTotal = somar(ordenados.map((c) => c.baseAcumulada));
  const margemTotal = margemDe(total, baseTotal);

  if (!ordenados.length) {
    return <Cartao titulo="Por contrato"><p className="rounded-xl border border-dashed border-gray-200 px-5 py-10 text-center text-sm text-gray-500">Nenhum contrato com receita, custo ou pessoal em {ano}{area === "todas" ? "" : ` na área ${ROTULO_AREA_RITO[area]}`}.</p></Cartao>;
  }

  return (
    <div className="space-y-5">
      <BarrasPorContrato ano={ano} mesRef={ate} mesParcial={mesParcial} contratos={contratos} onAbrir={onAbrir} />

      <Cartao titulo="Curva ABC dos contratos" subtitulo="Quanto do resultado positivo os contratos somam, do maior para o menor. A faixa A concentra até 80%. Passe o mouse para ver cada contrato">
        <CurvaABC itens={curva} altura={260} />
      </Cartao>

      <MatrizPorContrato ano={ano} mesRef={ate} mesParcial={mesParcial} contratos={contratos} temDado={temDado} abc={abc} margemTotal={margemTotal} onAbrir={onAbrir} />
    </div>
  );
}
