"use client";

// Prestadores PJ dentro do Custo de pessoal (cadastro do DP, aba PJs). Quadros ADITIVOS: sem PJ cadastrado nenhum deles aparece e a folha CLT segue igual.
// PJ nunca entra nos totais da folha CLT (regra do Rito): tem linha propria e o "Total com PJ" fica separado.

import { useEffect, useState } from "react";
import { Cartao } from "@/components/custos/ui";
import { mesCurto, mesLongo, moeda, moedaCompacta, moedaSemSimbolo } from "@/lib/custos/formato";
import type { CelulaPj } from "@/lib/pjs/pjs";
import { percentualTimesheet } from "@/lib/custoPessoal/formato";

const curto = (v: number) => (v ? moedaCompacta(v).replace("R$ ", "") : "–");
const soma = (xs: ReadonlyArray<number>) => xs.reduce((s, v) => s + v, 0);

type PjDaFolha = { mes: string; pessoa: string; fornecedor: string | null; referencia: string | null; semNota: boolean; valor: number; pctTimesheet?: number | null };
export type CentroPjTela = { codccu: string; nome: string; celulas: (CelulaPj | undefined)[] };

/** Quem sao os PJ de um centro de custo num mes (nao mostra nada quando nao ha PJ cadastrado). */
export function PjDoMes({ ccu, mes }: { ccu: string; mes: string }) {
  const [linhas, setLinhas] = useState<PjDaFolha[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setLinhas(null);
    fetch(`/api/custo-pessoal/pj?ccu=${encodeURIComponent(ccu)}&mes=${encodeURIComponent(mes)}`, { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (controller.signal.aborted) return;
        setLinhas(r.ok ? (j.pj as PjDaFolha[]) : []);
      })
      .catch(() => !controller.signal.aborted && setLinhas([]));
    return () => controller.abort();
  }, [ccu, mes]);
  if (!linhas || linhas.length === 0) return null;
  const total = soma(linhas.map((l) => l.valor));
  return (
    <div className="mt-5">
      <p className="mb-2 text-[13px] font-semibold text-gray-800">
        Prestadores PJ em {mesLongo(mes)} <span className="font-normal text-gray-500">· não entram no total da folha CLT acima</span>
      </p>
      <div className="overflow-x-auto rounded-xl border border-gray-100">
        <table className="w-full min-w-[640px] text-[13px]">
          <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-3 py-2 text-left">Pessoa</th>
              <th className="px-3 py-2 text-left">Fornecedor</th>
              <th className="px-3 py-2 text-left">Referência</th>
              <th className="px-3 py-2 text-right">Valor</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l, i) => (
              <tr key={`${l.pessoa}-${i}`} className="border-t border-gray-100">
                <td className="px-3 py-2 font-medium text-gray-900">{l.pessoa}</td>
                <td className="px-3 py-2 text-gray-600">{l.fornecedor ?? "–"}</td>
                <td className="px-3 py-2 text-gray-600">
                  {l.referencia ?? "–"}
                  {l.semNota && <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-500">sem nota fiscal</span>}
                  {l.pctTimesheet != null && <span title={`Timesheet aprovado: o valor deste PJ no mês é dividido entre os contratos pelas horas lançadas. Aqui ficam ${percentualTimesheet(l.pctTimesheet)} do valor.`} className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-800">timesheet {percentualTimesheet(l.pctTimesheet)}</span>}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-gray-900">{moedaSemSimbolo(l.valor)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-gray-200 bg-gray-50/80 font-semibold text-gray-900">
              <td className="px-3 py-2" colSpan={3}>{linhas.length} {linhas.length === 1 ? "lançamento" : "lançamentos"}</td>
              <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums" title={moeda(total)}>{moedaSemSimbolo(total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

/** Detalhe de um centro de custo: PJ mes a mes, a folha CLT e o total com PJ. */
export function PjCartaoDoCentro({ ccu, meses, mesFolha, pj, clt, onMes }: { ccu: string; meses: string[]; mesFolha: string; pj: (CelulaPj | undefined)[]; clt: number[]; onMes: (m: string) => void }) {
  const valores = pj.map((c) => c?.valor ?? 0);
  const totalPj = soma(valores);
  if (totalPj === 0) return null;
  const totalClt = soma(clt);
  const destaque = (m: string) => (m === mesFolha ? "bg-teal-50" : "");
  return (
    <Cartao titulo="Prestadores PJ" subtitulo="Cadastro do DP (aba PJs): o custo cai neste centro de custo. Fica fora dos totais da folha CLT; o total com PJ está na última linha.">
      <div className="overflow-x-auto rounded-xl border border-gray-100">
        <table className="w-full min-w-[640px] text-[13px] tabular-nums">
          <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
            <tr>
              <th className="sticky left-0 z-10 bg-gray-50 px-3 py-2 text-left">Linha</th>
              {meses.map((m) => (
                <th key={m} className="p-0 text-right">
                  <button type="button" onClick={() => onMes(m)} className={`w-full whitespace-nowrap px-2.5 py-2 text-right uppercase tracking-wide transition hover:bg-teal-50 ${m === mesFolha ? "bg-teal-50 font-bold text-teal-800" : ""}`}>{mesCurto(m)}</button>
                </th>
              ))}
              <th className="border-l border-gray-200 px-3 py-2 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-gray-100">
              <td className="sticky left-0 z-10 bg-white px-3 py-2 font-medium text-gray-900">Prestadores PJ</td>
              {valores.map((v, i) => <td key={meses[i]} className={`px-2.5 py-2 text-right ${destaque(meses[i])}`} title={v ? moeda(v) : ""}>{curto(v)}</td>)}
              <td className="border-l border-gray-100 px-3 py-2 text-right font-semibold text-gray-900" title={moeda(totalPj)}>{moedaCompacta(totalPj)}</td>
            </tr>
            <tr className="border-t border-gray-100">
              <td className="sticky left-0 z-10 bg-white px-3 py-2 text-gray-700">Folha CLT (com provisões e pró-labore)</td>
              {clt.map((v, i) => <td key={meses[i]} className={`px-2.5 py-2 text-right text-gray-700 ${destaque(meses[i])}`} title={v ? moeda(v) : ""}>{curto(v)}</td>)}
              <td className="border-l border-gray-100 px-3 py-2 text-right text-gray-700" title={moeda(totalClt)}>{moedaCompacta(totalClt)}</td>
            </tr>
            <tr className="border-t-2 border-gray-200 bg-gray-50/80 font-semibold text-gray-900">
              <td className="sticky left-0 z-10 bg-gray-50 px-3 py-2">Total com PJ</td>
              {valores.map((v, i) => <td key={meses[i]} className={`px-2.5 py-2 text-right ${destaque(meses[i])}`} title={moeda(v + (clt[i] ?? 0))}>{curto(v + (clt[i] ?? 0))}</td>)}
              <td className="border-l border-gray-200 px-3 py-2 text-right" title={moeda(totalPj + totalClt)}>{moedaCompacta(totalPj + totalClt)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <PjDoMes ccu={ccu} mes={mesFolha} />
    </Cartao>
  );
}

/** Visao geral: PJ por centro de custo e mes, com a folha CLT e o total com PJ do mesmo escopo. */
export function PjCartaoGeral({ meses, centros, cltPorMes, rotuloEscopo, onCentro }: { meses: string[]; centros: CentroPjTela[]; cltPorMes: number[]; rotuloEscopo: string; onCentro: (ccu: string) => void }) {
  if (centros.length === 0) return null;
  const linhas = centros
    .map((c) => ({ ...c, total: soma(c.celulas.map((x) => x?.valor ?? 0)) }))
    .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, "pt-BR"));
  const pjPorMes = meses.map((_, i) => soma(centros.map((c) => c.celulas[i]?.valor ?? 0)));
  const totalPj = soma(pjPorMes);
  const totalClt = soma(cltPorMes);
  return (
    <Cartao titulo="Prestadores PJ" subtitulo={`Cadastro do DP (aba PJs), ${rotuloEscopo}: o custo cai no centro de custo indicado. Fica fora dos totais da folha CLT acima.`}>
      <div className="overflow-x-auto rounded-xl border border-gray-100">
        <table className="w-full min-w-[760px] text-[13px] tabular-nums">
          <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
            <tr>
              <th className="sticky left-0 z-10 bg-gray-50 px-3 py-2 text-left">Centro de custo</th>
              {meses.map((m) => <th key={m} className="whitespace-nowrap px-2.5 py-2 text-right">{mesCurto(m)}</th>)}
              <th className="border-l border-gray-200 px-3 py-2 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((c) => (
              <tr key={c.codccu} className="border-t border-gray-100">
                <td className="sticky left-0 z-10 bg-white px-3 py-1.5">
                  <button type="button" onClick={() => onCentro(c.codccu)} className="text-left font-medium text-gray-900 hover:text-brand">{c.nome}</button>
                  <span className="ml-2 text-[11px] text-gray-400">CCU {c.codccu}</span>
                </td>
                {c.celulas.map((x, i) => (
                  <td key={meses[i]} className="px-2.5 py-1.5 text-right" title={x ? `${x.pessoas} ${x.pessoas === 1 ? "pessoa" : "pessoas"} · ${moeda(x.valor)}` : ""}>{curto(x?.valor ?? 0)}</td>
                ))}
                <td className="border-l border-gray-100 px-3 py-1.5 text-right font-semibold text-gray-900" title={moeda(c.total)}>{moedaCompacta(c.total)}</td>
              </tr>
            ))}
            <tr className="border-t-2 border-gray-200 bg-gray-50/80 font-semibold text-gray-900">
              <td className="sticky left-0 z-10 bg-gray-50 px-3 py-2">Total PJ</td>
              {pjPorMes.map((v, i) => <td key={meses[i]} className="px-2.5 py-2 text-right" title={moeda(v)}>{curto(v)}</td>)}
              <td className="border-l border-gray-200 px-3 py-2 text-right" title={moeda(totalPj)}>{moedaCompacta(totalPj)}</td>
            </tr>
            <tr className="border-t border-gray-100">
              <td className="sticky left-0 z-10 bg-white px-3 py-2 text-gray-700">Folha CLT (com provisões e pró-labore)</td>
              {cltPorMes.map((v, i) => <td key={meses[i]} className="px-2.5 py-2 text-right text-gray-700" title={moeda(v)}>{curto(v)}</td>)}
              <td className="border-l border-gray-100 px-3 py-2 text-right text-gray-700" title={moeda(totalClt)}>{moedaCompacta(totalClt)}</td>
            </tr>
            <tr className="border-t border-gray-200 bg-gray-50/80 font-semibold text-gray-900">
              <td className="sticky left-0 z-10 bg-gray-50 px-3 py-2">Total com PJ</td>
              {pjPorMes.map((v, i) => <td key={meses[i]} className="px-2.5 py-2 text-right" title={moeda(v + (cltPorMes[i] ?? 0))}>{curto(v + (cltPorMes[i] ?? 0))}</td>)}
              <td className="border-l border-gray-200 px-3 py-2 text-right" title={moeda(totalPj + totalClt)}>{moedaCompacta(totalPj + totalClt)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[12px] leading-snug text-gray-500">Clique no centro de custo para ver quem são os PJ. O cadastro é feito pelo DP na aba PJs; sem cadastro no mês, nada aparece aqui. O PJ conta aqui, no centro de custo que o DP indicou; no Resultado Operacional a nota dele no Senior sai de Custos, para não contar duas vezes.</p>
    </Cartao>
  );
}
