"use client";

// Rito de Gestao, aba "Custo ADM": o custo ADM por categoria, o mes de referencia contra a media mensal do ano (a visao "custo ADM por categoria" do relatorio antigo, refeita). As categorias
// sao os tipos de conta do Senior mais os impostos da empresa e o custo de pessoal; a soma delas e' o custo ADM do mes (o mesmo do cartao). Duas barras por categoria: o mes e a media.

import { Cartao } from "@/components/custos/ui";
import { mesLongo, moeda, percentual } from "@/lib/custos/formato";
import type { CategoriasAdm } from "@/lib/rito/categorias";
import { SERIE } from "./graficos";
import { VariacaoAno, abrevDoMes, compacto } from "./ui";

const COR_MEDIA = "#c3c9d3";

export default function CustoPorCategoria({ dados, mesChave, mesParcial, mesesComDado, regime }: { dados: CategoriasAdm; mesChave: string; mesParcial: string; mesesComDado: number; regime: string }) {
  const { itens } = dados;
  if (itens.length === 0) return null;
  const maior = Math.max(1, ...itens.flatMap((i) => [Math.abs(i.mes), Math.abs(i.media ?? 0)]));
  const largura = (v: number): string => `${Math.max(v === 0 ? 0 : 0.8, (Math.abs(v) / maior) * 100)}%`;
  const abrev = abrevDoMes(mesChave);
  return (
    <Cartao
      titulo="Custo ADM por categoria"
      subtitulo={`Cada tipo de conta do Senior, mais os impostos da empresa e o pessoal, em ${mesLongo(mesChave)} contra a média mensal de janeiro até ${abrev} (${mesesComDado} ${mesesComDado === 1 ? "mês" : "meses"}), ${regime}`}
    >
      <div className="mb-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-gray-600" aria-hidden>
        <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-4 rounded-[3px]" style={{ background: SERIE.adm }} />{`Em ${abrev}${mesChave === mesParcial ? "*" : ""}`}</span>
        <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-4 rounded-[3px]" style={{ background: COR_MEDIA }} />Média mensal do ano</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-[13px]" aria-label="Custo ADM por categoria">
          <thead>
            <tr className="border-b border-gray-200 text-[11.5px] uppercase tracking-wide text-gray-500">
              <th className="px-2.5 py-2 text-left font-semibold">Categoria</th>
              <th className="w-[34%] px-2.5 py-2 text-left font-semibold"><span className="sr-only">Barras</span></th>
              <th className="px-2.5 py-2 text-right font-semibold">Em {abrev}</th>
              <th className="px-2.5 py-2 text-right font-semibold" title="Soma de janeiro até o mês de referência dividida pelos meses com dado">Média mensal</th>
              <th className="px-2.5 py-2 text-right font-semibold" title="O mês contra a média: subir é pior (é custo)">Variação</th>
              <th className="px-2.5 py-2 text-right font-semibold">Parte do mês</th>
              <th className="px-2.5 py-2 text-right font-semibold">Acumulado</th>
            </tr>
          </thead>
          <tbody>
            {itens.map((i) => (
              <tr key={i.id} data-categoria={i.id} className="border-b border-gray-50 hover:bg-gray-50/70" title={`${i.rotulo}: ${moeda(i.mes)} em ${abrev}; média mensal ${i.media === null ? "–" : moeda(i.media)}`}>
                <td className="px-2.5 py-1.5 text-left font-medium text-gray-800">{i.rotulo}</td>
                <td className="px-2.5 py-1.5" aria-hidden>
                  <span className="block h-2 rounded-r-[4px]" style={{ width: largura(i.mes), background: i.mes < 0 ? "#d92d20" : SERIE.adm }} />
                  <span className="mt-[3px] block h-2 rounded-r-[4px]" style={{ width: largura(i.media ?? 0), background: COR_MEDIA }} />
                </td>
                <td className="px-2.5 py-1.5 text-right font-medium tabular-nums text-gray-900" title={moeda(i.mes)}>{compacto(i.mes)}</td>
                <td className="px-2.5 py-1.5 text-right tabular-nums text-gray-600" title={i.media === null ? undefined : moeda(i.media)}>{i.media === null ? "–" : compacto(i.media)}</td>
                <td className="px-2.5 py-1.5 text-right">{i.variacao === null ? <span className="text-gray-300">–</span> : <VariacaoAno v={i.variacao} subirE="ruim" />}</td>
                <td className="px-2.5 py-1.5 text-right tabular-nums text-gray-600">{i.parte === null ? "–" : percentual(i.parte, 0)}</td>
                <td className="px-2.5 py-1.5 text-right tabular-nums text-gray-700" title={moeda(i.acumulado)}>{compacto(i.acumulado)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-gray-200 bg-gray-50 font-semibold text-gray-900">
              <td className="px-2.5 py-2 text-left">Custo ADM</td>
              <td />
              <td className="px-2.5 py-2 text-right tabular-nums" title={moeda(dados.mes)}>{compacto(dados.mes)}</td>
              <td className="px-2.5 py-2 text-right tabular-nums" title={dados.media === null ? undefined : moeda(dados.media)}>{dados.media === null ? "–" : compacto(dados.media)}</td>
              <td />
              <td />
              <td className="px-2.5 py-2 text-right tabular-nums" title={moeda(dados.acumulado)}>{compacto(dados.acumulado)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-2 text-xs text-gray-500">{"A soma das categorias é o custo ADM do mês, o mesmo do cartão. O pessoal inclui folha, encargos, provisões e PJ da sede, com o timesheet e o rateio ADM."}{mesChave === mesParcial ? " * Mês em andamento: os custos dele ainda não estão completos." : ""}</p>
    </Cartao>
  );
}
