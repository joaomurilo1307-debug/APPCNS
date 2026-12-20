"use client";

// Cartao de um numero do Rito (faturamento, resultado operacional, custo ADM ou lucro): o mes de referencia contra a meta, o acumulado do ano e o que falta.

import { mesLongo, moeda, percentual } from "@/lib/custos/formato";
import { variacaoPct, type ResumoDaMargem, type ResumoDaMeta, type Sentido } from "@/lib/rito/calculos";
import { BarraDeMeta, SeloDaMeta, VariacaoAno, abrevDoMes, tomDaSituacao } from "./ui";

function Linha({ rotulo, valor, destaque }: { rotulo: string; valor: string; destaque?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-gray-500">{rotulo}</dt>
      <dd className="text-right tabular-nums text-gray-800">
        {valor}
        {destaque && <span className="ml-1.5 text-[12px] font-semibold text-gray-500">{destaque}</span>}
      </dd>
    </div>
  );
}

const saldoTexto = (saldo: number, sentido: Sentido): string => {
  if (Math.abs(saldo) < 0.005) return "exatamente na meta";
  if (sentido === "maior") return saldo > 0 ? `${moeda(saldo)} acima da meta` : `${moeda(-saldo)} abaixo da meta`;
  return saldo > 0 ? `${moeda(saldo)} abaixo do teto` : `${moeda(-saldo)} acima do teto`;
};

export default function CartaoMeta({ titulo, resumo, sentido, mes, anterior, margem }: {
  titulo: string;
  resumo: ResumoDaMeta;
  sentido: Sentido;
  /** Mes de referencia (aaaa-mm). */
  mes: string;
  /** O mesmo numero no mesmo mes do ano anterior; null = ainda nao ha dado do ano anterior. */
  anterior: number | null;
  /** So' no cartao do resultado operacional: a margem do mes e do acumulado contra a margem da meta. */
  margem?: ResumoDaMargem;
}) {
  const m = resumo.mes, a = resumo.acumulado;
  const semMeta = m.situacao === "sem-meta";
  const alvo = sentido === "maior" ? "da meta" : "do teto";
  const abrev = abrevDoMes(mes);
  const anoAnterior = Number(mes.slice(0, 4)) - 1;
  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-gray-100 bg-white p-5 shadow-soft">
      <header className="flex items-start justify-between gap-2">
        <h3 className="text-[12px] font-semibold uppercase tracking-wide text-gray-500">{titulo}</h3>
        <SeloDaMeta situacao={m.situacao} sentido={sentido} />
      </header>
      <p className="mt-2 whitespace-nowrap text-[22px] font-semibold leading-none tracking-tight tabular-nums text-gray-900">{moeda(m.realizado)}</p>
      <p className="mt-1 text-[12.5px] text-gray-500">no mês de {mesLongo(mes)}</p>
      <BarraDeMeta pct={m.atingimento} situacao={m.situacao} />
      <p className={`mt-1.5 text-[12.5px] font-medium ${tomDaSituacao(m.situacao)}`}>
        {semMeta ? "Meta do mês não cadastrada" : `${m.atingimento === null ? "" : `${percentual(m.atingimento, 0)} ${alvo} · `}${saldoTexto(m.saldo, sentido)}`}
      </p>
      <dl className="mt-4 space-y-1.5 border-t border-gray-100 pt-3 text-[13px]">
        <Linha rotulo="Meta do mês" valor={semMeta ? "–" : moeda(m.meta)} />
        <Linha rotulo={`Acumulado até ${abrev}`} valor={moeda(a.realizado)} destaque={a.atingimento === null ? undefined : percentual(a.atingimento, 0)} />
        <Linha rotulo="Meta acumulada" valor={a.situacao === "sem-meta" ? "–" : moeda(a.meta)} />
        <Linha rotulo="Meta do ano" valor={resumo.ano.meta === 0 ? "–" : moeda(resumo.ano.meta)} />
        {resumo.ano.meta !== 0 && (
          <Linha rotulo={sentido === "maior" ? "Falta para a meta do ano" : resumo.ano.falta >= 0 ? "Ainda cabe no ano" : "Acima do teto do ano em"} valor={moeda(Math.abs(resumo.ano.falta))} />
        )}
        {margem && (
          <>
            <Linha rotulo="Margem do mês" valor={margem.mes.realizado === null ? "–" : percentual(margem.mes.realizado, 1)} destaque={!margem.mes.meta ? undefined : `meta ${percentual(margem.mes.meta, 1)}`} />
            <Linha rotulo="Margem acumulada" valor={margem.acumulado.realizado === null ? "–" : percentual(margem.acumulado.realizado, 1)} destaque={!margem.acumulado.meta ? undefined : `meta ${percentual(margem.acumulado.meta, 1)}`} />
          </>
        )}
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-gray-500">{`vs ${abrev}/${anoAnterior}`}</dt>
          <dd>{anterior === null ? <span className="text-gray-400">sem dado</span> : <VariacaoAno v={variacaoPct(m.realizado, anterior)} subirE={sentido === "maior" ? "bom" : "ruim"} />}</dd>
        </div>
      </dl>
    </article>
  );
}
