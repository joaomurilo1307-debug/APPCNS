"use client";

// Rito de Gestao, aba "Por contrato": o resultado e a margem de cada contrato, lado a lado, por area, do maior para o menor (a visao "Contratos - mensal / total" do relatorio antigo, refeita).
// Resultado em reais (eixo no zero, vermelho abaixo dele) e margem em % (eixo no zero, de -100% a +100%; o que passa disso e' cortado na barra e escrito inteiro no rotulo), com um risco
// tracejado na margem do grupo. Os numeros sao os mesmos da tabela "mes a mes" e dos cartoes: nada e' recalculado por fora.

import { useMemo, useState, type CSSProperties } from "react";
import { Cartao } from "@/components/custos/ui";
import { moeda, percentual } from "@/lib/custos/formato";
import { mesesDoAno, type ContratoDoRito } from "@/lib/rito/calculos";
import { barrasPorContrato, type GrupoDeBarras, type ItemDeBarra, type PeriodoDasBarras } from "@/lib/rito/matriz";
import { NEGATIVO, SERIE, TEXTO } from "./graficos";
import { NomeAbre, Segmentado, abrevDoMes, compacto } from "./ui";

const LIMITE = 10;
const COR_MARGEM_FORA = 0.55;
const COLUNAS = "grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] min-[980px]:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1.05fr)]";

/** Uma barra que sai do zero: para a direita (positivo) ou para a esquerda (negativo). `min` e `max` sao os limites do eixo, em unidades do valor; o rotulo fica logo depois da ponta. */
function Barra({ valor, min, max, rotulo, cor, folgaEsq, folgaDir, cortada = false, tracoEm = null }: {
  valor: number; min: number; max: number; rotulo: string; cor: string; folgaEsq: number; folgaDir: number; cortada?: boolean;
  /** Posicao (mesma unidade do eixo) do risco tracejado de referencia. */
  tracoEm?: number | null;
}) {
  const span = max - min || 1;
  const zero = ((0 - min) / span) * 100;
  const larg = Math.min(100, (Math.abs(valor) / span) * 100);
  const negativo = valor < 0;
  const esq = negativo ? zero - larg : zero;
  const estiloBarra: CSSProperties = { left: `${esq}%`, width: `${Math.max(larg, 0.5)}%`, background: cor, borderRadius: negativo ? "4px 0 0 4px" : "0 4px 4px 0", opacity: cortada ? COR_MARGEM_FORA : 1 };
  const estiloRotulo: CSSProperties = negativo ? { right: `calc(${100 - esq}% + 6px)` } : { left: `calc(${esq + larg}% + 6px)` };
  return (
    <div className="relative h-8">
      <div className="absolute inset-y-0" style={{ left: folgaEsq, right: folgaDir }}>
        <span className="absolute inset-y-1 w-px bg-gray-300" style={{ left: `${zero}%` }} aria-hidden />
        {tracoEm !== null && <span className="absolute inset-y-0 border-l-[1.5px] border-dashed" style={{ left: `${((tracoEm - min) / span) * 100}%`, borderColor: TEXTO, opacity: 0.55 }} aria-hidden />}
        {Math.abs(valor) > 0 && <span className="absolute top-1/2 h-3.5 -translate-y-1/2" style={estiloBarra} aria-hidden />}
        <span className={`absolute top-1/2 -translate-y-1/2 whitespace-nowrap text-[12px] tabular-nums ${negativo ? "font-medium text-red-600" : "text-gray-800"}`} style={estiloRotulo}>{rotulo}</span>
      </div>
    </div>
  );
}

