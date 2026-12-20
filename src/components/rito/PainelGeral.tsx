"use client";

// Rito de Gestao, aba "Resultado geral": os quatro numeros da diretoria (faturamento, resultado operacional, custo ADM e lucro) contra a meta do mes e do ano,
// um grafico por numero e a tabela mes a mes. Por area (Engenharia ou Ambiental) ficam faturamento e resultado operacional (o custo ADM e o lucro sao da empresa).

import { Fragment } from "react";
import { Cartao } from "@/components/custos/ui";
import { moeda, moedaCompacta, percentual } from "@/lib/custos/formato";
import { margemDe } from "@/lib/resultado/calculo";
import { mesesDoAno, resumirMargem, resumirMeta, somar, type MetasDerivadas, type RealizadoDoAno } from "@/lib/rito/calculos";
import type { AreaDoRito } from "@/lib/rito/metas";
import CartaoMeta from "./CartaoMeta";
import GraficoMeta, { type PontoMeta } from "./GraficoMeta";
import { abrevDoMes } from "./ui";

export type FiltroArea = "todas" | AreaDoRito;

type Celula = { texto: string; titulo?: string };
type Tom = "mes" | "parcial" | "atual" | "acumulado" | "ano";
type Bloco = { nome: string; real: number[]; meta: number[] };

const dinheiro = (v: number | null): Celula => (v === null ? { texto: "–" } : { texto: moedaCompacta(v), titulo: moeda(v) });
const pct = (v: number | null, casas = 0): Celula => ({ texto: v === null ? "–" : percentual(v, casas) });
const razao = (real: number | null, meta: number): number | null => (real === null || meta <= 0 ? null : real / meta);
const CLASSE_LINHA: Record<Tom, string> = {
  mes: "text-gray-700",
  parcial: "italic text-gray-500",
  atual: "bg-sky-50/70 font-medium text-gray-900",
  acumulado: "border-t-2 border-gray-200 bg-gray-50 font-semibold text-gray-900",
  ano: "bg-gray-50 font-semibold text-gray-600",
};

