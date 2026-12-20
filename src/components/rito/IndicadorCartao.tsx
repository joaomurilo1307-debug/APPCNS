"use client";

// Rito de Gestao: o cartao de um numero (faturamento, resultado operacional, custo ADM, lucro, medicao): o valor do mes de referencia, quanto variou sobre o mes anterior e sobre o mesmo mes do
// ano anterior, a curva dos 12 meses e o acumulado do ano. Tudo calculado dos dados dos modulos; nao ha meta digitada.

import { mesLongo, moeda, percentual, variacaoTexto } from "@/lib/custos/formato";
import { variacaoPct, type ResumoDaMargem, type ResumoDoNumero, type Sentido } from "@/lib/rito/calculos";
import { Sparkline } from "./graficos";
import { abrevDoMes } from "./ui";

/** A variacao em formato de pilula: sempre com seta e sinal (a cor so' reforca), verde quando e' a direcao boa para aquele numero. */
function Pilula({ v, subirE, rotulo }: { v: number | null; subirE: "bom" | "ruim"; rotulo: string }) {
  if (v === null) return <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[12px] font-medium text-gray-500">{rotulo}: sem base</span>;
  const parado = Math.abs(v) < 0.005;
  const bom = (v > 0) === (subirE === "bom");
  const cor = parado ? "bg-gray-100 text-gray-600" : bom ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-medium ${cor}`}>
      <span className="tabular-nums">{variacaoTexto(v)}</span>
      <span className="font-normal opacity-80">{rotulo}</span>
    </span>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-gray-500">{rotulo}</dt>
      <dd className="text-right tabular-nums text-gray-800">{valor}</dd>
    </div>
  );
}

export default function IndicadorCartao({ titulo, cor, resumo, sentido, mes, mesRef, anteriorAno, margem, serie, nota }: {
  titulo: string;
  /** A cor do numero nos graficos (o pontinho ao lado do titulo liga o cartao a curva). */
  cor: string;
  resumo: ResumoDoNumero;
  sentido: Sentido;
  /** Mes de referencia (aaaa-mm). */
  mes: string;
  /** Indice do mes de referencia (0 a 11), para marcar a curva. */
  mesRef: number;
  /** O mesmo numero no mesmo mes do ano anterior; null = ainda nao ha dado do ano anterior (a pilula some). */
  anteriorAno: number | null;
  /** So' no cartao do resultado operacional: a margem do mes e do acumulado. */
  margem?: ResumoDaMargem;
  /** Os 12 meses do ano, null onde nao ha dado. */
  serie: ReadonlyArray<number | null>;
  nota?: string;
}) {
  const abrev = abrevDoMes(mes);
  const numeroDoMes = Number(mes.slice(5, 7));
  const abrevAnterior = numeroDoMes > 1 ? abrevDoMes(`${mes.slice(0, 4)}-${String(numeroDoMes - 1).padStart(2, "0")}`) : null;
  const anoAnterior = Number(mes.slice(0, 4)) - 1;
  const subirE = sentido === "maior" ? "bom" : "ruim";
  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-gray-100 bg-white p-5 shadow-soft">
      <header className="flex items-center gap-2">
        <i aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: cor }} />
        <h3 className="text-[12px] font-semibold uppercase tracking-wide text-gray-500">{titulo}</h3>
      </header>
      <p className="mt-3 whitespace-nowrap text-[26px] font-semibold leading-none tracking-tight text-gray-900">{moeda(resumo.mes)}</p>
      <p className="mt-1.5 text-[12.5px] text-gray-500">em {mesLongo(mes)}{margem && margem.mes !== null ? ` · margem ${percentual(margem.mes, 1)}` : ""}</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {resumo.mesAnterior === null ? <Pilula v={null} subirE={subirE} rotulo={abrevAnterior ? `vs ${abrevAnterior}` : "vs mês anterior"} /> : <Pilula v={variacaoPct(resumo.mes, resumo.mesAnterior)} subirE={subirE} rotulo={`vs ${abrevAnterior ?? "mês anterior"}`} />}
        {anteriorAno !== null && <Pilula v={variacaoPct(resumo.mes, anteriorAno)} subirE={subirE} rotulo={`vs ${abrev}/${anoAnterior}`} />}
      </div>
      <div className="mt-3">
        <Sparkline valores={serie} cor={cor} mesRef={mesRef} rotulo={`${titulo}: curva dos 12 meses de ${mes.slice(0, 4)}`} />
        <p className="mt-0.5 flex justify-between text-[11px] text-gray-400"><span>jan</span><span>dez</span></p>
      </div>
      <dl className="mt-3 space-y-1.5 border-t border-gray-100 pt-3 text-[13px]">
        <Linha rotulo={`Acumulado até ${abrev}`} valor={moeda(resumo.acumulado)} />
        <Linha rotulo={`Média mensal (jan a ${abrev})`} valor={resumo.media === null ? "–" : moeda(resumo.media)} />
        {margem && <Linha rotulo="Margem acumulada" valor={margem.acumulada === null ? "–" : percentual(margem.acumulada, 1)} />}
      </dl>
      {nota && <p className="mt-2 text-[11.5px] leading-snug text-gray-400">{nota}</p>}
    </article>
  );
}
