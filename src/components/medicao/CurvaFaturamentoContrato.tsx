"use client";

import { LegendaLinha, LinhaAcompanhamento } from "@/components/custos/acompanhamento";
import { alinharCurvaFaturamento } from "@/lib/medicao/curvaFaturamento";

const COR_P0 = "#5b7db1";

// Apresenta os valores ja' conciliados no periodo completo. LinhaAcompanhamento reutiliza
// mediaDoPeriodo/mediaMovel dos Custos, sem recalcular valores financeiros.
// 29/11/2026: quando o contrato tem P0 de receita, entra como segunda linha (tracejada) pra comparar com o faturado --
// o mesmo mecanismo "comparacao" que ja existia pronto no componente, so' nunca tinha sido ligado por falta de contrato com P0.
export default function CurvaFaturamentoContrato({ meses, de, ate, mesAtual, previstoP0 }: {
  meses: ReadonlyArray<{ mes: string; faturado: number }>;
  de: string;
  ate: string;
  mesAtual: string;
  /** Previsto no P0 de receita, somado por mes ("aaaa-mm" -> valor); ausente (contrato sem P0) = sem linha de comparacao. */
  previstoP0?: Map<string, number> | null;
}) {
  const serie = alinharCurvaFaturamento(meses, de, ate, mesAtual);
  const comparacao = previstoP0 && previstoP0.size > 0
    ? { rotulo: "Previsto no P0", cor: COR_P0, valores: serie.meses.map((m) => previstoP0.get(m) ?? null) }
    : undefined;
  return <div className="space-y-3">
    <LinhaAcompanhamento
      meses={serie.meses}
      valores={serie.valores}
      mesParcial={serie.mesParcial}
      modo="mensal"
      mostrarMedia
      mostrarMediaMovel
      rotuloAcessivel={`Linha de acompanhamento do faturamento mensal do contrato${comparacao ? ", comparado com o previsto no P0" : ""}`}
      rotuloMensal="Faturamento no mês"
      comparacao={comparacao}
    />
    <LegendaLinha modo="mensal" mostrarMedia mostrarMediaMovel temMeta={false} rotuloMensal="Faturamento do mês" comparacao={comparacao ? { rotulo: comparacao.rotulo, cor: comparacao.cor } : undefined} />
    <p className="text-xs text-gray-500">{serie.mesParcial ? "O mês atual está em andamento e fica fora das médias. " : ""}Meses sem faturamento entram como zero na média do período. A média móvel considera cada mês e os 2 anteriores dentro do período selecionado. Faturamento é NF + ND; medido sem nota e recebimentos não são somados à curva e continuam no detalhe da receita.{comparacao ? " A linha pontilhada é o previsto no P0 de receita do contrato." : ""}</p>
  </div>;
}
