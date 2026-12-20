"use client";

// Cartao de um numero do Rito (faturamento, resultado operacional, custo ADM ou lucro): o valor do mes de referencia, o acumulado do ano, a media mensal e a comparacao com o mes anterior
// e com o mesmo mes do ano anterior. Tudo calculado dos dados dos modulos; nao ha meta digitada.

import { mesLongo, moeda, percentual } from "@/lib/custos/formato";
import { variacaoPct, type ResumoDaMargem, type ResumoDoNumero, type Sentido } from "@/lib/rito/calculos";
import { VariacaoAno, abrevDoMes } from "./ui";

function Linha({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-gray-500">{rotulo}</dt>
      <dd className="text-right tabular-nums text-gray-800">{valor}</dd>
    </div>
  );
}

export default function CartaoNumero({ titulo, resumo, sentido, mes, anteriorAno, margem }: {
  titulo: string;
  resumo: ResumoDoNumero;
  sentido: Sentido;
  /** Mes de referencia (aaaa-mm). */
  mes: string;
  /** O mesmo numero no mesmo mes do ano anterior; null = ainda nao ha dado do ano anterior. */
  anteriorAno: number | null;
  /** So' no cartao do resultado operacional: a margem do mes e do acumulado. */
  margem?: ResumoDaMargem;
}) {
  const abrev = abrevDoMes(mes);
  const numeroDoMes = Number(mes.slice(5, 7));
  const abrevAnterior = numeroDoMes > 1 ? abrevDoMes(`${mes.slice(0, 4)}-${String(numeroDoMes - 1).padStart(2, "0")}`) : null;
  const anoAnterior = Number(mes.slice(0, 4)) - 1;
  const subirE = sentido === "maior" ? "bom" : "ruim";
  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-gray-100 bg-white p-5 shadow-soft">
      <h3 className="text-[12px] font-semibold uppercase tracking-wide text-gray-500">{titulo}</h3>
      <p className="mt-2 whitespace-nowrap text-[22px] font-semibold leading-none tracking-tight tabular-nums text-gray-900">{moeda(resumo.mes)}</p>
      <p className="mt-1 text-[12.5px] text-gray-500">no mês de {mesLongo(mes)}</p>
      <dl className="mt-4 space-y-1.5 border-t border-gray-100 pt-3 text-[13px]">
        <Linha rotulo={`Acumulado até ${abrev}`} valor={moeda(resumo.acumulado)} />
        <Linha rotulo={`Média mensal (jan a ${abrev})`} valor={resumo.media === null ? "–" : moeda(resumo.media)} />
        {margem && (
          <>
            <Linha rotulo="Margem do mês" valor={margem.mes === null ? "–" : percentual(margem.mes, 1)} />
            <Linha rotulo="Margem acumulada" valor={margem.acumulada === null ? "–" : percentual(margem.acumulada, 1)} />
          </>
        )}
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-gray-500">{abrevAnterior ? `vs ${abrevAnterior}` : "vs mês anterior"}</dt>
          <dd>{resumo.mesAnterior === null ? <span className="text-gray-400">sem dado</span> : <VariacaoAno v={variacaoPct(resumo.mes, resumo.mesAnterior)} subirE={subirE} />}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-gray-500">{`vs ${abrev}/${anoAnterior}`}</dt>
          <dd>{anteriorAno === null ? <span className="text-gray-400">sem dado</span> : <VariacaoAno v={variacaoPct(resumo.mes, anteriorAno)} subirE={subirE} />}</dd>
        </div>
      </dl>
    </article>
  );
}
