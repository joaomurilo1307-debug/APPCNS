"use client";

import { useEffect, type ReactNode } from "react";
import { ROTULO_STATUS } from "@/lib/comercial/regras";

// Pecas pequenas do modulo Comercial: etiqueta de status, campo de formulario e gaveta lateral de edicao.

export const entrada = "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-brand disabled:bg-gray-50 disabled:text-gray-500";

const COR_CHIP: Record<string, string> = {
  SIM: "bg-emerald-100 text-emerald-800",
  "NÃO": "bg-red-100 text-red-800",
  "EM ANDAMENTO": "bg-blue-100 text-blue-800",
  SUSPENSO: "bg-amber-100 text-amber-800",
  CANCELADO: "bg-gray-200 text-gray-700",
  "COTAÇÃO": "bg-violet-100 text-violet-800",
  "NÃO ENVIADA": "bg-slate-100 text-slate-600",
  ADITIVO: "bg-teal-100 text-teal-800",
  "SEM STATUS": "bg-gray-100 text-gray-500",
};

export function ChipStatus({ status }: { status: string }) {
  return <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${COR_CHIP[status] ?? "bg-gray-100 text-gray-600"}`}>{ROTULO_STATUS[status] ?? status}</span>;
}

export function Chip({ children, tom }: { children: ReactNode; tom: "verde" | "ambar" | "cinza" | "vermelho" | "azul" }) {
  const cor = { verde: "bg-emerald-100 text-emerald-800", ambar: "bg-amber-100 text-amber-800", cinza: "bg-gray-100 text-gray-600", vermelho: "bg-red-100 text-red-800", azul: "bg-blue-100 text-blue-800" }[tom];
  return <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${cor}`}>{children}</span>;
}

export function Campo({ rotulo, children, className = "" }: { rotulo: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-gray-500">{rotulo}</span>
      {children}
    </label>
  );
}

export function Gaveta({ titulo, subtitulo, onFechar, children, rodape }: { titulo: string; subtitulo?: ReactNode; onFechar: () => void; children: ReactNode; rodape?: ReactNode }) {
  useEffect(() => {
    const fechar = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFechar();
    };
    window.addEventListener("keydown", fechar);
    return () => window.removeEventListener("keydown", fechar);
  }, [onFechar]);
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30" onClick={onFechar} />
      <aside className="relative flex h-full w-full max-w-xl flex-col bg-white shadow-elevated" role="dialog" aria-label={titulo}>
        <header className="flex items-start justify-between gap-3 border-b border-gray-100 p-5">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold text-gray-900">{titulo}</h2>
            {subtitulo && <div className="mt-0.5 text-[13px] text-gray-500">{subtitulo}</div>}
          </div>
          <button onClick={onFechar} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700" aria-label="Fechar">
            ✕
          </button>
        </header>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
        {rodape && <footer className="border-t border-gray-100 bg-gray-50/60 p-4">{rodape}</footer>}
      </aside>
    </div>
  );
}

/** "2026-12-17" -> dias entre a data e hoje (positivo = passou). */
export function diasDesde(iso: string | null, hojeIso: string): number | null {
  if (!iso) return null;
  const a = Date.parse(`${iso}T12:00:00Z`);
  const b = Date.parse(`${hojeIso}T12:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / 86_400_000);
}
