"use client";

// Rito de Gestao, aba "Por contrato": o resultado de cada contrato mes a mes (mapa de calor), o acumulado ate o mes de referencia, a margem de cada contrato contra a do conjunto
// e a curva ABC (Pareto): quais contratos concentram o resultado e quais o consomem. Tudo vem dos dados dos modulos; nao ha meta digitada.

import { useMemo, useState } from "react";
import { Cartao, Kpi } from "@/components/custos/ui";
import { corDoResultado, COR } from "@/components/resultado/graficos";
import { moeda, moedaCompacta, percentual } from "@/lib/custos/formato";
import { margemDe } from "@/lib/resultado/calculo";
import { mesesDoAno, pareto, somar, ROTULO_AREA_RITO, type AreaDoRito, type ContratoDoRito, type ItemPareto } from "@/lib/rito/calculos";
import { CurvaABC, type PontoDaCurva } from "./graficos";
import { Segmentado, abrevDoMes, compacto } from "./ui";

type Modo = "valor" | "margem";
const FAIXA: Record<ItemPareto["faixa"], string> = { A: "bg-emerald-100 text-emerald-800", B: "bg-amber-100 text-amber-800", C: "bg-gray-100 text-gray-600" };
const ROTULO_FAIXA: Record<ItemPareto["faixa"], string> = { A: "Faixa A: concentra o resultado (até 80% do total)", B: "Faixa B: entre 80% e 95% do total", C: "Faixa C: o restante, inclusive quem está sem resultado ou em prejuízo" };

function areaDe(c: ContratoDoRito): AreaDoRito | null {
  return c.area === "ENGENHARIA" || c.area === "AMBIENTAL" ? c.area : null;
}

/** O nome do contrato abre a gaveta dele (ficha e resultado mes a mes) quando a tela recebe `onAbrir`; sem ela e' so' texto. */
function NomeDoContrato({ c, onAbrir, className }: { c: ContratoDoRito; onAbrir?: (codccu: string) => void; className: string }) {
  if (!onAbrir) return <span className={className} title={c.nome}>{c.nome}</span>;
  return <button type="button" onClick={() => onAbrir(c.codccu)} title={`${c.nome} · abrir o contrato`} className={`${className} text-left hover:text-brand`}>{c.nome}</button>;
}

