"use client";

// Pecas pequenas do Rito de Gestao: controle segmentado, selo e barra de meta, aviso e variacao sobre o ano anterior. Sem regra de negocio (ela fica em src/lib/rito).

import type { ReactNode } from "react";
import { variacaoTexto } from "@/lib/custos/formato";
import type { Sentido, Situacao } from "@/lib/rito/calculos";

const MESES_ABREV = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** "2026-04" -> "abr" (o ano ja esta no filtro). */
export const abrevDoMes = (chave: string): string => MESES_ABREV[Number(chave.slice(5, 7)) - 1] ?? chave;

/** Numero curto para celula de tabela, sem o simbolo de moeda: 1.234.567 = "1,2 mi"; 45.300 = "45 mil"; 980 = "980". */
export function compacto(v: number): string {
  const a = Math.abs(v), s = v < 0 ? "-" : "";
  if (a >= 1_000_000) return `${s}${(a / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  if (a >= 10_000) return `${s}${(a / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} mil`;
  if (a >= 1_000) return `${s}${(a / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return `${s}${a.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;
}

/** Botoes lado a lado, um por opcao (como o filtro de Rateio ADM): a escolha vale ate trocar. */
export function Segmentado<T extends string>({ rotulo, valor, opcoes, onMudar }: {
  rotulo?: string; valor: T; opcoes: ReadonlyArray<{ id: T; rotulo: string; ajuda?: string; desabilitado?: boolean }>; onMudar: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {rotulo && <span className="mr-1 text-[11.5px] font-semibold uppercase tracking-wide text-gray-500">{rotulo}</span>}
      <div className="inline-flex flex-wrap rounded-full border border-gray-200 bg-white p-0.5" role="group" aria-label={rotulo}>
        {opcoes.map((o) => (
          <button key={o.id} type="button" disabled={o.desabilitado} title={o.ajuda} aria-pressed={valor === o.id} onClick={() => onMudar(o.id)}
            className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium transition disabled:opacity-40 ${valor === o.id ? "bg-brand text-white shadow-sm" : "text-gray-600 hover:bg-gray-50"}`}>
            {o.rotulo}
          </button>
        ))}
      </div>
    </div>
  );
}

const TOM: Record<Situacao, { barra: string; selo: string; texto: string }> = {
  atingida: { barra: "bg-emerald-500", selo: "bg-emerald-100 text-emerald-800", texto: "text-emerald-700" },
  abaixo: { barra: "bg-amber-500", selo: "bg-amber-100 text-amber-800", texto: "text-amber-700" },
  "sem-meta": { barra: "bg-gray-300", selo: "bg-gray-100 text-gray-600", texto: "text-gray-500" },
};
export const tomDaSituacao = (s: Situacao): string => TOM[s].texto;

const ROTULO_SITUACAO: Record<Sentido, Record<Situacao, string>> = {
  maior: { atingida: "Meta batida", abaixo: "Abaixo da meta", "sem-meta": "Sem meta" },
  menor: { atingida: "Dentro da meta", abaixo: "Acima da meta", "sem-meta": "Sem meta" },
};

export function SeloDaMeta({ situacao, sentido }: { situacao: Situacao; sentido: Sentido }) {
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${TOM[situacao].selo}`}>{ROTULO_SITUACAO[sentido][situacao]}</span>;
}

/** Barra de atingimento: cheia em 100% (nao passa disso); sem meta fica vazia e cinza. */
export function BarraDeMeta({ pct, situacao }: { pct: number | null; situacao: Situacao }) {
  const largura = pct === null ? 0 : Math.min(100, Math.max(0, pct * 100));
  return (
    <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-gray-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(largura)} aria-label="Atingimento da meta">
      <div className={`h-full rounded-full ${TOM[situacao].barra}`} style={{ width: `${largura}%` }} />
    </div>
  );
}

const AVISO: Record<"info" | "atencao" | "erro", string> = {
  info: "border-sky-200 bg-sky-50 text-sky-900",
  atencao: "border-amber-200 bg-amber-50 text-amber-900",
  erro: "border-red-200 bg-red-50 text-red-800",
};
export function Aviso({ tom, children }: { tom: "info" | "atencao" | "erro"; children: ReactNode }) {
  return <div role={tom === "erro" ? "alert" : "note"} className={`rounded-xl border px-4 py-3 text-[13.5px] leading-relaxed ${AVISO[tom]}`}>{children}</div>;
}

/** Variacao sobre o ano anterior com a cor certa para cada tipo de numero: subir e' bom para faturamento, resultado e lucro; ruim para custo. */
export function VariacaoAno({ v, subirE }: { v: number | null; subirE: "bom" | "ruim" }) {
  const parado = v === null || Math.abs(v) < 0.005;
  const cor = parado ? "text-gray-500" : (v! > 0) === (subirE === "bom") ? "text-emerald-700" : "text-red-600";
  return <span className={`font-medium tabular-nums ${cor}`}>{variacaoTexto(v)}</span>;
}
