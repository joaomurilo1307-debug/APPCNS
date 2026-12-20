"use client";

// Grafico do Rito de Gestao: barras = realizado de cada mes; linha tracejada com pontos = meta do mes. SVG proprio (sem biblioteca), no mesmo estilo dos graficos do Resultado Operacional.
// Cor da barra: teal quando o mes cumpre a meta (para o custo ADM, "cumprir" = ficar abaixo), ambar quando nao cumpre, cinza claro sem meta. Mes em andamento hachurado.

import { useId, useState } from "react";
import { escalaBonita } from "@/lib/custos/agregacao";
import { mesLongo, moeda, percentual } from "@/lib/custos/formato";
import { useLargura } from "@/components/custos/graficos";
import { COR } from "@/components/resultado/graficos";
import type { Sentido } from "@/lib/rito/calculos";
import { abrevDoMes } from "./ui";

export type PontoMeta = { mes: string; realizado: number | null; meta: number };

const abreviado = (v: number): string => {
  const a = Math.abs(v), s = v < 0 ? "-" : "";
  if (a >= 1_000_000) return `${s}${(a / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  if (a >= 1_000) return `${s}${(a / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} mil`;
  return `${s}${a.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;
};

export default function GraficoMeta({ pontos, sentido, parcial, altura = 250, rotulo }: { pontos: PontoMeta[]; sentido: Sentido; parcial?: string; altura?: number; rotulo: string }) {
  const [ref, w] = useLargura<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const idH = useId().replace(/:/g, "");
  const m = { t: 14, r: 14, b: 26, l: 54 };
  const h = altura;
  const areaW = Math.max(40, w - m.l - m.r), areaH = h - m.t - m.b;
  const valores = pontos.flatMap((p) => [p.realizado ?? 0, p.meta]);
  const topo = Math.max(0, ...valores), fundo = Math.min(0, ...valores);
  const base = escalaBonita(Math.max(topo, -fundo, 1), 4);
  const passo = base.marcas.length > 1 ? base.marcas[1] - base.marcas[0] : 1;
  const nPos = topo > 0 ? Math.ceil(topo / passo - 1e-9) : 0;
  const nNeg = fundo < 0 ? Math.ceil(-fundo / passo - 1e-9) : 0;
  const marcas: number[] = [];
  for (let i = -nNeg; i <= Math.max(nPos, 1); i++) marcas.push(Math.round(i * passo * 1e6) / 1e6);
  const dMin = -nNeg * passo, dMax = Math.max(nPos, 1) * passo;
  const y = (v: number) => m.t + areaH - ((v - dMin) / (dMax - dMin || 1)) * areaH;
  const passoX = areaW / Math.max(1, pontos.length);
  const larg = Math.max(8, Math.min(30, passoX * 0.46));
  const temMeta = pontos.some((p) => p.meta !== 0);
  const cx = (i: number) => m.l + passoX * i + passoX / 2;
  const linhaMeta = pontos.map((p, i) => `${i ? "L" : "M"}${cx(i)},${y(p.meta)}`).join(" ");
  const corDa = (p: PontoMeta): string => {
    if (p.realizado === null || !temMeta || p.meta === 0) return COR.suave;
    const cumpre = sentido === "maior" ? p.realizado >= p.meta - 0.005 : p.realizado <= p.meta + 0.005;
    return cumpre ? COR.receita : COR.retencao;
  };
  const y0 = y(0);
  return (
    <div>
      <div ref={ref} className="relative w-full">
        <svg width={w} height={h} role="img" aria-label={`${rotulo}: realizado e meta, mês a mês`}>
          <defs>
            <pattern id={idH} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="6" fill="rgba(255,255,255,.55)" /></pattern>
          </defs>
          {marcas.map((v) => (
            <g key={v}>
              <line x1={m.l} x2={w - m.r} y1={y(v)} y2={y(v)} stroke={v === 0 ? "#6b7280" : "#eceff3"} strokeWidth={v === 0 ? 1.2 : 1} />
              <text x={m.l - 8} y={y(v) + 4} textAnchor="end" fontSize={11} fill="#6b7280">{abreviado(v)}</text>
            </g>
          ))}
          {pontos.map((p, i) => {
            const emAndamento = p.mes === parcial;
            const yv = y(p.realizado ?? 0);
            return (
              <g key={p.mes} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} opacity={hover === null || hover === i ? 1 : 0.65}>
                {hover === i && <rect x={cx(i) - passoX / 2} y={m.t} width={passoX} height={areaH} fill="#f3f4f6" />}
                {p.realizado !== null && (
                  <>
                    <rect x={cx(i) - larg / 2} y={Math.min(yv, y0)} width={larg} height={Math.max(1, Math.abs(y0 - yv))} rx={3} fill={corDa(p)} />
                    {emAndamento && <rect x={cx(i) - larg / 2} y={Math.min(yv, y0)} width={larg} height={Math.max(1, Math.abs(y0 - yv))} rx={3} fill={`url(#${idH})`} />}
                  </>
                )}
                <text x={cx(i)} y={h - 8} textAnchor="middle" fontSize={11} fill={hover === i ? COR.tinta : "#6b7280"} fontWeight={hover === i ? 600 : 400}>{abrevDoMes(p.mes)}{emAndamento ? "*" : ""}</text>
                <rect x={cx(i) - passoX / 2} y={m.t} width={passoX} height={areaH} fill="transparent" />
              </g>
            );
          })}
          {temMeta && <path d={linhaMeta} fill="none" stroke={COR.tinta} strokeWidth={1.8} strokeDasharray="5 4" strokeLinejoin="round" />}
          {temMeta && pontos.map((p, i) => <circle key={p.mes} cx={cx(i)} cy={y(p.meta)} r={hover === i ? 4.6 : 3} fill="#fff" stroke={COR.tinta} strokeWidth={1.8} />)}
        </svg>
        {hover !== null && (
          <div className="pointer-events-none absolute top-1 z-10 w-52 rounded-xl bg-gray-900/95 p-3 text-xs text-white shadow-xl" style={{ left: Math.min(Math.max(cx(hover) - 90, 4), Math.max(4, w - 212)) }}>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-300">{mesLongo(pontos[hover].mes)}{pontos[hover].mes === parcial ? " (em andamento)" : ""}</p>
            <p className="flex justify-between gap-2"><span>Realizado</span><span className="tabular-nums">{pontos[hover].realizado === null ? "sem dado" : moeda(pontos[hover].realizado!)}</span></p>
            <p className="flex justify-between gap-2"><span>Meta</span><span className="tabular-nums">{pontos[hover].meta === 0 ? "não cadastrada" : moeda(pontos[hover].meta)}</span></p>
            {pontos[hover].realizado !== null && pontos[hover].meta > 0 && <p className="mt-1 border-t border-white/20 pt-1 text-right font-semibold">{percentual(pontos[hover].realizado! / pontos[hover].meta, 0)} da meta</p>}
          </div>
        )}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
        <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: COR.receita }} />{sentido === "maior" ? "Meta batida" : "Dentro da meta"}</span>
        <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: COR.retencao }} />{sentido === "maior" ? "Abaixo da meta" : "Acima da meta"}</span>
        <span className="flex items-center gap-1.5"><i className="inline-block h-0 w-4 border-t-2 border-dashed" style={{ borderColor: COR.tinta }} />Meta do mês</span>
        {parcial && pontos.some((p) => p.mes === parcial) && <span className="text-gray-400">* mês em andamento</span>}
      </div>
    </div>
  );
}
