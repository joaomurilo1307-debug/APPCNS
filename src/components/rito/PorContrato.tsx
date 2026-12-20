"use client";

// Rito de Gestao, aba "Por contrato": o resultado de cada contrato mes a mes (mapa de calor), o acumulado ate o mes de referencia, a margem contra a meta da area
// e a curva ABC (Pareto): quais contratos concentram o resultado e quais o consomem.

import { useMemo, useState } from "react";
import { Cartao, Kpi } from "@/components/custos/ui";
import { corDoResultado, COR } from "@/components/resultado/graficos";
import { moeda, moedaCompacta, percentual } from "@/lib/custos/formato";
import { margemDe } from "@/lib/resultado/calculo";
import { mesesDoAno, pareto, somar, type ContratoDoRito, type ItemPareto, type MetasDerivadas } from "@/lib/rito/calculos";
import { ROTULO_AREA_RITO, type AreaDoRito } from "@/lib/rito/metas";
import { Segmentado, abrevDoMes, compacto } from "./ui";

type Modo = "valor" | "margem";
const FAIXA: Record<ItemPareto["faixa"], string> = { A: "bg-emerald-100 text-emerald-800", B: "bg-amber-100 text-amber-800", C: "bg-gray-100 text-gray-600" };
const ROTULO_FAIXA: Record<ItemPareto["faixa"], string> = { A: "Faixa A: concentra o resultado (até 80% do total)", B: "Faixa B: entre 80% e 95% do total", C: "Faixa C: o restante, inclusive quem está sem resultado ou em prejuízo" };

function areaDe(c: ContratoDoRito): AreaDoRito | null {
  return c.area === "ENGENHARIA" || c.area === "AMBIENTAL" ? c.area : null;
}

