"use client";

// Rito de Gestao, aba "Resultado geral": os quatro numeros da diretoria (faturamento, resultado operacional, custo ADM e lucro), um grafico por numero e a tabela mes a mes.
// Por area (Engenharia ou Ambiental) ficam faturamento e resultado operacional (o custo ADM e o lucro sao da empresa). Nada e' digitado: sao os numeros do Resultado Operacional.

import { Cartao } from "@/components/custos/ui";
import { COR } from "@/components/resultado/graficos";
import { moeda, moedaCompacta, percentual } from "@/lib/custos/formato";
import { margemDe } from "@/lib/resultado/calculo";
import { mesesDoAno, resumirMargem, resumirNumero, type AreaDoRito, type RealizadoDoAno } from "@/lib/rito/calculos";
import CartaoNumero from "./CartaoNumero";
import GraficoMes, { type PontoMes } from "./GraficoMes";
import { abrevDoMes } from "./ui";

export type FiltroArea = "todas" | AreaDoRito;

const Dinheiro = ({ v }: { v: number | null }) => (
  <td title={v === null ? undefined : moeda(v)} className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums">{v === null ? <span className="text-gray-300">–</span> : moedaCompacta(v)}</td>
);
const Pct = ({ v }: { v: number | null }) => (
  <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums">{v === null ? <span className="text-gray-300">–</span> : percentual(v, 1)}</td>
);

