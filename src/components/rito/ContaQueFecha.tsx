"use client";

// Rito de Gestao, aba "Resultado geral": "Como o lucro fecha". A conta que a diretoria faz olhando os cartoes (faturamento menos custos, impostos e pessoal; resultado operacional menos custo ADM),
// feita na tela como uma subtracao de verdade: o faturamento em cima, o que sai embaixo e o resultado no fim, no mes e no acumulado do ano, com a prova de que bate ao centavo. O resultado de cada
// coluna e' o do cartao (nao e' recalculado aqui): se a conta nao fechar, a diferenca aparece em vermelho. Cada valor abre "de onde vem este numero". Em pe (e nao em linha) para caber em qualquer
// largura de janela.

import { Cartao } from "@/components/custos/ui";
import { moeda } from "@/lib/custos/formato";
import { diferencaDaConta } from "@/lib/rito/partes";
import type { MetricaId } from "@/lib/rito/variacao";
import type { AbrirDetalhe } from "./variacoes-ui";

export type ColunaDaConta = { id: string; rotulo: string; metrica: MetricaId };
/** Um periodo da conta (o mes ou o acumulado): um valor por linha da conta (o primeiro e' de onde se parte, os outros saem dele) e o resultado do cartao. */
export type LinhaDaConta = { id: string; rotulo: string; acumulado: boolean; valores: number[]; resultado: number };
export type ContaDoPeriodo = { id: string; titulo: string; colunas: ColunaDaConta[]; resultado: ColunaDaConta; linhas: LinhaDaConta[] };

/** Um centavo de diferenca e' arredondamento (a mesma tolerancia da conferencia com o Resultado Operacional); dois ou mais e' diferenca de verdade. */
export const TOLERANCIA_EM_CENTAVOS = 1;
export const fechaAoCentavo = (l: Pick<LinhaDaConta, "valores" | "resultado">): { bate: boolean; centavos: number } => {
  const centavos = diferencaDaConta(l.valores[0] ?? 0, l.valores.slice(1), l.resultado);
  return { bate: Math.abs(centavos) <= TOLERANCIA_EM_CENTAVOS, centavos };
};

const CLIQUE = "-mx-1 rounded px-1 py-0.5 transition hover:bg-brand/10 hover:text-brand-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40";

function Valor({ v, metrica, acumulado, onAbrir, rotulo, forte }: { v: number; metrica: MetricaId; acumulado: boolean; onAbrir?: AbrirDetalhe; rotulo: string; forte?: boolean }) {
  return (
    <td className={`whitespace-nowrap px-2 py-2 text-right tabular-nums ${acumulado ? "bg-gray-50" : ""} ${forte ? "font-semibold text-gray-900" : acumulado ? "font-medium" : ""}`}>
      {onAbrir
        ? <button type="button" onClick={() => onAbrir(metrica, null, acumulado)} title="Ver de onde vem este número" aria-label={`${rotulo}: ${moeda(v)}. Ver de onde vem`} className={CLIQUE}>{moeda(v)}</button>
        : moeda(v)}
    </td>
  );
}

function Conta({ conta, onAbrir }: { conta: ContaDoPeriodo; onAbrir?: AbrirDetalhe }) {
  const provas = conta.linhas.map(fechaAoCentavo);
  return (
    <div className="min-w-0 overflow-x-auto" data-conta={conta.id}>
      <table className="w-full min-w-[360px] table-fixed border-collapse text-[12.5px] min-[640px]:text-[13px]">
        <caption className="pb-1 text-left text-[11.5px] font-semibold uppercase tracking-wide text-gray-500">{conta.titulo}</caption>
        <colgroup>
          <col style={{ width: "36%" }} />
          {conta.linhas.map((l) => <col key={l.id} style={{ width: `${64 / conta.linhas.length}%` }} />)}
        </colgroup>
        <thead>
          <tr className="border-b border-gray-200 text-[11.5px] text-gray-500">
            <th className="px-2 py-2 text-left font-semibold"><span className="sr-only">Conta</span></th>
            {conta.linhas.map((l) => <th key={l.id} className="px-2 py-2 text-right align-bottom font-semibold leading-tight">{l.rotulo}</th>)}
          </tr>
        </thead>
        <tbody>
          {conta.colunas.map((c, k) => (
            <tr key={c.id} data-passo={c.id} className="border-b border-gray-50 text-gray-800">
              <th scope="row" className="px-2 py-2 text-left font-medium text-gray-700">{k === 0 ? c.rotulo : `(−) ${c.rotulo}`}</th>
              {conta.linhas.map((l) => <Valor key={l.id} v={l.valores[k] ?? 0} metrica={c.metrica} acumulado={l.acumulado} onAbrir={onAbrir} rotulo={`${c.rotulo}, ${l.rotulo}`} />)}
            </tr>
          ))}
          <tr data-passo={conta.resultado.id} className="border-t-2 border-gray-300">
            <th scope="row" className="px-2 py-2 text-left font-semibold text-gray-900">= {conta.resultado.rotulo}</th>
            {conta.linhas.map((l) => <Valor key={l.id} v={l.resultado} metrica={conta.resultado.metrica} acumulado={l.acumulado} onAbrir={onAbrir} rotulo={`${conta.resultado.rotulo}, ${l.rotulo}`} forte />)}
          </tr>
          <tr data-prova>
            <td />
            {conta.linhas.map((l, i) => {
              const { bate, centavos } = provas[i] ?? { bate: true, centavos: 0 };
              return (
                <td key={l.id} data-linha={l.id} data-fecha={bate ? "sim" : "nao"} className="px-2 pb-1 pt-0.5 text-right text-[12px]">
                  {bate
                    ? <span className="font-medium text-emerald-700" title="A conta fecha ao centavo com o número do cartão">✓ fecha</span>
                    : <span className="font-medium text-red-700" title="A conta não fecha com o número do cartão">diferença de {moeda(centavos / 100)}</span>}
                </td>
              );
            })}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export default function ContaQueFecha({ titulo, contas, onAbrir }: { titulo: string; contas: ReadonlyArray<ContaDoPeriodo>; onAbrir?: AbrirDetalhe }) {
  if (contas.length === 0) return null;
  return (
    <Cartao titulo={titulo} subtitulo="A conta dos cartões acima, no mês e no acumulado do ano. Clique num valor para ver de onde vem">
      <div className={`grid items-start gap-x-10 gap-y-6 ${contas.length > 1 ? "min-[1180px]:grid-cols-2" : "max-w-[620px]"}`} data-conta-que-fecha>
        {contas.map((c) => <Conta key={c.id} conta={c} onAbrir={onAbrir} />)}
      </div>
    </Cartao>
  );
}
