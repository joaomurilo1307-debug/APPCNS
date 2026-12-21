"use client";

// Rito de Gestao: a gaveta de UM contrato, aberta pela lista "Por contrato" ou pela Carteira (?ccu=). E' a mesma gaveta do Resultado Operacional (DetalheDoResultado: ficha, prazo, resultado mes a
// mes) com a DRE do contrato por tipo de custo (a visao "contrato" da Plataforma de Gestao). Tudo no periodo do Rito: de janeiro do ano ate o mes de referencia, nos mesmos criterios da tela.

import { useEffect, useMemo } from "react";
import ComposicaoDoResultado from "@/components/resultado/ComposicaoDoResultado";
import DetalheDoResultado from "@/components/resultado/DetalheDoResultado";
import type { ContratoCusto, TipoCusto } from "@/lib/custos/agregacao";
import type { LinhaDoResultado, Opcoes } from "@/lib/resultado/calculo";
import { indicesDoAnoAteOMes } from "@/lib/rito/gaveta";

export default function GavetaDoContrato({ linha, meses, ano, mesRef, opcoes, regime, tipo, mesParcial, hoje, contratosBase, podePessoal, onFechar }: {
  linha: LinhaDoResultado;
  meses: string[];
  ano: number;
  mesRef: number;
  opcoes: Opcoes;
  /** Como os custos entram nos meses: o cartao "Custos" diz "pago no periodo" ou "por competencia". */
  regime: "pagamento" | "competencia";
  /** Os custos escolhidos na tela (todos, proprios ou reembolsaveis): a DRE do contrato fecha com o resultado dele. */
  tipo: TipoCusto;
  mesParcial: string;
  hoje: string;
  /** Custo por conta na base escolhida (pagamento ou competencia), ja' com o desconto das notas de PJ: abre a DRE do contrato por tipo de custo (fecha com o resultado). */
  contratosBase: ContratoCusto[];
  podePessoal: boolean;
  onFechar: () => void;
}) {
  const idx = useMemo(() => indicesDoAnoAteOMes(meses, ano, mesRef), [meses, ano, mesRef]);
  const mesesDoPeriodo = useMemo(() => idx.map((i) => meses[i]), [idx, meses]);
  // Esc fecha a gaveta, como nas outras gavetas do app. Com outro dialogo aberto por cima (origem do numero, lancamentos da conta), o Esc fecha so' esse: ele tem o proprio tratamento.
  useEffect(() => {
    const fechar = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && document.querySelectorAll('[role="dialog"]').length <= 1) onFechar();
    };
    window.addEventListener("keydown", fechar);
    return () => window.removeEventListener("keydown", fechar);
  }, [onFechar]);
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-gray-900/35 backdrop-blur-[1.5px]" onClick={onFechar}>
      <aside role="dialog" aria-modal="true" aria-label={`Resultado de ${linha.nome}`} className="flex h-full w-full max-w-6xl flex-col bg-gray-50 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-start justify-between gap-4 border-b border-gray-100 bg-white px-6 py-4">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Contrato · CCU {linha.codccu}</p>
            <h2 className="truncate text-xl font-semibold text-gray-900">{linha.nome}</h2>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {!linha.codccu.includes("+") && <a href={`/contratos/${linha.codccu}?aba=resultado`} className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[13px] font-medium text-gray-700 hover:bg-gray-50">Abrir o contrato</a>}
            <button type="button" onClick={onFechar} aria-label="Fechar" className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100">✕</button>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto p-6">
          {idx.length === 0 ? (
            <p className="rounded-xl border border-dashed border-gray-200 px-5 py-10 text-center text-sm text-gray-500">Ainda não há meses de {ano} com dados para este contrato.</p>
          ) : (
            <DetalheDoResultado
              linha={linha} meses={meses} de={mesesDoPeriodo[0]} ate={mesesDoPeriodo[mesesDoPeriodo.length - 1]} opcoes={opcoes} mesParcial={mesParcial} hoje={hoje}
              rotuloDosCustos={regime === "competencia" ? "Senior, por competência" : "Senior, pago no período"}
              composicao={<ComposicaoDoResultado titulo="De onde vem o resultado deste contrato" linhas={[linha]} contratos={contratosBase} meses={meses} idx={idx} tipo={tipo} opcoes={opcoes} mesParcial={mesParcial} ccu={linha.codccu.includes("+") ? null : linha.codccu} pessoalLiberado={podePessoal} abaInicial="mensal" compacto />}
            />
          )}
        </div>
      </aside>
    </div>
  );
}