export default function PainelGeral({ ano, mesRef, mesParcial, area, real, realAnt }: {
  ano: number; mesRef: number; mesParcial: string; area: FiltroArea; real: RealizadoDoAno; realAnt: RealizadoDoAno;
}) {
  const meses = mesesDoAno(ano);
  const empresa = area === "todas";
  const sr = area === "todas" ? real.empresa : real.areas[area];
  const sa = area === "todas" ? realAnt.empresa : realAnt.areas[area];
  const ate = Math.min(Math.max(mesRef, 0), 11);
  const mesChave = meses[ate];
  const temAnt = !!realAnt.temDado[ate];

  const fat = resumirNumero(sr.faturamento, real.temDado, ate);
  const ro = resumirNumero(sr.resultado, real.temDado, ate);
  const margem = resumirMargem(sr.resultado, sr.faturamento, ate);
  const adm = empresa ? resumirNumero(real.empresa.custoAdm, real.temDado, ate) : null;
  const lucro = empresa ? resumirNumero(real.empresa.lucro, real.temDado, ate) : null;
  const margemMedia = fat.media !== null && ro.media !== null ? margemDe(ro.media, fat.media) : null;

  const pontos = (serie: number[], anterior: number[]): PontoMes[] => meses.map((mes, i) => ({ mes, valor: real.temDado[i] ? serie[i] : null, anterior: realAnt.temDado[i] ? anterior[i] : null }));

  return (
    <div className="space-y-5">
      <div className={`grid grid-cols-1 gap-4 min-[920px]:grid-cols-2 ${empresa ? "min-[1360px]:grid-cols-4" : ""}`}>
        <CartaoNumero titulo="Faturamento" resumo={fat} sentido="maior" mes={mesChave} anteriorAno={temAnt ? sa.faturamento[ate] : null} />
        <CartaoNumero titulo="Resultado operacional" resumo={ro} sentido="maior" mes={mesChave} anteriorAno={temAnt ? sa.resultado[ate] : null} margem={margem} />
        {adm && <CartaoNumero titulo="Custo ADM" resumo={adm} sentido="menor" mes={mesChave} anteriorAno={temAnt ? realAnt.empresa.custoAdm[ate] : null} />}
        {lucro && <CartaoNumero titulo="Lucro" resumo={lucro} sentido="maior" mes={mesChave} anteriorAno={temAnt ? realAnt.empresa.lucro[ate] : null} />}
      </div>

      <div className="grid grid-cols-1 gap-4 min-[1160px]:grid-cols-2">
        <Cartao titulo="Faturamento" subtitulo="Receita dos contratos mês a mês. A linha tracejada é a média mensal do ano até o mês de referência">
          <GraficoMes pontos={pontos(sr.faturamento, sa.faturamento)} cor={COR.receita} media={fat.media} parcial={mesParcial} rotulo="Faturamento" />
        </Cartao>
        <Cartao titulo="Resultado operacional" subtitulo="Faturamento menos custos e pessoal dos contratos, antes do custo ADM">
          <GraficoMes pontos={pontos(sr.resultado, sa.resultado)} cor={COR.receita} media={ro.media} parcial={mesParcial} rotulo="Resultado operacional" />
        </Cartao>
        {adm && lucro && (
          <>
            <Cartao titulo="Custo ADM" subtitulo="Custos e pessoal dos centros administrativos; abaixo da média é melhor">
              <GraficoMes pontos={pontos(real.empresa.custoAdm, realAnt.empresa.custoAdm)} cor={COR.custo} media={adm.media} parcial={mesParcial} rotulo="Custo ADM" />
            </Cartao>
            <Cartao titulo="Lucro" subtitulo="Resultado operacional menos o custo ADM">
              <GraficoMes pontos={pontos(real.empresa.lucro, realAnt.empresa.lucro)} cor={COR.receita} media={lucro.media} parcial={mesParcial} rotulo="Lucro" />
            </Cartao>
          </>
        )}
      </div>

      <Cartao titulo="Mês a mês" subtitulo={`Números de ${ano}. O acumulado e a média mensal vão de janeiro até o mês de referência`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-gray-200 text-[11.5px] uppercase tracking-wide text-gray-500">
                <th className="px-2.5 py-2 text-left font-semibold">Mês</th>
                <th className="px-2.5 py-2 text-right font-semibold">Faturamento</th>
                <th className="px-2.5 py-2 text-right font-semibold">Resultado operacional</th>
                <th className="px-2.5 py-2 text-right font-semibold">Margem</th>
                {empresa && <th className="px-2.5 py-2 text-right font-semibold">Custo ADM</th>}
                {empresa && <th className="px-2.5 py-2 text-right font-semibold">Lucro</th>}
              </tr>
            </thead>
            <tbody>
              {meses.map((m, i) => {
                const tem = real.temDado[i];
                const tom = m === mesParcial ? "italic text-gray-500" : i === ate ? "bg-sky-50/70 font-medium text-gray-900" : "text-gray-700";
                return (
                  <tr key={m} className={`border-b border-gray-50 ${tom}`}>
                    <td className="whitespace-nowrap px-2.5 py-1.5 text-left">{abrevDoMes(m)}{m === mesParcial ? "*" : ""}</td>
                    <Dinheiro v={tem ? sr.faturamento[i] : null} />
                    <Dinheiro v={tem ? sr.resultado[i] : null} />
                    <Pct v={tem ? margemDe(sr.resultado[i], sr.faturamento[i]) : null} />
                    {empresa && <Dinheiro v={tem ? real.empresa.custoAdm[i] : null} />}
                    {empresa && <Dinheiro v={tem ? real.empresa.lucro[i] : null} />}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-gray-200 bg-gray-50 font-semibold text-gray-900">
                <td className="whitespace-nowrap px-2.5 py-1.5 text-left">Acumulado até {abrevDoMes(mesChave)}</td>
                <Dinheiro v={fat.acumulado} />
                <Dinheiro v={ro.acumulado} />
                <Pct v={margem.acumulada} />
                {adm && <Dinheiro v={adm.acumulado} />}
                {lucro && <Dinheiro v={lucro.acumulado} />}
              </tr>
              <tr className="bg-gray-50 font-medium text-gray-600">
                <td className="whitespace-nowrap px-2.5 py-1.5 text-left">Média mensal</td>
                <Dinheiro v={fat.media} />
                <Dinheiro v={ro.media} />
                <Pct v={margemMedia} />
                {adm && <Dinheiro v={adm.media} />}
                {lucro && <Dinheiro v={lucro.media} />}
              </tr>
            </tfoot>
          </table>
        </div>
        {meses.includes(mesParcial) && <p className="mt-2 text-xs text-gray-500">* Mês em andamento: aparece no gráfico e na tabela, mas fica fora do acumulado quando o mês de referência é um mês fechado.</p>}
      </Cartao>
    </div>
  );
}
