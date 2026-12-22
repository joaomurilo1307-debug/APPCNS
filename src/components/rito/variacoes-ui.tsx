"use client";

// Rito de Gestao: pecas compartilhadas das telas de variacao (a gaveta "de onde vem este numero" e o cartao "O que mais mudou"): a linha de um item com a variacao em reais e em
// percentual, a barra e o texto de "de X para Y". Sem regra de negocio: tudo vem de src/lib/rito/variacao.ts.

import type { ReactNode } from "react";
import { mesCurto, mesLongo, moeda, moedaCompacta, percentual, variacaoTexto } from "@/lib/custos/formato";
import type { ItemDeVariacao, MetricaId, PeriodoDaVariacao } from "@/lib/rito/variacao";

export type Sentido = "maior" | "menor";

/** Abre "de onde vem este numero": a metrica, o mes (0 a 11; null = o mes de referencia da tela), se e' o acumulado de janeiro ate ele e, quando vem de uma parte do cartao, qual linha a gaveta ja abre aberta. */
export type AbrirDetalhe = (metrica: MetricaId, mes: number | null, acumulado?: boolean, parte?: string | null) => void;

/** "outubro de 2026" (o mes anterior) ou "média de jan/26 a out/26" (os meses fechados do ano antes dele); null sem base de comparacao. */
export function rotuloDaBase(per: PeriodoDaVariacao, meses: ReadonlyArray<string>): string | null {
  if (!per.base || per.base.length === 0) return null;
  const a = meses[per.base[0]];
  const b = meses[per.base[per.base.length - 1]];
  if (per.comparador === "anterior") return mesLongo(a);
  return per.base.length === 1 ? `média de ${mesCurto(a)}` : `média de ${mesCurto(a)} a ${mesCurto(b)}`;
}

/** "+R$ 45 mil" / "-R$ 1,2 mi": a variacao em reais, sempre com o sinal. */
export const deltaTexto = (v: number): string => `${v > 0 ? "+" : ""}${moedaCompacta(v)}`;
export const setaDoDelta = (v: number): string => (Math.abs(v) < 0.005 ? "=" : v > 0 ? "▲" : "▼");
/** Verde quando a mudanca e' boa para aquele numero (faturamento subir, custo cair), vermelho quando e' ruim; a seta e o sinal dizem a direcao, a cor so' reforca. */
export const corDoDelta = (v: number, sentido: Sentido): string => (Math.abs(v) < 0.005 ? "text-gray-500" : (v > 0) === (sentido === "maior") ? "text-emerald-700" : "text-red-600");
const corDaBarra = (v: number, sentido: Sentido): string => ((v > 0) === (sentido === "maior") ? "bg-emerald-500" : "bg-red-500");

/** A pilula da variacao de um numero (em reais e em percentual), com a seta e a cor certa. */
export function PilulaDeVariacao({ delta, pct, sentido, rotulo }: { delta: number | null; pct: number | null; sentido: Sentido; rotulo: string }) {
  if (delta === null) return <span className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-1 text-[12.5px] font-medium text-gray-500">{rotulo}: sem base</span>;
  const parado = Math.abs(delta) < 0.005;
  const cor = parado ? "bg-gray-100 text-gray-600" : (delta > 0) === (sentido === "maior") ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700";
  return (
    <span className={`inline-flex flex-wrap items-center gap-x-1.5 rounded-full px-2.5 py-1 text-[12.5px] font-medium ${cor}`} title={moeda(delta)} data-delta={delta}>
      <span className="tabular-nums">{setaDoDelta(delta)} {deltaTexto(delta)}{pct !== null && !parado ? ` (${variacaoTexto(pct).replace(/^[▲▼] /, "")})` : ""}</span>
      <span className="font-normal opacity-80">{rotulo}</span>
    </span>
  );
}

