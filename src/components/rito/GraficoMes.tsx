"use client";

// Grafico do Rito de Gestao: barras = valor de cada mes; linha tracejada = media mensal do ano ate o mes de referencia; linha fina com pontos = o mesmo mes do ano anterior (so' quando ha dado).
// SVG proprio (sem biblioteca), no mesmo estilo dos graficos do Resultado Operacional. Mes em andamento hachurado; barra negativa em vermelho.

import { useId, useState } from "react";
import { escalaBonita } from "@/lib/custos/agregacao";
import { mesLongo, moeda, variacaoTexto } from "@/lib/custos/formato";
import { useLargura } from "@/components/custos/graficos";
import { COR } from "@/components/resultado/graficos";
import { variacaoPct } from "@/lib/rito/calculos";
import { abrevDoMes } from "./ui";

export type PontoMes = { mes: string; valor: number | null; anterior: number | null };

const abreviado = (v: number): string => {
  const a = Math.abs(v), s = v < 0 ? "-" : "";
  if (a >= 1_000_000) return `${s}${(a / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  if (a >= 1_000) return `${s}${(a / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} mil`;
  return `${s}${a.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;
};

export default function GraficoMes({ pontos, cor, media, parcial, altura = 250, rotulo }: { pontos: PontoMes[]; cor: string; media: number | null; parcial?: string; altura?: number; rotulo: string }) {
  const [ref, w] = useLargura<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const idH = useId().replace(/:/g, "");
  const m = { t: 14, r: 14, b: 26, l: 54 };
  const h = altura;
  const areaW = Math.max(40, w - m.l - m.r), areaH = h - m.t - m.b;
  const valores = pontos.flatMap((p) => [p.valor ?? 0, p.anterior ?? 0]);
  if (media !== null) valores.push(media);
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
  const cx = (i: number) => m.l + passoX * i + passoX / 2;
  const temAnterior = pontos.some((p) => p.anterior !== null);
  const linhaAnterior = pontos.map((p, i) => (p.anterior === null ? "" : `${i === 0 || pontos[i - 1].anterior === null ? "M" : "L"}${cx(i)},${y(p.anterior)}`)).filter(Boolean).join(" ");
  const y0 = y(0);
  const ph = hover === null ? null : pontos[hover];
  const anoAnterior = ph ? Number(ph.mes.slice(0, 4)) - 1 : 0;
  return (
    <div>
      <div ref={ref} className="relative w-full">
        <svg width={w} height={h} role="img" aria-label={`${rotulo}: valor de cada mês e média mensal do ano`}>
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
            const yv = y(p.valor ?? 0);
            return (
              <g key={p.mes} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} opacity={hover === null || hover === i ? 1 : 0.65}>
                {hover === i && <rect x={cx(i) - passoX / 2} y={m.t} width={passoX} height={areaH} fill="#f3f4f6" />}
                {p.valor !== null && (
                  <>
                    <rect x={cx(i) - larg / 2} y={Math.min(yv, y0)} width={larg} height={Math.max(1, Math.abs(y0 - yv))} rx={3} fill={p.valor < 0 ? COR.negativo : cor} />
                    {emAndamento && <rect x={cx(i) - larg / 2} y={Math.min(yv, y0)} width={larg} height={Math.max(1, Math.abs(y0 - yv))} rx={3} fill={`url(#${idH})`} />}
                  </>
                )}
                <text x={cx(i)} y={h - 8} textAnchor="middle" fontSize={11} fill={hover === i ? COR.tinta : "#6b7280"} fontWeight={hover === i ? 600 : 400}>{abrevDoMes(p.mes)}{emAndamento ? "*" : ""}</text>
                <rect x={cx(i) - passoX / 2} y={m.t} width={passoX} height={areaH} fill="transparent" />
              </g>
            );
          })}
          {temAnterior && linhaAnterior && <path d={linhaAnterior} fill="none" stroke={COR.pessoal} strokeWidth={1.4} strokeLinejoin="round" />}
          {temAnterior && pontos.map((p, i) => (p.anterior === null ? null : <circle key={p.mes} cx={cx(i)} cy={y(p.anterior)} r={hover === i ? 4 : 2.6} fill="#fff" stroke={COR.pessoal} strokeWidth={1.6} />))}
          {media !== null && <line x1={m.l} x2={w - m.r} y1={y(media)} y2={y(media)} stroke={COR.tinta} strokeWidth={1.6} strokeDasharray="5 4" />}
        </svg>
        {ph && (
          <div className="pointer-events-none absolute top-1 z-10 w-56 rounded-xl bg-gray-900/95 p-3 text-xs text-white shadow-xl" style={{ left: Math.min(Math.max(cx(hover ?? 0) - 90, 4), Math.max(4, w - 228)) }}>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-300">{mesLongo(ph.mes)}{ph.mes === parcial ? " (em andamento)" : ""}</p>
            <p className="flex justify-between gap-2"><span>Valor</span><span className="tabular-nums">{ph.valor === null ? "sem dado" : moeda(ph.valor)}</span></p>
            {media !== null && <p className="flex justify-between gap-2"><span>Média mensal do ano</span><span className="tabular-nums">{moeda(media)}</span></p>}
            {media !== null && ph.valor !== null && <p className="text-right text-gray-300">{`${variacaoTexto(variacaoPct(ph.valor, media))} sobre a média`}</p>}
            {ph.anterior !== null && <p className="mt-1 flex justify-between gap-2 border-t border-white/20 pt-1"><span>{`Mesmo mês de ${anoAnterior}`}</span><span className="tabular-nums">{moeda(ph.anterior)}</span></p>}
            {ph.anterior !== null && ph.valor !== null && <p className="text-right text-gray-300">{`${variacaoTexto(variacaoPct(ph.valor, ph.anterior))} sobre ${anoAnterior}`}</p>}
          </div>
        )}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
        <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: cor }} />Valor do mês</span>
        {media !== null && <span className="flex items-center gap-1.5"><i className="inline-block h-0 w-4 border-t-2 border-dashed" style={{ borderColor: COR.tinta }} />Média mensal do ano</span>}
        {temAnterior && <span className="flex items-center gap-1.5"><i className="inline-block h-0 w-4 border-t-2" style={{ borderColor: COR.pessoal }} />Mesmo mês do ano anterior</span>}
        {parcial && pontos.some((p) => p.mes === parcial) && <span className="text-gray-400">* mês em andamento</span>}
      </div>
    </div>
  );
}