export default function PorContrato({ ano, mesRef, mesParcial, area, contratos, temDado, metas }: {
  ano: number; mesRef: number; mesParcial: string; area: "todas" | AreaDoRito; contratos: ContratoDoRito[]; temDado: boolean[]; metas: MetasDerivadas;
}) {
  const [modo, setModo] = useState<Modo>("valor");
  const [busca, setBusca] = useState("");
  const [verTodos, setVerTodos] = useState(false);
  const meses = mesesDoAno(ano);
  const ate = Math.min(Math.max(mesRef, 0), 11);

  const ordenados = useMemo(() => [...contratos].sort((a, b) => b.acumulado - a.acumulado), [contratos]);
  const abc = useMemo(() => new Map<string, ItemPareto>(pareto(ordenados.map((c) => ({ chave: c.codccu, valor: c.acumulado }))).map((p): [string, ItemPareto] => [p.chave, p])), [ordenados]);

  const total = somar(ordenados.map((c) => c.acumulado));
  const baseTotal = somar(ordenados.map((c) => c.baseAcumulada));
  const margemTotal = margemDe(total, baseTotal);
  const faixaA = ordenados.filter((c) => abc.get(c.codccu)?.faixa === "A");
  const parteDaFaixaA = faixaA.length ? abc.get(faixaA[faixaA.length - 1].codccu)?.acumulada ?? 0 : 0;
  const negativos = ordenados.filter((c) => c.acumulado < 0);
  const somaNegativos = somar(negativos.map((c) => c.acumulado));
  const margemMetaDaArea = (a: AreaDoRito): number | null => margemDe(somar(metas.areas[a].resultado.slice(0, ate + 1)), somar(metas.areas[a].faturamento.slice(0, ate + 1)));
  const margemMeta = area === "todas" ? margemDe(somar(metas.empresa.resultado.slice(0, ate + 1)), somar(metas.empresa.faturamento.slice(0, ate + 1))) : margemMetaDaArea(area);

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
        <Kpi rotulo="Margem acumulada" valor={margemTotal === null ? "–" : percentual(margemTotal, 1)} detalhe={margemMeta === null ? "sem meta de margem cadastrada" : `meta ${percentual(margemMeta, 1)}${margemTotal !== null ? (margemTotal >= margemMeta ? " · acima da meta" : " · abaixo da meta") : ""}`} />
        <Kpi rotulo="Faixa A" valor={`${faixaA.length} ${faixaA.length === 1 ? "contrato" : "contratos"}`} detalhe={faixaA.length ? `geram ${percentual(parteDaFaixaA, 0)} do resultado positivo` : "nenhum contrato com resultado positivo"} />
        <Kpi rotulo="Em prejuízo" valor={`${negativos.length} ${negativos.length === 1 ? "contrato" : "contratos"}`} detalhe={negativos.length ? `somam ${moedaCompacta(somaNegativos)} no acumulado` : "nenhum contrato abaixo de zero"} />
      </section>

      <Cartao titulo="Curva ABC dos contratos" subtitulo={`Resultado acumulado de janeiro até ${abrevDoMes(meses[ate])}, do maior para o menor. A faixa A concentra até 80% do resultado positivo`}>
        <ul className="space-y-1.5" aria-label="Contratos por resultado acumulado">
          {topo.map((c, i) => {
            const p = abc.get(c.codccu);
            return (
              <li key={c.codccu} className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,2fr)_auto] items-center gap-3 text-[13px] max-[640px]:grid-cols-[minmax(0,1fr)_auto]">
                <span className="truncate text-gray-800" title={`${c.nome} · CCU ${c.codccu}`}><span className="mr-1.5 tabular-nums text-gray-400">{i + 1}.</span>{c.nome}</span>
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
          <table className="w-full min-w-[1180px] border-separate border-spacing-0 text-[12.5px]">
            <thead>
              <tr className="text-[11.5px] uppercase tracking-wide text-gray-500">
                <th className="sticky left-0 z-[1] min-w-[230px] border-b border-gray-200 bg-white px-2.5 py-2 text-left font-semibold">Contrato</th>
                {meses.map((m, i) => <th key={m} className={`border-b border-gray-200 px-1.5 py-2 text-right font-semibold ${i === ate ? "bg-sky-50 text-sky-800" : ""}`}>{abrevDoMes(m)}{m === mesParcial ? "*" : ""}</th>)}
                <th className="border-b border-l border-gray-200 px-2.5 py-2 text-right font-semibold">Acumulado</th>
                <th className="border-b border-gray-200 px-2.5 py-2 text-right font-semibold">Margem</th>
                <th className="border-b border-gray-200 px-2.5 py-2 text-center font-semibold" title="Curva ABC">ABC</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((c) => {
                const p = abc.get(c.codccu);
                const a = areaDe(c);
                const metaDaArea = a ? margemMetaDaArea(a) : null;
                return (
                  <tr key={c.codccu} className="hover:bg-gray-50/70">
                    <td className="sticky left-0 z-[1] border-b border-gray-50 bg-white px-2.5 py-1.5 text-left">
                      <span className="block max-w-[230px] truncate font-medium text-gray-800" title={c.nome}>{c.nome}</span>
                      <span className="block text-[11.5px] text-gray-400">{`CCU ${c.codccu}`}{c.cliente ? ` · ${c.cliente}` : ""}{" · "}<span className={a ? "" : "font-medium text-amber-700"}>{a ? ROTULO_AREA_RITO[a] : "sem área"}</span></span>
                    </td>
                    {meses.map((m, i) => {
                      const v = c.resultado[i];
                      const mg = margemDe(v, c.base[i]);
                      const sem = !temDado[i] || (modo === "margem" ? mg === null : v === 0 && c.base[i] === 0);
                      const estilo = sem ? {} : modo === "margem" ? corDoResultado(mg ?? 0, 0.4) : corDoResultado(v, maxAbs);
                      return (
                        <td key={m} style={estilo} title={temDado[i] ? `${moeda(v)}${mg === null ? "" : ` · margem ${percentual(mg, 1)}`}` : undefined} className={`border-b border-white px-1.5 py-1.5 text-right tabular-nums ${i > ate ? "opacity-60" : ""} ${m === mesParcial ? "italic" : ""}`}>
                          {sem ? <span className="text-gray-300">–</span> : modo === "margem" ? percentual(mg ?? 0, 0) : compacto(v)}
                        </td>
                      );
                    })}
                    <td className={`border-b border-l border-gray-100 px-2.5 py-1.5 text-right font-semibold tabular-nums ${c.acumulado < 0 ? "text-red-600" : "text-gray-900"}`} title={moeda(c.acumulado)}>{compacto(c.acumulado)}</td>
                    <td className="border-b border-gray-50 px-2.5 py-1.5 text-right tabular-nums">
                      {c.margem === null ? <span className="text-gray-300">–</span> : <span className={metaDaArea === null ? "text-gray-700" : c.margem >= metaDaArea ? "font-medium text-emerald-700" : "font-medium text-amber-700"} title={metaDaArea === null ? undefined : `Meta de margem da área: ${percentual(metaDaArea, 1)}`}>{percentual(c.margem, 1)}</span>}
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
          {"Resultado = receita (líquida ou bruta, conforme o filtro) menos custos e pessoal do contrato, sem o custo ADM, que aparece na aba Custo ADM. Margem = resultado dividido pela receita."}
          {meses.includes(mesParcial) ? " * Mês em andamento." : ""}
          {" Meses depois do mês de referência aparecem esmaecidos e ficam fora do acumulado."}
        </p>
      </Cartao>
    </div>
  );
}