/** A barra de uma linha: na variacao ela sai do meio (para a esquerda quando o valor caiu e para a direita quando subiu); na composicao ela cresce da esquerda. */
function Barra({ modo, item, escala, sentido }: { modo: "mudou" | "feito"; item: ItemDeVariacao; escala: number; sentido: Sentido }) {
  const t = escala > 0 ? Math.min(1, Math.abs(modo === "mudou" ? item.delta ?? 0 : item.atual) / escala) : 0;
  if (modo === "feito") {
    return (
      <span className="relative block h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-gray-100" aria-hidden>
        <span className={`absolute inset-y-0 left-0 rounded-full ${item.atual < 0 ? "bg-gray-400" : "bg-sky-500/80"}`} style={{ width: `${Math.max(t * 100, t > 0 ? 1.5 : 0)}%` }} />
      </span>
    );
  }
  const delta = item.delta ?? 0;
  return (
    <span className="relative block h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-gray-100" aria-hidden>
      <span className="absolute inset-y-0 left-1/2 w-px bg-gray-300" />
      {Math.abs(delta) >= 0.005 && <span className={`absolute inset-y-0 rounded-full ${corDaBarra(delta, sentido)}`} style={delta > 0 ? { left: "50%", width: `${Math.max(t * 50, 1)}%` } : { right: "50%", width: `${Math.max(t * 50, 1)}%` }} />}
    </span>
  );
}

/**
 * Uma linha de lista: o nome (botao quando `aoAbrir` existe), a variacao ou o valor, a barra e o "de X para Y". `escala` = o maior valor (em modulo) da lista, para as barras terem a mesma medida;
 * `total` = o numero que a lista explica, para mostrar a parte de cada item na composicao.
 */
export function LinhaDeVariacao({ item, modo, sentido, escala, total, aoAbrir, tituloAbrir, filhos, expandido, aoAlternar, rotuloAlternar }: {
  item: ItemDeVariacao;
  modo: "mudou" | "feito";
  sentido: Sentido;
  escala: number;
  total?: number | null;
  aoAbrir?: () => void;
  tituloAbrir?: string;
  filhos?: ReactNode;
  expandido?: boolean;
  aoAlternar?: () => void;
  rotuloAlternar?: string;
}) {
  const mudou = modo === "mudou" && item.delta !== null;
  const parte = modo === "feito" && total && Math.abs(total) >= 0.005 && Math.sign(item.atual) === Math.sign(total) ? item.atual / total : null;
  const nome = aoAbrir
    ? <button type="button" onClick={aoAbrir} title={tituloAbrir} className="block max-w-full truncate text-left text-[13.5px] font-medium text-gray-900 hover:text-brand">{item.rotulo}</button>
    : <span className="block truncate text-[13.5px] font-medium text-gray-900" title={item.rotulo}>{item.rotulo}</span>;
  return (
    <li data-item={item.id} className="border-b border-gray-100 py-2.5 last:border-b-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {nome}
          {item.sub && <p className="truncate text-[12px] text-gray-500">{item.sub}</p>}
        </div>
        <div className="shrink-0 text-right">
          {mudou ? (
            <>
              <p className={`whitespace-nowrap text-[13.5px] font-semibold tabular-nums ${corDoDelta(item.delta as number, sentido)}`} title={moeda(item.delta as number)} data-delta={item.delta as number}>{setaDoDelta(item.delta as number)} {deltaTexto(item.delta as number)}</p>
              <p className="whitespace-nowrap text-[12px] tabular-nums text-gray-500">{item.pct === null ? "sem base" : variacaoTexto(item.pct)}</p>
            </>
          ) : (
            <>
              <p className="whitespace-nowrap text-[13.5px] font-semibold tabular-nums text-gray-900" title={moeda(item.atual)} data-atual={item.atual}>{moedaCompacta(item.atual)}</p>
              {parte !== null && <p className="whitespace-nowrap text-[12px] tabular-nums text-gray-500">{percentual(parte, 1)}</p>}
            </>
          )}
        </div>
      </div>
      <div className="mt-1.5 flex items-center gap-3">
        <Barra modo={mudou ? "mudou" : "feito"} item={item} escala={escala} sentido={sentido} />
        {mudou && item.base !== null && <span className="shrink-0 whitespace-nowrap text-[11.5px] tabular-nums text-gray-500" title={`${moeda(item.base)} → ${moeda(item.atual)}`}>{moedaCompacta(item.base)} → {moedaCompacta(item.atual)}</span>}
        {aoAlternar && (
          <button type="button" onClick={aoAlternar} aria-expanded={!!expandido} className="shrink-0 rounded-md px-1.5 py-0.5 text-[11.5px] font-medium text-brand-dark hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
            {expandido ? "Fechar" : rotuloAlternar ?? "Detalhar"}
          </button>
        )}
      </div>
      {expandido && filhos && <div className="mt-2 rounded-lg bg-gray-50 px-3 py-1">{filhos}</div>}
    </li>
  );
}