export default function PainelGeral({ ano, mesRef, mesParcial, area, real, realAnt, metas }: {
  ano: number; mesRef: number; mesParcial: string; area: FiltroArea; real: RealizadoDoAno; realAnt: RealizadoDoAno; metas: MetasDerivadas;
}) {
  const meses = mesesDoAno(ano);
  const empresa = area === "todas";
  const sr = area === "todas" ? real.empresa : real.areas[area];
  const sa = area === "todas" ? realAnt.empresa : realAnt.areas[area];
  const sm = area === "todas" ? metas.empresa : metas.areas[area];
  const temAnt = !!realAnt.temDado[mesRef];
  const mesChave = meses[mesRef];

  const fat = resumirMeta(sr.faturamento, sm.faturamento, mesRef, "maior");
  const ro = resumirMeta(sr.resultado, sm.resultado, mesRef, "maior");
  const margem = resumirMargem(sr.resultado, sr.faturamento, sm.resultado, sm.faturamento, mesRef);
  const adm = empresa ? resumirMeta(real.empresa.custoAdm, metas.empresa.custoAdm, mesRef, "menor") : null;
  const lucro = empresa ? resumirMeta(real.empresa.lucro, metas.empresa.lucro, mesRef, "maior") : null;

  const pontos = (realizado: number[], meta: number[]): PontoMeta[] => meses.map((mes, i) => ({ mes, realizado: real.temDado[i] ? realizado[i] : null, meta: meta[i] }));

  // ---- tabela mes a mes
  const blocos: Bloco[] = [
    { nome: "Faturamento", real: sr.faturamento, meta: sm.faturamento },
    { nome: "Resultado operacional", real: sr.resultado, meta: sm.resultado },
  ];
  if (empresa) blocos.push({ nome: "Custo ADM", real: real.empresa.custoAdm, meta: metas.empresa.custoAdm }, { nome: "Lucro", real: real.empresa.lucro, meta: metas.empresa.lucro });
  const grupos: { nome: string; colunas: string[] }[] = blocos.map((b) => ({ nome: b.nome, colunas: ["Real", "Meta", "%"] }));
  if (!empresa) grupos.push({ nome: "Margem operacional", colunas: ["Real", "Meta"] });
  const inicios = new Set<number>();
  let coluna = 0;
  for (const g of grupos) {
    inicios.add(coluna);
    coluna += g.colunas.length;
  }
  const celulas = (re: (b: Bloco) => number | null, me: (b: Bloco) => number, mr: number | null, mm: number | null): Celula[] => {
    const c: Celula[] = [];
    for (const b of blocos) {
      const r = re(b), t = me(b);
      c.push(dinheiro(r), dinheiro(t === 0 ? null : t), pct(razao(r, t)));
    }
    if (!empresa) c.push(pct(mr, 1), pct(mm === 0 ? null : mm, 1));
    return c;
  };
  const ate = Math.min(Math.max(mesRef, 0), 11);
  const linhasTab: { chave: string; rotulo: string; tom: Tom; celulas: Celula[] }[] = [
    ...meses.map((m, i) => ({
      chave: m,
      rotulo: `${abrevDoMes(m)}${m === mesParcial ? "*" : ""}`,
      tom: (m === mesParcial ? "parcial" : i === mesRef ? "atual" : "mes") as Tom,
      celulas: celulas((b) => (real.temDado[i] ? b.real[i] : null), (b) => b.meta[i], real.temDado[i] ? margemDe(sr.resultado[i], sr.faturamento[i]) : null, margemDe(sm.resultado[i], sm.faturamento[i])),
    })),
    {
      chave: "acumulado", rotulo: `Acumulado até ${abrevDoMes(mesChave)}`, tom: "acumulado" as Tom,
      celulas: celulas((b) => somar(b.real.slice(0, ate + 1)), (b) => somar(b.meta.slice(0, ate + 1)), margemDe(somar(sr.resultado.slice(0, ate + 1)), somar(sr.faturamento.slice(0, ate + 1))), margemDe(somar(sm.resultado.slice(0, ate + 1)), somar(sm.faturamento.slice(0, ate + 1)))),
    },
    {
      chave: "ano", rotulo: "Meta do ano", tom: "ano" as Tom,
      celulas: celulas(() => null, (b) => somar(b.meta), null, margemDe(somar(sm.resultado), somar(sm.faturamento))),
    },
  ];

  return (
    <div className="space-y-5">
      <div className={`grid grid-cols-1 gap-4 min-[920px]:grid-cols-2 ${empresa ? "min-[1360px]:grid-cols-4" : ""}`}>
        <CartaoMeta titulo="Faturamento" resumo={fat} sentido="maior" mes={mesChave} anterior={temAnt ? sa.faturamento[mesRef] : null} />
        <CartaoMeta titulo="Resultado operacional" resumo={ro} sentido="maior" mes={mesChave} anterior={temAnt ? sa.resultado[mesRef] : null} margem={margem} />
        {adm && <CartaoMeta titulo="Custo ADM" resumo={adm} sentido="menor" mes={mesChave} anterior={temAnt ? realAnt.empresa.custoAdm[mesRef] : null} />}
        {lucro && <CartaoMeta titulo="Lucro" resumo={lucro} sentido="maior" mes={mesChave} anterior={temAnt ? realAnt.empresa.lucro[mesRef] : null} />}
      </div>

      <div className="grid grid-cols-1 gap-4 min-[1160px]:grid-cols-2">
        <Cartao titulo="Faturamento" subtitulo="Realizado de cada mês contra a meta">
          <GraficoMeta pontos={pontos(sr.faturamento, sm.faturamento)} sentido="maior" parcial={mesParcial} rotulo="Faturamento" />
        </Cartao>
        <Cartao titulo="Resultado operacional" subtitulo="Faturamento menos custos e pessoal dos contratos, antes do custo ADM">
          <GraficoMeta pontos={pontos(sr.resultado, sm.resultado)} sentido="maior" parcial={mesParcial} rotulo="Resultado operacional" />
        </Cartao>
        {empresa && (
          <>
            <Cartao titulo="Custo ADM" subtitulo="Custos e pessoal dos centros administrativos; a meta é um teto">
              <GraficoMeta pontos={pontos(real.empresa.custoAdm, metas.empresa.custoAdm)} sentido="menor" parcial={mesParcial} rotulo="Custo ADM" />
            </Cartao>
            <Cartao titulo="Lucro" subtitulo="Resultado operacional menos o custo ADM">
              <GraficoMeta pontos={pontos(real.empresa.lucro, metas.empresa.lucro)} sentido="maior" parcial={mesParcial} rotulo="Lucro" />
            </Cartao>
          </>
        )}
      </div>

      <Cartao titulo="Mês a mês" subtitulo={`Realizado e meta de ${ano}. As linhas de acumulado e de meta do ano ficam no fim da tabela`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-gray-200 text-[11.5px] uppercase tracking-wide text-gray-500">
                <th rowSpan={2} className="px-2.5 py-2 text-left font-semibold">Mês</th>
                {grupos.map((g) => <th key={g.nome} colSpan={g.colunas.length} className="border-l border-gray-100 px-2.5 py-2 text-center font-semibold">{g.nome}</th>)}
              </tr>
              <tr className="border-b border-gray-200 text-[11.5px] text-gray-400">
                {grupos.map((g) => (
                  <Fragment key={g.nome}>
                    {g.colunas.map((c, k) => <th key={`${g.nome}-${c}`} className={`px-2.5 py-1 text-right font-medium ${k === 0 ? "border-l border-gray-100" : ""}`}>{c}</th>)}
                  </Fragment>
                ))}
              </tr>
            </thead>
            <tbody>
              {linhasTab.map((l) => (
                <tr key={l.chave} className={`border-b border-gray-50 ${CLASSE_LINHA[l.tom]}`}>
                  <td className="whitespace-nowrap px-2.5 py-1.5 text-left">{l.rotulo}</td>
                  {l.celulas.map((c, k) => (
                    <td key={k} title={c.titulo} className={`whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums ${inicios.has(k) ? "border-l border-gray-100" : ""}`}>{c.texto}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {meses.includes(mesParcial) && <p className="mt-2 text-xs text-gray-500">* Mês em andamento: aparece no gráfico e na tabela, mas fica fora do acumulado e das comparações quando o mês de referência é um mês fechado.</p>}
      </Cartao>
    </div>
  );
}
