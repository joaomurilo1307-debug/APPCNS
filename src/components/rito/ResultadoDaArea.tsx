"use client";

// Rito de Gestao, visao de uma area: o resultado dos contratos, o custo dos ADM que atendem so' essa area e o resultado da area (a mesma conta da linha "Resultado da area" do Resultado
// Operacional). Fica sempre aberto: o resultado dos contratos (cartao de cima) NAO desconta o ADM da area, e a diferenca precisa estar a vista, mes a mes, com os nucleos que a formam.

import Link from "next/link";
import { Cartao } from "@/components/custos/ui";
import { mesLongo, moeda, percentual } from "@/lib/custos/formato";
import type { QuadroDaArea } from "@/lib/rito/areaAdm";
import { ROTULO_AREA_RITO, mesesDoAno } from "@/lib/rito/calculos";
import { abrevDoMes, compacto } from "./ui";

const cor = (v: number): string => (v < 0 ? "text-red-600" : "text-gray-900");

function Parcela({ prefixo, titulo, valor, detalhe, destaque = false }: { prefixo?: string; titulo: string; valor: number; detalhe: string; destaque?: boolean }) {
  return (
    <div className={`min-w-0 rounded-xl border px-4 py-3 ${destaque ? "border-brand/30 bg-brand-light/50" : "border-gray-100 bg-white"}`}>
      <p className="text-[11.5px] font-semibold uppercase tracking-wide text-gray-500">{prefixo ? <span className="mr-1 text-gray-400">{prefixo}</span> : null}{titulo}</p>
      <p className={`mt-1 truncate text-[22px] font-semibold leading-tight tabular-nums ${cor(valor)}`} title={moeda(valor)}>{moeda(valor)}</p>
      <p className="mt-0.5 text-[12px] leading-snug text-gray-500">{detalhe}</p>
    </div>
  );
}

export default function ResultadoDaArea({ quadro, ano, mesRef, mesParcial, temDado, enderecoRO, rateioLigado }: {
  quadro: QuadroDaArea; ano: number; mesRef: number; mesParcial: string; temDado: ReadonlyArray<boolean>; enderecoRO?: string; rateioLigado: boolean;
}) {
  const nome = ROTULO_AREA_RITO[quadro.area];
  const meses = mesesDoAno(ano);
  const ate = Math.min(Math.max(mesRef, 0), 11);
  const a = quadro.acumulado;
  const semAdm = quadro.nucleos.length === 0;
  return (
    <Cartao
      titulo={`Resultado da ${nome}: dos contratos ao resultado da área`}
      subtitulo={`De janeiro até ${mesLongo(meses[ate])}. O resultado dos contratos não desconta o ADM da área; aqui os dois aparecem juntos, com a mesma conta da linha “Resultado da área” do Resultado Operacional`}
      acao={enderecoRO ? <Link href={enderecoRO} className="text-[13px] font-semibold text-brand underline">Conferir no Resultado Operacional</Link> : undefined}
    >
      <div aria-label={`Resultado da ${nome} no acumulado`} className="grid grid-cols-1 gap-3 min-[820px]:grid-cols-3">
        <Parcela titulo="Resultado dos contratos" valor={a.resultadoContratos} detalhe={`o mesmo do cartão acima${a.margemContratos === null ? "" : ` · margem ${percentual(a.margemContratos, 1)}`}`} />
        <Parcela prefixo="(−)" titulo={`ADM da ${nome}`} valor={a.admDaArea} detalhe={semAdm ? "nenhum núcleo ADM desta área tem custo no período" : quadro.nucleos.map((n) => n.nome).join(" · ")} />
        <Parcela prefixo="(=)" titulo={`Resultado da ${nome}`} valor={a.resultadoDaArea} destaque detalhe={a.margemDaArea === null ? "sem faturamento no período" : `margem ${percentual(a.margemDaArea, 1)} sobre o faturamento`} />
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-gray-200 text-[11.5px] uppercase tracking-wide text-gray-500">
              <th className="px-2.5 py-2 text-left font-semibold">Mês</th>
              <th className="px-2.5 py-2 text-right font-semibold">Resultado dos contratos</th>
              <th className="px-2.5 py-2 text-right font-semibold">(−) ADM da {nome}</th>
              <th className="px-2.5 py-2 text-right font-semibold">(=) Resultado da {nome}</th>
            </tr>
          </thead>
          <tbody>
            {meses.map((m, i) => {
              if (!temDado[i]) return null;
              const q = quadro.meses[i];
              const tom = m === mesParcial ? "italic text-gray-500" : i === ate ? "bg-sky-50/70 font-medium text-gray-900" : "text-gray-700";
              return (
                <tr key={m} className={`border-b border-gray-50 ${tom}`}>
                  <td className="whitespace-nowrap px-2.5 py-1.5 text-left">{abrevDoMes(m)}{m === mesParcial ? "*" : ""}</td>
                  <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums" title={moeda(q.resultadoContratos)}>{compacto(q.resultadoContratos)}</td>
                  <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums" title={moeda(q.admDaArea)}>{Math.abs(q.admDaArea) < 0.005 ? <span className="text-gray-300">–</span> : compacto(q.admDaArea)}</td>
                  <td className={`whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums ${q.resultadoDaArea < 0 ? "text-red-600" : ""}`} title={moeda(q.resultadoDaArea)}>{compacto(q.resultadoDaArea)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-gray-200 bg-gray-50 font-semibold text-gray-900">
              <td className="whitespace-nowrap px-2.5 py-1.5 text-left">Acumulado até {abrevDoMes(meses[ate])}</td>
              <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums" title={moeda(a.resultadoContratos)}>{compacto(a.resultadoContratos)}</td>
              <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums" title={moeda(a.admDaArea)}>{Math.abs(a.admDaArea) < 0.005 ? <span className="text-gray-300">–</span> : compacto(a.admDaArea)}</td>
              <td className={`whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums ${a.resultadoDaArea < 0 ? "text-red-600" : ""}`} title={moeda(a.resultadoDaArea)}>{compacto(a.resultadoDaArea)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {!semAdm && (
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12.5px] text-gray-600" aria-label={`Núcleos ADM da ${nome}`}>
          {quadro.nucleos.map((n) => (
            <li key={n.codccu}><span className="font-medium text-gray-800">{n.nome}</span> <span className="text-gray-400">CCU {n.codccu}</span> · {moeda(n.acumulado)} no período</li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-gray-500">
        {"O ADM da área é o custo (custos e pessoal) dos núcleos administrativos que atendem só esta área. Os demais núcleos ADM são a estrutura da empresa e aparecem na visão da empresa, no custo ADM."}
        {rateioLigado ? " Com o rateio ADM ligado, parte do pessoal desses núcleos já foi dividida entre os contratos e o que sobrou nos núcleos é o que está aqui." : ""}
        {meses.includes(mesParcial) ? " * Mês em andamento." : ""}
      </p>
    </Cartao>
  );
}
