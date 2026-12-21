"use client";

// Rito de Gestao, aba "Por contrato": o faturamento, o resultado ou a margem de cada contrato, mes a mes, agrupados por area com subtotal e total geral (a visao "pivot" do relatorio antigo,
// refeita com mapa de calor, coluna do contrato fixa e a gaveta do contrato ao clicar no nome). Os subtotais e o total geral sao a soma das linhas: batem com os cartoes e com a DRE.

import { Fragment, useMemo, useState, type CSSProperties } from "react";
import { Cartao } from "@/components/custos/ui";
import { corDoResultado } from "@/components/resultado/graficos";
import { moeda, percentual } from "@/lib/custos/formato";
import { margemDe } from "@/lib/resultado/calculo";
import { mesesDoAno, ROTULO_AREA_RITO, type AreaDoRito, type ContratoDoRito, type ItemPareto } from "@/lib/rito/calculos";
import { agruparContratos } from "@/lib/rito/matriz";
import { NomeAbre, Segmentado, abrevDoMes, compacto } from "./ui";

type Modo = "faturamento" | "resultado" | "margem";
const FAIXA: Record<ItemPareto["faixa"], string> = { A: "bg-emerald-100 text-emerald-800", B: "bg-amber-100 text-amber-800", C: "bg-gray-100 text-gray-600" };
const ROTULO_FAIXA: Record<ItemPareto["faixa"], string> = { A: "Faixa A: concentra o resultado (até 80% do total)", B: "Faixa B: entre 80% e 95% do total", C: "Faixa C: o restante, inclusive quem está sem resultado ou em prejuízo" };
const SUBTITULO: Record<Modo, string> = {
  faturamento: "Cada célula é o faturamento do contrato no mês (receita líquida ou bruta, conforme o filtro). Quanto mais forte o verde, maior o valor",
  resultado: "Cada célula é o resultado do contrato no mês. Verde = positivo, vermelho = negativo; quanto mais forte a cor, maior o valor",
  margem: "Cada célula é a margem do contrato no mês (resultado ÷ faturamento). Verde = positiva, vermelho = negativa",
};

const areaDe = (c: ContratoDoRito): AreaDoRito | null => (c.area === "ENGENHARIA" || c.area === "AMBIENTAL" ? c.area : null);