function Grupo({ g, periodo, eixo, comNegativos, comMargemNegativa, verTodos, onAbrir }: {
  g: GrupoDeBarras; periodo: string; eixo: { min: number; max: number }; comNegativos: boolean; comMargemNegativa: boolean; verTodos: boolean; onAbrir?: (codccu: string) => void;
}) {
  const itens = verTodos ? g.itens : g.itens.slice(0, LIMITE);
  const traco = g.margem === null ? null : Math.max(-1, Math.min(1, g.margem));
  return (
    <section aria-label={`${g.rotulo}: resultado e margem por contrato`} className="mt-4 first:mt-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-gray-100 pb-1.5">
        <h4 className="text-[13px] font-semibold text-gray-900">{g.rotulo} <span className="ml-1 font-normal text-gray-500">{g.itens.length} {g.itens.length === 1 ? "contrato" : "contratos"}</span></h4>
        <p className="text-[12.5px] tabular-nums text-gray-600">
          Resultado <b className={g.resultado < 0 ? "text-red-600" : "text-gray-900"} title={moeda(g.resultado)}>{compacto(g.resultado)}</b>
          {" · "}faturamento <span title={moeda(g.faturamento)}>{compacto(g.faturamento)}</span>
          {" · "}margem <b className="text-gray-900">{g.margem === null ? "–" : percentual(g.margem, 1)}</b>
        </p>
      </div>
      <ul aria-label={`Contratos ${g.rotulo} por resultado ${periodo}`}>
        {itens.map((i: ItemDeBarra) => {
          const m = i.margem;
          const fora = m !== null && Math.abs(m) > 1;
          const dica = `${i.nome} · CCU ${i.codccu}${i.cliente ? ` · ${i.cliente}` : ""}\nResultado ${moeda(i.resultado)} · faturamento ${moeda(i.faturamento)} · margem ${m === null ? "sem faturamento" : percentual(m, 1)}${fora ? " (barra cortada em ±100%)" : ""}`;
          return (
            <li key={i.codccu} data-ccu={i.codccu} title={dica} className={`grid items-center gap-x-3 rounded-lg px-1 hover:bg-gray-50 ${COLUNAS}`}>
              <span className="min-w-0 py-1">
                <NomeAbre nome={i.nome} codccu={i.codccu} onAbrir={onAbrir} className="block max-w-full truncate text-[13px] font-medium text-gray-800" />
                <span className="block truncate text-[11.5px] text-gray-400">CCU {i.codccu}{i.cliente ? ` · ${i.cliente}` : ""}<span className="min-[980px]:hidden">{` · margem ${m === null ? "–" : percentual(m, 1)}`}</span></span>
              </span>
              <Barra valor={i.resultado} min={eixo.min} max={eixo.max} rotulo={compacto(i.resultado)} cor={i.resultado < 0 ? NEGATIVO : SERIE.resultado} folgaEsq={comNegativos ? 60 : 0} folgaDir={64} />
              <div className="hidden min-[980px]:block">
                {m === null
                  ? <div className="flex h-8 items-center pl-2 text-[12px] text-gray-300">–</div>
                  : <Barra valor={Math.max(-1, Math.min(1, m))} min={-1} max={1} rotulo={percentual(m, fora ? 0 : 1)} cor={m < 0 ? NEGATIVO : SERIE.resultado} folgaEsq={comMargemNegativa ? 54 : 0} folgaDir={58} cortada={fora} tracoEm={traco} />}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default function BarrasPorContrato({ ano, mesRef, mesParcial, contratos, onAbrir }: {
  ano: number; mesRef: number; mesParcial: string; contratos: ContratoDoRito[]; onAbrir?: (codccu: string) => void;
}) {
  const [periodo, setPeriodo] = useState<PeriodoDasBarras>("acumulado");
  const [verTodos, setVerTodos] = useState(false);
  const ate = Math.min(Math.max(mesRef, 0), 11);
  const mesChave = mesesDoAno(ano)[ate];
  const dados = useMemo(() => barrasPorContrato(contratos, ate, periodo), [contratos, ate, periodo]);
  const todos = dados.grupos.flatMap((g) => g.itens);
  const eixo = { min: Math.min(0, dados.menorResultado), max: Math.max(0, dados.maiorResultado) };
  const comNegativos = eixo.min < 0;
  const comMargemNegativa = todos.some((i) => i.margem !== null && i.margem < 0);
  const rotuloPeriodo = periodo === "mes" ? `em ${abrevDoMes(mesChave)}` : `de janeiro a ${abrevDoMes(mesChave)}`;
  const maisQueLimite = dados.grupos.some((g) => g.itens.length > LIMITE);
  const total = todos.length;

  return (
    <Cartao
      titulo="Resultado e margem por contrato"
      subtitulo={`Cada contrato com movimento ${rotuloPeriodo}, por área, do maior para o menor resultado. A margem é o resultado dividido pelo faturamento do próprio contrato; o risco tracejado marca a margem do grupo`}
      acao={<Segmentado<PeriodoDasBarras> rotulo="Período" valor={periodo} onMudar={setPeriodo} opcoes={[{ id: "acumulado", rotulo: `Acumulado até ${abrevDoMes(mesChave)}` }, { id: "mes", rotulo: `Só ${abrevDoMes(mesChave)}${mesChave === mesParcial ? "*" : ""}` }]} />}
    >
      {total === 0 ? (
        <p className="rounded-xl border border-dashed border-gray-200 px-5 py-8 text-center text-sm text-gray-500">Nenhum contrato com faturamento ou resultado {rotuloPeriodo}.</p>
      ) : (
        <div>
          <div className={`mb-2 hidden items-end gap-x-3 px-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500 min-[640px]:grid ${COLUNAS}`} aria-hidden>
            <span>Contrato</span>
            <span>Resultado (R$)</span>
            <span className="hidden min-[980px]:block">Margem (−100% a +100%)</span>
          </div>
          {dados.grupos.map((g) => <Grupo key={g.id} g={g} periodo={rotuloPeriodo} eixo={eixo} comNegativos={comNegativos} comMargemNegativa={comMargemNegativa} verTodos={verTodos} onAbrir={onAbrir} />)}
          {dados.grupos.length > 1 && (
            <p className="mt-4 flex flex-wrap justify-between gap-x-4 gap-y-1 border-t border-gray-200 pt-2 text-[13px] font-semibold tabular-nums text-gray-900">
              <span>Total dos contratos ({total})</span>
              <span>Resultado <span className={dados.resultado < 0 ? "text-red-600" : ""} title={moeda(dados.resultado)}>{compacto(dados.resultado)}</span> · faturamento <span title={moeda(dados.faturamento)}>{compacto(dados.faturamento)}</span> · margem {dados.margem === null ? "–" : percentual(dados.margem, 1)}</span>
            </p>
          )}
          {maisQueLimite && <button type="button" className="mt-3 text-[13px] font-semibold text-brand underline" onClick={() => setVerTodos((v) => !v)}>{verTodos ? `Mostrar só os ${LIMITE} maiores de cada área` : `Ver os ${total} contratos`}</button>}
          <p className="mt-2 text-xs text-gray-500">{"Resultado = receita (líquida ou bruta, conforme o filtro) menos custos e pessoal do contrato, sem o custo ADM. Os contratos sem área no cadastro ficam num grupo à parte. A barra de margem é cortada em ±100% (mais fraca quando cortada); o número ao lado é o valor inteiro."}{mesChave === mesParcial ? " * Mês em andamento: os custos dele ainda não estão completos." : ""}</p>
        </div>
      )}
    </Cartao>
  );
}
