"use client";

// Rito de Gestao: a faixa de conferencia. Os numeros do Rito sao somados mes a mes; o Resultado Operacional soma o periodo de uma vez. Aqui os dois caminhos sao feitos com os MESMOS filtros e o
// MESMO periodo e comparados (src/lib/rito/conferencia.ts). Alem disso a faixa prova que o que a tela divide (timesheet, rateio ADM, PJ, impostos) so' muda o custo de lugar: a soma de todos os
// centros da empresa e' a mesma antes e depois (src/lib/rito/fechamento.ts). Bateu: faixa verde. Nao bateu: faixa amarela com a diferenca, em vez de numero errado sem aviso.

import { moeda } from "@/lib/custos/formato";
import type { Conferencia } from "@/lib/rito/conferencia";
import type { Fechamento } from "@/lib/rito/fechamento";

export default function ConferenciaRO({ conferencia, fechamento, semFechamento, periodo, enderecoRO }: {
  conferencia: Conferencia;
  /** As divisoes que so' mudam o custo de lugar, com as duas pontas de cada uma; null quando a tela nao as confere. */
  fechamento?: Fechamento | null;
  /** Por que as divisoes nao sao conferidas nesta visao (filtro de contratos); null quando sao. */
  semFechamento?: string | null;
  periodo: string;
  enderecoRO: string;
}) {
  const { itens } = conferencia;
  if (itens.length === 0) return null;
  const divisoes = fechamento?.itens ?? [];
  const total = itens.length + divisoes.length;
  const divergentes = conferencia.divergentes + (fechamento?.divergentes ?? 0);
  const bate = divergentes === 0;
  const titulo = bate ? (divisoes.length > 0 ? "Confere com o Resultado Operacional e fecha com os totais" : "Confere com o Resultado Operacional") : "Diferença na conferência dos números";
  const texto = bate
    ? divisoes.length > 0
      ? `${total} de ${total} conferências iguais no período (${periodo}): ${itens.length} números contra o Resultado Operacional, com os mesmos filtros, e ${divisoes.length} ${divisoes.length === 1 ? "divisão que não muda" : "divisões que não mudam"} o total (${divisoes.map((d) => d.curto).join(", ")}). Faturamento, custos e pessoal são lidos do Senior pelos mesmos módulos.`
      : `${itens.length} de ${itens.length} números iguais, com os mesmos filtros e o mesmo período (${periodo}). Faturamento, custos e pessoal são lidos do Senior pelos mesmos módulos.`
    : `${divergentes} de ${total} conferências com diferença no período (${periodo}). Veja a diferença abaixo antes de usar estes valores.`;
  return (
    <section aria-label="Conferência com o Resultado Operacional" className={`rounded-2xl border px-5 py-3 ${bate ? "border-emerald-200 bg-emerald-50/60" : "border-amber-300 bg-amber-50"}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div className="flex min-w-0 items-start gap-3">
          <span aria-hidden className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[13px] font-bold text-white ${bate ? "bg-emerald-600" : "bg-amber-500"}`}>{bate ? "✓" : "!"}</span>
          <div className="min-w-0">
            <p className="text-[14px] font-semibold text-gray-900">{titulo}</p>
            <p className="text-[12.5px] leading-snug text-gray-600">{texto}</p>
          </div>
        </div>
        <a href={enderecoRO} className="shrink-0 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[13px] font-medium text-gray-700 transition hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
          Abrir no Resultado Operacional com estes filtros
        </a>
      </div>
      <details className="mt-2" open={!bate}>
        <summary className="cursor-pointer text-[12.5px] font-semibold text-gray-700">Ver a conferência número a número</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-[13px]" aria-label="Números contra o Resultado Operacional">
            <thead>
              <tr className="border-b border-gray-200 text-[11.5px] uppercase tracking-wide text-gray-500">
                <th className="px-2.5 py-1.5 text-left font-semibold">Número</th>
                <th className="px-2.5 py-1.5 text-right font-semibold">No Rito</th>
                <th className="px-2.5 py-1.5 text-right font-semibold">No Resultado Operacional</th>
                <th className="px-2.5 py-1.5 text-right font-semibold">Diferença</th>
                <th className="px-2.5 py-1.5 text-left font-semibold">Onde está no Resultado Operacional</th>
              </tr>
            </thead>
            <tbody>
              {itens.map((i) => (
                <tr key={i.id} className="border-b border-gray-100">
                  <td className="px-2.5 py-1.5 font-medium text-gray-800">{i.rotulo}</td>
                  <td className="px-2.5 py-1.5 text-right tabular-nums">{moeda(i.rito)}</td>
                  <td className="px-2.5 py-1.5 text-right tabular-nums">{moeda(i.ro)}</td>
                  <td className={`px-2.5 py-1.5 text-right font-medium tabular-nums ${i.bate ? "text-emerald-700" : "text-red-600"}`}>{i.bate ? (Math.abs(i.diferenca) < 0.005 ? "✓ igual" : `✓ ${moeda(i.diferenca)} (arredondamento)`) : moeda(i.diferenca)}</td>
                  <td className="px-2.5 py-1.5 text-gray-500">{i.ondeNoResultado}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {divisoes.length > 0 && (
          <div className="mt-3" data-grupo="divisoes">
            <p className="text-[12.5px] font-semibold text-gray-700">Divisões que não mudam o total</p>
            <div className="mt-1 overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-[13px]" aria-label="Divisões que não mudam o total">
                <thead>
                  <tr className="border-b border-gray-200 text-[11.5px] uppercase tracking-wide text-gray-500">
                    <th className="px-2.5 py-1.5 text-left font-semibold">Divisão</th>
                    <th className="px-2.5 py-1.5 text-right font-semibold">Uma ponta</th>
                    <th className="px-2.5 py-1.5 text-right font-semibold">A outra ponta</th>
                    <th className="px-2.5 py-1.5 text-right font-semibold">Diferença</th>
                    <th className="px-2.5 py-1.5 text-left font-semibold">Por que as duas pontas são iguais</th>
                  </tr>
                </thead>
                <tbody>
                  {divisoes.map((d) => (
                    <tr key={d.id} data-fechamento={d.id} className="border-b border-gray-100 align-top">
                      <td className="px-2.5 py-1.5 font-medium text-gray-800">{d.rotulo}</td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums"><span className="block text-[11px] font-normal text-gray-500">{d.a.rotulo}</span>{moeda(d.a.valor)}</td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums"><span className="block text-[11px] font-normal text-gray-500">{d.b.rotulo}</span>{moeda(d.b.valor)}</td>
                      <td className={`px-2.5 py-1.5 text-right font-medium tabular-nums ${d.bate ? "text-emerald-700" : "text-red-600"}`}>{d.bate ? (Math.abs(d.diferenca) < 0.005 ? "✓ igual" : `✓ ${moeda(d.diferenca)} (arredondamento)`) : moeda(d.diferenca)}</td>
                      <td className="px-2.5 py-1.5 text-[12.5px] leading-snug text-gray-500">{d.porque}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {semFechamento && <p className="mt-2 text-[12.5px] leading-snug text-gray-600" data-grupo="sem-divisoes">{semFechamento}</p>}
      </details>
    </section>
  );
}
