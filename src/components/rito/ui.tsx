"use client";

// Pecas pequenas do Rito de Gestao: controle segmentado, aviso e variacao sobre um valor de comparacao. Sem regra de negocio (ela fica em src/lib/rito).

import type { ReactNode } from "react";
import { variacaoTexto } from "@/lib/custos/formato";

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
export function Segmentado<T extends string>({ rotulo, valor, opcoes, onMudar, umaLinha = false }: {
  rotulo?: string; valor: T; opcoes: ReadonlyArray<{ id: T; rotulo: string; ajuda?: string; desabilitado?: boolean }>; onMudar: (v: T) => void;
  /** Tudo numa linha so', com rolagem para o lado quando nao couber (a barra de abas no celular), em vez de quebrar em duas linhas. */
  umaLinha?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {rotulo && <span className="mr-1 text-[11.5px] font-semibold uppercase tracking-wide text-gray-500">{rotulo}</span>}
      <div className={`inline-flex rounded-full border border-gray-200 bg-white p-0.5 ${umaLinha ? "max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : "flex-wrap"}`} role="group" aria-label={rotulo}>
        {opcoes.map((o) => (
          <button key={o.id} type="button" disabled={o.desabilitado} title={o.ajuda} aria-pressed={valor === o.id} onClick={() => onMudar(o.id)}
            className={`rounded-full py-1.5 text-[13px] font-medium transition disabled:opacity-40 ${umaLinha ? "shrink-0 whitespace-nowrap px-2.5 sm:px-3.5" : "px-3.5"} ${valor === o.id ? "bg-brand text-white shadow-sm" : "text-gray-600 hover:bg-gray-50"}`}>
            {o.rotulo}
          </button>
        ))}
      </div>
    </div>
  );
}

/** O nome de um contrato: botao que abre a gaveta dele quando a tela recebe `onAbrir`; sem ela e' so' texto. */
export function NomeAbre({ nome, codccu, onAbrir, className }: { nome: string; codccu: string; onAbrir?: (codccu: string) => void; className: string }) {
  if (!onAbrir) return <span className={className} title={nome}>{nome}</span>;
  return <button type="button" onClick={() => onAbrir(codccu)} title={`${nome} · abrir o contrato`} className={`${className} text-left hover:text-brand`}>{nome}</button>;
}

const AVISO: Record<"info" | "atencao" | "erro", string> = {
  info: "border-sky-200 bg-sky-50 text-sky-900",
  atencao: "border-amber-200 bg-amber-50 text-amber-900",
  erro: "border-red-200 bg-red-50 text-red-800",
};
export function Aviso({ tom, children }: { tom: "info" | "atencao" | "erro"; children: ReactNode }) {
  return <div role={tom === "erro" ? "alert" : "note"} className={`rounded-xl border px-4 py-3 text-[13.5px] leading-relaxed ${AVISO[tom]}`}>{children}</div>;
}

/** Variacao sobre um valor de comparacao (mes anterior ou ano anterior) com a cor certa para cada tipo de numero: subir e' bom para faturamento, resultado e lucro; ruim para custo. */
export function VariacaoAno({ v, subirE }: { v: number | null; subirE: "bom" | "ruim" }) {
  const parado = v === null || Math.abs(v) < 0.005;
  const cor = parado ? "text-gray-500" : (v! > 0) === (subirE === "bom") ? "text-emerald-700" : "text-red-600";
  return <span className={`font-medium tabular-nums ${cor}`}>{variacaoTexto(v)}</span>;
}
