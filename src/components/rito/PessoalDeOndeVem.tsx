"use client";

// Rito de Gestao: de onde vem o custo de pessoal de cada centro no Resultado (as mesmas contas da tela Custo de pessoal):
//   Pessoas lancadas + Timesheet = Custo do centro; + Rateio ADM = Pessoal no Resultado.
// O timesheet (custo que passa de um centro para outro pelas horas aprovadas) e o rateio ADM (nucleos ADM divididos entre os contratos) so' mudam o custo de lugar: somando todos os centros
// da empresa dao zero. A conferencia aparece so' quando a tela mostra a empresa toda; com um recorte (area, cliente ou filtro de contratos) o quadro avisa por que nao vale.

import { Cartao } from "@/components/custos/ui";
import { moeda } from "@/lib/custos/formato";
import type { Conservacao, QuadroDePessoal } from "@/lib/rito/pessoal";
import { NomeAbre } from "./ui";

const valor = (v: number): string => (Math.abs(v) < 0.005 ? "–" : moeda(v));
const cor = (v: number): string => (v < 0 ? "text-red-600" : "");

export default function PessoalDeOndeVem({ titulo, subtitulo, quadro, periodo, rateioLigado, rateioDisponivel, conservacao, semConferencia, onAbrir }: {
  titulo: string; subtitulo: string; quadro: QuadroDePessoal; periodo: string;
  /** O rateio ADM esta ligado (a coluna do rateio aparece). */
  rateioLigado: boolean;
  /** A empresa tem rateio ADM (o botao "Rateio ADM" existe). */
  rateioDisponivel: boolean;
  /** Soma de timesheet e rateio ADM de TODOS os centros da empresa; null quando a tela nao mostra a empresa toda. */
  conservacao: Conservacao | null;
  /** Por que a conferencia nao vale nesta visao (area, cliente ou filtro de contratos). */
  semConferencia: string | null;
  onAbrir?: (codccu: string) => void;
}) {
  if (quadro.centros.length === 0) return null;
  const { soma } = quadro;
  // CLT e PJ do "Pessoal no Resultado" de cada centro (CLT + PJ = o Pessoal no Resultado): so' quando a API trouxe a abertura do PJ
  const comVinculo = quadro.pj !== undefined;
  const clt = (total: number, pj: number | undefined): number => Math.round((total - (pj ?? 0)) * 100) / 100;
  return (
    <Cartao titulo={titulo} subtitulo={subtitulo}>
      <div className="overflow-x-auto rounded-xl border border-gray-100">
        <table className={`w-full ${rateioLigado ? (comVinculo ? "min-w-[1060px]" : "min-w-[900px]") : (comVinculo ? "min-w-[920px]" : "min-w-[760px]")} text-[13px] tabular-nums`} aria-label="Pessoal de cada centro no Resultado">
          <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
            <tr>
              <th className="sticky left-0 z-[1] bg-gray-50 px-3 py-2 text-left">Centro de custo</th>
              <th className="px-3 py-2 text-right" title="Folha CLT (com encargos e provisões) e PJ da sede lançados neste centro, antes de dividir por timesheet">Pessoas lançadas</th>
              <th className="px-3 py-2 text-right" title="Custo que saiu para outros contratos (−) ou veio de outras equipes (+), pelas horas aprovadas no timesheet">Timesheet</th>
              <th className="px-3 py-2 text-right" title="Pessoas lançadas + timesheet">Custo do centro</th>
              {rateioLigado && <th className="px-3 py-2 text-right" title="Custo dos núcleos ADM dividido entre os contratos: recebido (+) ou enviado (−)">Rateio ADM</th>}
              <th className="border-l border-gray-200 px-3 py-2 text-right" title={rateioLigado ? "Custo do centro + rateio ADM: o Pessoal que entra no resultado do centro" : "Sem rateio ADM: é o custo do próprio centro"}>Pessoal no Resultado</th>
              {comVinculo && <th className="border-l border-gray-100 px-3 py-2 text-right" title="Parte do Pessoal no Resultado que é folha CLT, encargos, provisões e pró-labore">Dele, CLT</th>}
              {comVinculo && <th className="px-3 py-2 text-right" title="Parte do Pessoal no Resultado que é PJ da sede lançado pelo DP">Dele, PJ</th>}
            </tr>
          </thead>
          <tbody>
            {quadro.centros.map((c) => (
              <tr key={c.codccu} data-ccu={c.codccu} className="border-t border-gray-100 hover:bg-gray-50/70">
                <td className="sticky left-0 z-[1] bg-white px-3 py-1.5">
                  {c.tipo === "CONTRATO" ? <NomeAbre nome={c.nome} codccu={c.codccu} onAbrir={onAbrir} className="inline-block max-w-[260px] truncate align-bottom font-medium text-gray-900" /> : <span className="font-medium text-gray-900">{c.nome}</span>}
                  <span className="ml-2 text-[11px] text-gray-400">CCU {c.codccu}</span>
                </td>
                <td className="whitespace-nowrap px-3 py-1.5 text-right" title={moeda(c.p.lancadas)}>{valor(c.p.lancadas)}</td>
                <td className={`whitespace-nowrap px-3 py-1.5 text-right ${cor(c.p.timesheet)}`} title={moeda(c.p.timesheet)}>{valor(c.p.timesheet)}</td>
                <td className="whitespace-nowrap px-3 py-1.5 text-right" title={moeda(c.p.doCentro)}>{valor(c.p.doCentro)}</td>
                {rateioLigado && <td className={`whitespace-nowrap px-3 py-1.5 text-right ${cor(c.p.rateioAdm)}`} title={moeda(c.p.rateioAdm)}>{valor(c.p.rateioAdm)}</td>}
                <td className="whitespace-nowrap border-l border-gray-100 px-3 py-1.5 text-right font-semibold text-gray-900" title={moeda(c.p.noResultado)}>{valor(c.p.noResultado)}</td>
                {comVinculo && <td className="whitespace-nowrap border-l border-gray-100 px-3 py-1.5 text-right text-gray-700" title={moeda(clt(c.p.noResultado, c.pj))}>{valor(clt(c.p.noResultado, c.pj))}</td>}
                {comVinculo && <td className="whitespace-nowrap px-3 py-1.5 text-right text-gray-700" title={moeda(c.pj ?? 0)}>{valor(c.pj ?? 0)}</td>}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-gray-200 bg-gray-50 font-semibold text-gray-900">
              <td className="sticky left-0 z-[1] bg-gray-50 px-3 py-2 text-left">Total · {periodo}</td>
              <td className="whitespace-nowrap px-3 py-2 text-right" title={moeda(soma.lancadas)}>{moeda(soma.lancadas)}</td>
              <td className={`whitespace-nowrap px-3 py-2 text-right ${cor(soma.timesheet)}`} title={moeda(soma.timesheet)}>{moeda(soma.timesheet)}</td>
              <td className="whitespace-nowrap px-3 py-2 text-right" title={moeda(soma.doCentro)}>{moeda(soma.doCentro)}</td>
              {rateioLigado && <td className={`whitespace-nowrap px-3 py-2 text-right ${cor(soma.rateioAdm)}`} title={moeda(soma.rateioAdm)}>{moeda(soma.rateioAdm)}</td>}
              <td className="whitespace-nowrap border-l border-gray-200 px-3 py-2 text-right" title={moeda(soma.noResultado)}>{moeda(soma.noResultado)}</td>
              {comVinculo && <td className="whitespace-nowrap border-l border-gray-200 px-3 py-2 text-right" title={moeda(clt(soma.noResultado, quadro.pj))}>{moeda(clt(soma.noResultado, quadro.pj))}</td>}
              {comVinculo && <td className="whitespace-nowrap px-3 py-2 text-right" title={moeda(quadro.pj ?? 0)}>{moeda(quadro.pj ?? 0)}</td>}
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="mt-3 space-y-1.5 text-[12.5px] leading-snug text-gray-600">
        <p>
          <b>Pessoas lançadas + Timesheet = Custo do centro.</b> Timesheet é o custo que passa de um centro para outro pelas horas aprovadas (negativo = o centro cedeu; positivo = recebeu).{" "}
          {rateioLigado ? <><b>+ Rateio ADM = Pessoal no Resultado:</b> o custo dos núcleos ADM dividido entre os contratos.</> : <>Sem o rateio ADM, o Pessoal no Resultado é o custo do próprio centro{rateioDisponivel ? "; o botão Rateio ADM, no topo da tela, liga a divisão" : ""}.</>}
        </p>
        {conservacao ? (
          conservacao.confere ? (
            <p className="text-emerald-800" role="status"><b>Confere:</b> somando todos os centros da empresa (contratos e núcleos ADM, também os que não aparecem nesta tela), o timesheet dá {moeda(conservacao.timesheet)}{rateioLigado ? ` e o rateio ADM dá ${moeda(conservacao.rateioAdm)}` : ""}: o que um centro cede, outro recebe, então o total de pessoal da empresa não muda.</p>
          ) : (
            <p className="text-amber-800" role="alert"><b>Atenção:</b> somando todos os centros da empresa, o timesheet dá {moeda(conservacao.timesheet)} e o rateio ADM dá {moeda(conservacao.rateioAdm)}, e deveriam dar zero. Confira o custo de pessoal no módulo Custo de pessoal.</p>
          )
        ) : semConferencia ? (
          <p className="text-amber-800">{semConferencia}</p>
        ) : null}
      </div>
    </Cartao>
  );
}