export default function PorContrato({ ano, mesRef, mesParcial, area, contratos, temDado, onAbrir }: {
  ano: number; mesRef: number; mesParcial: string; area: "todas" | AreaDoRito; contratos: ContratoDoRito[]; temDado: boolean[]; onAbrir?: (codccu: string) => void;
}) {
  const [modo, setModo] = useState<Modo>("valor");
  const [busca, setBusca] = useState("");
  const [verTodos, setVerTodos] = useState(false);
  const meses = mesesDoAno(ano);
  const ate = Math.min(Math.max(mesRef, 0), 11);

  const ordenados = useMemo(() => [...contratos].sort((a, b) => b.acumulado - a.acumulado), [contratos]);
  const abc = useMemo(() => new Map<string, ItemPareto>(pareto(ordenados.map((c) => ({ chave: c.codccu, valor: c.acumulado }))).map((p): [string, ItemPareto] => [p.chave, p])), [ordenados]);

  const curva = useMemo<PontoDaCurva[]>(() => ordenados.map((c) => {
    const p = abc.get(c.codccu);
    return { chave: c.codccu, rotulo: c.nome, valor: c.acumulado, participacao: p?.participacao ?? 0, acumulada: p?.acumulada ?? 1, faixa: p?.faixa ?? "C" };
  }), [ordenados, abc]);

  const total = somar(ordenados.map((c) => c.acumulado));
  const baseTotal = somar(ordenados.map((c) => c.baseAcumulada));
  const margemTotal = margemDe(total, baseTotal);
  const faixaA = ordenados.filter((c) => abc.get(c.codccu)?.faixa === "A");
  const parteDaFaixaA = faixaA.length ? abc.get(faixaA[faixaA.length - 1].codccu)?.acumulada ?? 0 : 0;
  const negativos = ordenados.filter((c) => c.acumulado < 0);
  const somaNegativos = somar(negativos.map((c) => c.acumulado));

  const maxAbs = Math.max(1, ...ordenados.flatMap((c) => c.resultado.map((v) => Math.abs(v))));
  const maxBarra = Math.max(1, ...ordenados.map((c) => Math.abs(c.acumulado)));
  const filtro = busca.trim().toLowerCase();
  const visiveis = ordenados.filter((c) => !filtro || c.nome.toLowerCase().includes(filtro) || c.codccu.includes(filtro) || (c.cliente ?? "").toLowerCase().includes(filtro));
  const topo = verTodos ? ordenados : ordenados.slice(0, 10);

  if (!ordenados.length) {
    return <Cartao titulo="Por contrato"><p className="rounded-xl border border-dashed border-gray-200 px-5 py-10 text-center text-sm text-gray-500">Nenhum contrato com receita, custo ou pessoal em {ano}{area === "todas" ? "" : ` na área ${ROTULO_AREA_RITO[area]}`}.</p></Cartao>;
  }

  return (
    <div className="space-y-5">
      <section aria-label="Resumo dos contratos" className="grid grid-cols-1 gap-3 min-[700px]:grid-cols-2 min-[1200px]:grid-cols-4">
        <Kpi rotulo={`Resultado até ${abrevDoMes(meses[ate])}`} valor={moedaCompacta(total)} detalhe={`${ordenados.length} ${ordenados.length === 1 ? "contrato com movimento" : "contratos com movimento"}`} destaque />
        <Kpi rotulo="Margem acumulada" valor={margemTotal === null ? "–" : percentual(margemTotal, 1)} detalhe={baseTotal > 0 ? `${moedaCompacta(total)} de resultado sobre ${moedaCompacta(baseTotal)} de receita` : "sem receita no período"} />
        <Kpi rotulo="Faixa A" valor={`${faixaA.length} ${faixaA.length === 1 ? "contrato" : "contratos"}`} detalhe={faixaA.length ? `geram ${percentual(parteDaFaixaA, 0)} do resultado positivo` : "nenhum contrato com resultado positivo"} />
        <Kpi rotulo="Em prejuízo" valor={`${negativos.length} ${negativos.length === 1 ? "contrato" : "contratos"}`} detalhe={negativos.length ? `somam ${moedaCompacta(somaNegativos)} no acumulado` : "nenhum contrato abaixo de zero"} />
      </section>

      <div className="grid grid-cols-1 gap-5 min-[1160px]:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <Cartao titulo="Curva ABC dos contratos" subtitulo="Quanto do resultado positivo os contratos somam, do maior para o menor. A faixa A concentra até 80%. Passe o mouse para ver cada contrato">
        <CurvaABC itens={curva} />
      </Cartao>
      <Cartao titulo="Maiores resultados" subtitulo={`Resultado acumulado de janeiro até ${abrevDoMes(meses[ate])}, do maior para o menor`}>
        <ul className="space-y-1.5" aria-label="Contratos por resultado acumulado">
          {topo.map((c, i) => {
            const p = abc.get(c.codccu);
            return (
              <li key={c.codccu} className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,2fr)_auto] items-center gap-3 text-[13px] max-[640px]:grid-cols-[minmax(0,1fr)_auto]">
                <span className="flex min-w-0 items-baseline gap-1.5 text-gray-800" title={`${c.nome} · CCU ${c.codccu}`}>
                  <span className="shrink-0 tabular-nums text-gray-400">{i + 1}.</span>
                  {onAbrir ? <button type="button" onClick={() => onAbrir(c.codccu)} className="min-w-0 truncate text-left hover:text-brand hover:underline">{c.nome}</button> : <span className="min-w-0 truncate">{c.nome}</span>}
                </span>
                <span className="h-3 rounded-full bg-gray-100 max-[640px]:hidden" aria-hidden>
                  <span className="block h-full rounded-full" style={{ width: `${Math.max(1.5, (Math.abs(c.acumulado) / maxBarra) * 100)}%`, background: c.acumulado < 0 ? COR.negativo : COR.receita }} />
                </span>
                <span className="flex items-center justify-end gap-2 whitespace-nowrap tabular-nums">
                  <span className={c.acumulado < 0 ? "font-medium text-red-600" : "text-gray-800"} title={moeda(c.acumulado)}>{moedaCompacta(c.acumulado)}</span>
                  <span className="w-12 text-right text-gray-400" title="Soma acumulada, do maior para o menor">{p ? percentual(p.acumulada, 0) : ""}</span>
                  {p && <span title={ROTULO_FAIXA[p.faixa]} className={`inline-flex w-6 justify-center rounded-full py-0.5 text-[11px] font-semibold ${FAIXA[p.faixa]}`}>{p.faixa}</span>}
                </span>
              </li>
            );
          })}
        </ul>
        {ordenados.length > 10 && <button type="button" className="mt-3 text-[13px] font-semibold text-brand underline" onClick={() => setVerTodos((v) => !v)}>{verTodos ? "Mostrar só os 10 maiores" : `Ver os ${ordenados.length} contratos`}</button>}
      </Cartao>
      </div>

      <Cartao
        titulo="Mês a mês por contrato"
        subtitulo="Cada célula é o resultado do contrato no mês (ou a margem, no outro modo). Verde = positivo, vermelho = negativo; quanto mais forte a cor, maior o valor"
        acao={
          <div className="flex flex-wrap items-center gap-3">
            <Segmentado<Modo> valor={modo} onMudar={setModo} opcoes={[{ id: "valor", rotulo: "Resultado (R$)" }, { id: "margem", rotulo: "Margem (%)" }]} />
            <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar contrato, cliente ou CCU" aria-label="Buscar contrato" className="w-56 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[13px] focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand" />
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1060px] border-separate border-spacing-0 text-[12.5px]">
            <thead>
              <tr className="text-[11.5px] uppercase tracking-wide text-gray-500">
                <th className="sticky left-0 z-[1] min-w-[200px] border-b border-gray-200 bg-white px-2.5 py-2 text-left font-semibold">Contrato</th>
                {meses.map((m, i) => <th key={m} className={`border-b border-gray-200 px-1 py-2 text-right font-semibold ${i === ate ? "bg-sky-50 text-sky-800" : ""}`}>{abrevDoMes(m)}{m === mesParcial ? "*" : ""}</th>)}
                <th className="border-b border-l border-gray-200 px-2.5 py-2 text-right font-semibold">Acumulado</th>
                <th className="border-b border-gray-200 px-2.5 py-2 text-right font-semibold">Margem</th>
                <th className="border-b border-gray-200 px-2.5 py-2 text-center font-semibold" title="Curva ABC">ABC</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((c) => {
                const p = abc.get(c.codccu);
                const a = areaDe(c);
                return (
                  <tr key={c.codccu} className="hover:bg-gray-50/70">
                    <td className="sticky left-0 z-[1] border-b border-gray-50 bg-white px-2.5 py-1.5 text-left">
                      <NomeDoContrato c={c} onAbrir={onAbrir} className="block max-w-[200px] truncate font-medium text-gray-800" />
                      <span className="block text-[11.5px] text-gray-400">{`CCU ${c.codccu}`}{c.cliente ? ` · ${c.cliente}` : ""}{" · "}<span className={a ? "" : "font-medium text-amber-700"}>{a ? ROTULO_AREA_RITO[a] : "sem área"}</span></span>
                    </td>
                    {meses.map((m, i) => {
                      const v = c.resultado[i];
                      const mg = margemDe(v, c.base[i]);
                      const sem = !temDado[i] || (modo === "margem" ? mg === null : v === 0 && c.base[i] === 0);
                      const estilo = sem ? {} : modo === "margem" ? corDoResultado(mg ?? 0, 0.4) : corDoResultado(v, maxAbs);
                      return (
                        <td key={m} style={estilo} title={temDado[i] ? `${moeda(v)}${mg === null ? "" : ` · margem ${percentual(mg, 1)}`}` : undefined} className={`border-b border-white px-1 py-1.5 text-right tabular-nums ${i > ate ? "opacity-60" : ""} ${m === mesParcial ? "italic" : ""}`}>
                          {sem ? <span className="text-gray-300">–</span> : modo === "margem" ? percentual(mg ?? 0, 0) : compacto(v)}
                        </td>
                      );
                    })}
                    <td className={`border-b border-l border-gray-100 px-2.5 py-1.5 text-right font-semibold tabular-nums ${c.acumulado < 0 ? "text-red-600" : "text-gray-900"}`} title={moeda(c.acumulado)}>{compacto(c.acumulado)}</td>
                    <td className="border-b border-gray-50 px-2.5 py-1.5 text-right tabular-nums">
                      {c.margem === null ? <span className="text-gray-300">–</span> : <span className={margemTotal === null ? "text-gray-700" : c.margem >= margemTotal ? "font-medium text-emerald-700" : "font-medium text-amber-700"} title={margemTotal === null ? undefined : `Margem de todos os contratos listados: ${percentual(margemTotal, 1)}`}>{percentual(c.margem, 1)}</span>}
                    </td>
                    <td className="border-b border-gray-50 px-2.5 py-1.5 text-center">{p && <span title={ROTULO_FAIXA[p.faixa]} className={`inline-flex w-6 justify-center rounded-full py-0.5 text-[11px] font-semibold ${FAIXA[p.faixa]}`}>{p.faixa}</span>}</td>
                  </tr>
                );
              })}
              {!visiveis.length && <tr><td colSpan={meses.length + 4} className="px-3 py-8 text-center text-sm text-gray-500">Nenhum contrato encontrado para a busca.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-gray-500">
          {"Resultado = receita (líquida ou bruta, conforme o filtro) menos custos e pessoal do contrato, sem o custo ADM, que aparece na aba Custo ADM. Margem = resultado dividido pela receita; em verde, igual ou acima da margem de todos os contratos listados."}
          {meses.includes(mesParcial) ? " * Mês em andamento." : ""}
          {" Meses depois do mês de referência aparecem esmaecidos e ficam fora do acumulado."}
        </p>
      </Cartao>
    </div>
  );
}