export default function MatrizPorContrato({ ano, mesRef, mesParcial, contratos, temDado, abc, margemTotal, onAbrir }: {
  ano: number; mesRef: number; mesParcial: string; contratos: ContratoDoRito[]; temDado: boolean[]; abc: Map<string, ItemPareto>; margemTotal: number | null; onAbrir?: (codccu: string) => void;
}) {
  const [modo, setModo] = useState<Modo>("resultado");
  const [busca, setBusca] = useState("");
  const meses = mesesDoAno(ano);
  const ate = Math.min(Math.max(mesRef, 0), 11);
  const matriz = useMemo(() => agruparContratos(contratos, ate, modo === "faturamento" ? "faturamento" : "resultado"), [contratos, ate, modo]);
  const maxAbs = Math.max(1, ...contratos.flatMap((c) => c.resultado.map((v) => Math.abs(v))));
  const maxFat = Math.max(1, ...contratos.flatMap((c) => c.base.map((v) => Math.abs(v))));
  const filtro = busca.trim().toLowerCase();
  const passa = (c: ContratoDoRito): boolean => !filtro || c.nome.toLowerCase().includes(filtro) || c.codccu.includes(filtro) || (c.cliente ?? "").toLowerCase().includes(filtro);
  const comGrupos = matriz.grupos.length > 1;
  const colExtra = modo === "margem" ? "Resultado" : "Margem";

  const celula = (fat: number, res: number, i: number): { texto: string; estilo: CSSProperties; titulo: string | undefined; vazio: boolean } => {
    const mg = margemDe(res, fat);
    const sem = !temDado[i] || (modo === "margem" ? mg === null : fat === 0 && res === 0);
    if (sem) return { texto: "–", estilo: {}, titulo: undefined, vazio: true };
    const titulo = `${modo === "faturamento" ? moeda(fat) : moeda(res)}${modo === "resultado" ? ` · faturamento ${moeda(fat)}` : ""}${mg === null ? "" : ` · margem ${percentual(mg, 1)}`}`;
    if (modo === "faturamento") return { texto: compacto(fat), estilo: fat > 0 ? { background: `rgba(14,159,148,${(0.05 + 0.22 * Math.min(1, fat / maxFat)).toFixed(3)})` } : {}, titulo, vazio: false };
    if (modo === "margem") return { texto: percentual(mg ?? 0, 0), estilo: corDoResultado(mg ?? 0, 0.4), titulo, vazio: false };
    return { texto: compacto(res), estilo: corDoResultado(res, maxAbs), titulo, vazio: false };
  };
  const totalDoPeriodo = (fat: number, res: number): string => (modo === "faturamento" ? compacto(fat) : modo === "resultado" ? compacto(res) : margemDe(res, fat) === null ? "–" : percentual(margemDe(res, fat) ?? 0, 1));
  const extraDoPeriodo = (fat: number, res: number): string => (modo === "margem" ? compacto(res) : margemDe(res, fat) === null ? "–" : percentual(margemDe(res, fat) ?? 0, 1));

  const cabecalho = (
    <tr className="text-[11.5px] uppercase tracking-wide text-gray-500">
      <th className="sticky left-0 z-[2] min-w-[210px] border-b border-gray-200 bg-white px-2.5 py-2 text-left font-semibold">Contrato</th>
      {meses.map((m, i) => <th key={m} className={`border-b border-gray-200 px-1 py-2 text-right font-semibold ${i === ate ? "bg-sky-50 text-sky-800" : ""}`}>{abrevDoMes(m)}{m === mesParcial ? "*" : ""}</th>)}
      <th className="border-b border-l border-gray-200 px-2.5 py-2 text-right font-semibold">Acumulado</th>
      <th className="border-b border-gray-200 px-2.5 py-2 text-right font-semibold">{colExtra}</th>
      <th className="border-b border-gray-200 px-2.5 py-2 text-center font-semibold" title="Curva ABC">ABC</th>
    </tr>
  );

  return (
    <Cartao
      titulo="Mês a mês por contrato"
      subtitulo={SUBTITULO[modo]}
      acao={
        <div className="flex flex-wrap items-center gap-3">
          <Segmentado<Modo> rotulo="Mostrar" valor={modo} onMudar={setModo} opcoes={[{ id: "faturamento", rotulo: "Faturamento (R$)" }, { id: "resultado", rotulo: "Resultado (R$)" }, { id: "margem", rotulo: "Margem (%)" }]} />
          <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar contrato, cliente ou CCU" aria-label="Buscar contrato" className="w-56 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[13px] focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand" />
        </div>
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1080px] border-separate border-spacing-0 text-[12.5px]">
          <thead>{cabecalho}</thead>
          <tbody>
            {matriz.grupos.map((g) => {
              const linhas = g.contratos.filter(passa);
              if (!linhas.length) return null;
              return (
                <Fragment key={g.id}>
                  {comGrupos && !filtro && (
                    <tr data-grupo={g.id} className="bg-gray-50/90 font-semibold text-gray-900">
                      <td className="sticky left-0 z-[1] border-b border-gray-100 bg-gray-50 px-2.5 py-1.5 text-left">{g.rotulo} <span className="font-normal text-gray-500">· {g.contratos.length}</span></td>
                      {meses.map((m, i) => {
                        const c = celula(g.faturamento[i], g.resultado[i], i);
                        return <td key={m} title={c.titulo} className={`border-b border-gray-100 px-1 py-1.5 text-right tabular-nums ${i > ate ? "opacity-60" : ""}`}>{c.vazio ? <span className="text-gray-300">–</span> : c.texto}</td>;
                      })}
                      <td className="border-b border-l border-gray-100 px-2.5 py-1.5 text-right tabular-nums" title={moeda(modo === "faturamento" ? g.totalFaturamento : g.totalResultado)}>{totalDoPeriodo(g.totalFaturamento, g.totalResultado)}</td>
                      <td className="border-b border-gray-100 px-2.5 py-1.5 text-right tabular-nums">{extraDoPeriodo(g.totalFaturamento, g.totalResultado)}</td>
                      <td className="border-b border-gray-100" />
                    </tr>
                  )}
                  {linhas.map((c) => {
                    const p = abc.get(c.codccu);
                    const a = areaDe(c);
                    return (
                      <tr key={c.codccu} data-ccu={c.codccu} className="hover:bg-gray-50/70">
                        <td className="sticky left-0 z-[1] border-b border-gray-50 bg-white px-2.5 py-1.5 text-left">
                          <NomeAbre nome={c.nome} codccu={c.codccu} onAbrir={onAbrir} className="block max-w-[210px] truncate font-medium text-gray-800" />
                          <span className="block text-[11.5px] text-gray-400">{`CCU ${c.codccu}`}{c.cliente ? ` · ${c.cliente}` : ""}{" · "}<span className={a ? "" : "font-medium text-amber-700"}>{a ? ROTULO_AREA_RITO[a] : "sem área"}</span></span>
                        </td>
                        {meses.map((m, i) => {
                          const x = celula(c.base[i], c.resultado[i], i);
                          return (
                            <td key={m} style={x.estilo} title={x.titulo} className={`border-b border-white px-1 py-1.5 text-right tabular-nums ${i > ate ? "opacity-60" : ""} ${m === mesParcial ? "italic" : ""}`}>
                              {x.vazio ? <span className="text-gray-300">–</span> : x.texto}
                            </td>
                          );
                        })}
                        <td className={`border-b border-l border-gray-100 px-2.5 py-1.5 text-right font-semibold tabular-nums ${modo === "resultado" && c.acumulado < 0 ? "text-red-600" : "text-gray-900"}`} title={moeda(modo === "faturamento" ? c.baseAcumulada : c.acumulado)}>{totalDoPeriodo(c.baseAcumulada, c.acumulado)}</td>
                        <td className="border-b border-gray-50 px-2.5 py-1.5 text-right tabular-nums">
                          {modo === "margem" ? compacto(c.acumulado) : c.margem === null ? <span className="text-gray-300">–</span> : <span className={margemTotal === null ? "text-gray-700" : c.margem >= margemTotal ? "font-medium text-emerald-700" : "font-medium text-amber-700"} title={margemTotal === null ? undefined : `Margem de todos os contratos listados: ${percentual(margemTotal, 1)}`}>{percentual(c.margem, 1)}</span>}
                        </td>
                        <td className="border-b border-gray-50 px-2.5 py-1.5 text-center">{p && <span title={ROTULO_FAIXA[p.faixa]} className={`inline-flex w-6 justify-center rounded-full py-0.5 text-[11px] font-semibold ${FAIXA[p.faixa]}`}>{p.faixa}</span>}</td>
                      </tr>
                    );
                  })}
                </Fragment>
              );
            })}
            {!matriz.grupos.some((g) => g.contratos.some(passa)) && <tr><td colSpan={meses.length + 4} className="px-3 py-8 text-center text-sm text-gray-500">Nenhum contrato encontrado para a busca.</td></tr>}
          </tbody>
          <tfoot>
            <tr className="font-semibold text-gray-900">
              <td className="sticky left-0 z-[1] border-t-2 border-gray-200 bg-gray-50 px-2.5 py-2 text-left">Total geral{filtro ? " (todos os contratos)" : ""}</td>
              {meses.map((m, i) => {
                const c = celula(matriz.faturamento[i], matriz.resultado[i], i);
                return <td key={m} title={c.titulo} className={`border-t-2 border-gray-200 bg-gray-50 px-1 py-2 text-right tabular-nums ${i === ate ? "bg-sky-50" : ""} ${i > ate ? "opacity-60" : ""}`}>{c.vazio ? <span className="text-gray-300">–</span> : c.texto}</td>;
              })}
              <td className="border-l border-t-2 border-gray-200 bg-gray-50 px-2.5 py-2 text-right tabular-nums" title={moeda(modo === "faturamento" ? matriz.totalFaturamento : matriz.totalResultado)}>{totalDoPeriodo(matriz.totalFaturamento, matriz.totalResultado)}</td>
              <td className="border-t-2 border-gray-200 bg-gray-50 px-2.5 py-2 text-right tabular-nums">{extraDoPeriodo(matriz.totalFaturamento, matriz.totalResultado)}</td>
              <td className="border-t-2 border-gray-200 bg-gray-50" />
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-2 text-xs text-gray-500">
        {"Resultado = receita (líquida ou bruta, conforme o filtro) menos custos e pessoal do contrato, sem o custo ADM, que aparece na aba Custo ADM. Margem = resultado dividido pelo faturamento; em verde, igual ou acima da margem de todos os contratos listados. O total geral é a soma dos contratos e fecha com os cartões."}
        {meses.includes(mesParcial) ? " * Mês em andamento." : ""}
        {" Meses depois do mês de referência aparecem esmaecidos e ficam fora do acumulado."}
      </p>
    </Cartao>
  );
}
