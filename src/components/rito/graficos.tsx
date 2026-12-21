"use client";

// Rito de Gestao: os graficos (SVG proprio, sem biblioteca), no mesmo estilo dos do Resultado Operacional, so' que mais refinados: curvas suaves que nao inventam picos, area com degrade,
// cruz de leitura com uma unica dica para todas as series, ponte horizontal da receita ao lucro, curva ABC e colunas empilhadas. A geometria (curvas, escalas, cantos) fica em
// src/lib/rito/curva.ts, pura e testada; aqui so' o desenho. Todo grafico tem a tabela correspondente na propria tela.

import { useId, useState, type PointerEvent as EventoPonteiro, type ReactNode } from "react";
import { useLargura } from "@/components/custos/graficos";
import { mesLongo, moeda, moedaCompacta, percentual } from "@/lib/custos/formato";
import { abreviar, areaSuave, caminhoSuave, escalaDoEixo, faixaDoMiniGrafico, maisProximo, retanguloArredondado, trechos, type Ponto } from "@/lib/rito/curva";
import type { PassoDaPonte } from "@/lib/rito/ponte";
import { abrevDoMes } from "./ui";

export const TINTA = "#1f2937";
export const GRADE = "#e9ecf1";
export const EIXO = "#9aa5b1";
export const TEXTO = "#666666";
export const NEGATIVO = "#d92d20";
const DESTAQUE_DO_MES = "rgba(0,169,157,0.07)";

/** As cores de cada serie dos graficos (as mesmas do Resultado Operacional onde a coisa e' a mesma: receita em verde-agua, custo em laranja, pessoal em azul, ADM em violeta). */
export const SERIE = { faturamento: "#0e9f94", resultado: "#2a78d6", lucro: TINTA, adm: "#6b4fd0", medicao: "#0e9f94", margem: "#2a78d6" } as const;
/** Nucleos do custo ADM: os cinco primeiros slots categoricos validados, e cinza para o resto. */
export const PALETA_NUCLEOS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac"] as const;
export const COR_DEMAIS = "#9aa5b1";

export type Formato = "moeda" | "percentual";
const emTexto = (v: number, f: Formato): string => (f === "moeda" ? moeda(v) : percentual(v, 1));
const noEixo = (v: number, f: Formato): string => (f === "moeda" ? abreviar(v) : `${(Math.round(v * 100) || 0).toLocaleString("pt-BR")}%`);

/** A caixa escura que acompanha o mouse: sempre dentro do grafico, do lado que tiver espaco. */
function Dica({ esquerda, topo, largura = 264, children }: { esquerda: number; topo: number; largura?: number; children: ReactNode }) {
  return (
    <div className="pointer-events-none absolute z-10 rounded-xl bg-gray-900/95 p-3 text-xs leading-snug text-white shadow-xl" style={{ left: esquerda, top: topo, width: largura }}>
      {children}
    </div>
  );
}
const posicaoDaDica = (xAlvo: number, larguraTotal: number, largura = 264): number => (xAlvo + 16 + largura <= larguraTotal ? xAlvo + 16 : Math.max(4, xAlvo - 16 - largura));

function LinhaDaDica({ cor, rotulo, valor, fraco = false }: { cor?: string; rotulo: string; valor: string; fraco?: boolean }) {
  return (
    <p className={`flex items-center justify-between gap-3 ${fraco ? "text-gray-300" : ""}`}>
      <span className="flex min-w-0 items-center gap-1.5">
        {cor && <i className="inline-block h-[3px] w-3 shrink-0 rounded-full" style={{ background: cor }} />}
        <span className="truncate">{rotulo}</span>
      </span>
      <span className="shrink-0 font-semibold tabular-nums">{valor}</span>
    </p>
  );
}

// ------------------------------------------------------------------------------------------------ curvas mes a mes

export type SerieDoGrafico = {
  id: string;
  rotulo: string;
  cor: string;
  /** Um valor por mes; null = mes sem dado (a curva se interrompe). */
  valores: ReadonlyArray<number | null>;
  /** Degrade sob a curva. */
  area?: boolean;
};

/** Onde escrever o rotulo da linha de referencia ("Média mensal: ..."): o primeiro trecho, da esquerda para a direita, e o lado da linha tracejada em que nenhuma curva chega perto do texto; se nenhum tiver folga, o de maior folga. */
function lugarDoRotulo(largura: number, yRef: number, xMin: number, xMax: number, curvas: ReadonlyArray<ReadonlyArray<Ponto>>, yMin: number, yMax: number): { x: number; y: number } {
  const lados = [{ topo: yRef - 15, base: yRef - 3, linha: yRef - 6 }, { topo: yRef + 6, base: yRef + 18, linha: yRef + 15 }].filter((l) => l.topo >= yMin && l.base <= yMax);
  const yEm = (pts: ReadonlyArray<Ponto>, xx: number): number | null => {
    for (let k = 0; k + 1 < pts.length; k++) {
      const a = pts[k];
      const b = pts[k + 1];
      if (xx >= a.x && xx <= b.x) return a.y + ((b.y - a.y) * (xx - a.x)) / (b.x - a.x || 1);
    }
    return null;
  };
  let melhor = { x: xMin, y: yRef - 6, folga: -Infinity };
  for (let sx = xMin; sx + largura <= xMax + 0.5; sx += 8) {
    for (const lado of lados) {
      let folga = Infinity;
      for (let xx = sx; xx <= sx + largura; xx += 4) {
        for (const pts of curvas) {
          const yy = yEm(pts, xx);
          if (yy !== null) folga = Math.min(folga, Math.max(lado.topo - yy, yy - lado.base));
        }
      }
      if (folga >= 6) return { x: sx, y: lado.linha };
      if (folga > melhor.folga) melhor = { x: sx, y: lado.linha, folga };
    }
  }
  return { x: melhor.x, y: melhor.y };
}

export function GraficoSerie({ meses, series, mesRef, parcial, referencia = null, anterior = null, altura = 300, formato = "moeda", rotulo }: {
  meses: ReadonlyArray<string>;
  series: ReadonlyArray<SerieDoGrafico>;
  /** Indice (0 a 11) do mes de referencia: ganha a faixa de destaque e o marcador. */
  mesRef: number;
  /** Mes em andamento (aaaa-mm): o trecho que chega a ele fica tracejado. */
  parcial?: string;
  /** Linha tracejada de referencia (a media mensal). */
  referencia?: { rotulo: string; valor: number } | null;
  /** O mesmo periodo do ano anterior, em cinza (so' quando ha dado). */
  anterior?: { rotulo: string; valores: ReadonlyArray<number | null> } | null;
  altura?: number;
  formato?: Formato;
  rotulo: string;
}) {
  const [ref, w] = useLargura<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const uid = useId().replace(/:/g, "");
  const estreito = w < 520;
  const m = { t: 20, r: estreito ? 14 : 26, b: 30, l: estreito ? 46 : 62 };
  const areaW = Math.max(60, w - m.l - m.r);
  const areaH = altura - m.t - m.b;
  const n = meses.length;
  const passoX = areaW / Math.max(1, n);
  const x = (i: number): number => m.l + passoX * i + passoX / 2;

  const todos: number[] = [];
  for (const s of series) for (const v of s.valores) if (v !== null && Number.isFinite(v)) todos.push(v);
  if (anterior) for (const v of anterior.valores) if (v !== null && Number.isFinite(v)) todos.push(v);
  if (referencia) todos.push(referencia.valor);
  const escala = escalaDoEixo(Math.min(0, ...todos), Math.max(0, ...todos));
  const y = (v: number): number => m.t + areaH - ((v - escala.min) / (escala.max - escala.min || 1)) * areaH;
  const parcialIdx = parcial ? meses.indexOf(parcial) : -1;
  const temAndamento = parcialIdx >= 0 && series.some((s) => s.valores[parcialIdx] !== null && s.valores[parcialIdx] !== undefined);

  if (todos.length === 0) return <p className="rounded-xl border border-dashed border-gray-200 px-5 py-10 text-center text-sm text-gray-500">Sem dados neste período.</p>;

  const curvasDosDados: Ponto[][] = [];
  const desenhos = series.map((s) => {
    const solidos: string[] = [];
    const areas: string[] = [];
    const soltos: Ponto[] = [];
    const abertos: Ponto[] = [];
    for (const g of trechos(s.valores)) {
      const pts: Ponto[] = g.map((i) => ({ x: x(i), y: y(s.valores[i] as number) }));
      // o mes em andamento nao entra na curva (os custos dele ainda nao estao completos: a linha despencaria ate ele): fica so' o marcador vazado, sobre a faixa hachurada
      const terminaNoAndamento = g[g.length - 1] === parcialIdx;
      const fechados = terminaNoAndamento ? pts.slice(0, -1) : pts;
      if (terminaNoAndamento) abertos.push(pts[pts.length - 1]);
      if (fechados.length === 1) soltos.push(fechados[0]);
      if (fechados.length > 1) {
        curvasDosDados.push(fechados);
        if (s.area) areas.push(areaSuave(fechados, y(0)));
        solidos.push(caminhoSuave(fechados));
      }
    }
    return { s, solidos, areas, soltos, abertos };
  });

  const caminhoAnterior = anterior ? trechos(anterior.valores).filter((g) => g.length > 1).map((g) => {
    const pts: Ponto[] = g.map((i) => ({ x: x(i), y: y(anterior.valores[i] as number) }));
    curvasDosDados.push(pts);
    return caminhoSuave(pts);
  }) : [];
  const textoDaReferencia = referencia ? `${referencia.rotulo}: ${noEixo(referencia.valor, formato)}` : "";
  const lugarDaReferencia = referencia
    ? lugarDoRotulo(textoDaReferencia.length * 5.9, y(referencia.valor), m.l + 6, temAndamento ? x(parcialIdx - 1) + 4 : w - m.r - 4, curvasDosDados, m.t - 10, m.t + areaH)
    : null;

  const mover = (e: EventoPonteiro<SVGRectElement>) => {
    const caixa = e.currentTarget.getBoundingClientRect();
    const i = maisProximo(e.clientX - caixa.left + m.l, meses.map((_, k) => x(k)));
    setHover(i >= 0 ? i : null);
  };

  const h = hover;
  const valorDe = (s: SerieDoGrafico, i: number): number | null => s.valores[i] ?? null;
  const anteriorEmHover = h !== null && anterior ? anterior.valores[h] ?? null : null;

  // legenda so' quando ha o que distinguir (uma curva sozinha ja tem o titulo do quadro)
  const itensDaLegenda = series.length + (referencia ? 1 : 0) + (anterior ? 1 : 0) + (temAndamento ? 1 : 0);
  return (
    <div>
      {itensDaLegenda > 1 && (
        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600">
          {series.map((s) => (
            <span key={s.id} className="flex items-center gap-1.5"><i className="inline-block h-[3px] w-4 rounded-full" style={{ background: s.cor }} />{s.rotulo}</span>
          ))}
          {referencia && <span className="flex items-center gap-1.5"><i className="inline-block h-0 w-4 border-t-[1.5px] border-dashed" style={{ borderColor: TEXTO }} />{referencia.rotulo}</span>}
          {anterior && <span className="flex items-center gap-1.5"><i className="inline-block h-[2px] w-4 rounded-full" style={{ background: EIXO }} />{anterior.rotulo}</span>}
          {temAndamento && <span className="flex items-center gap-1.5 text-gray-500"><i className="inline-block h-2.5 w-3.5 rounded-[3px] border border-gray-300" style={{ background: "repeating-linear-gradient(45deg,#cbd2da 0 1.5px,transparent 1.5px 5px)" }} />mês em andamento (incompleto)</span>}
        </div>
      )}
      <div ref={ref} className="relative w-full">
        <svg width={w} height={altura} role="img" aria-label={`${rotulo}: ${series.map((s) => s.rotulo).join(", ")}, de ${abrevDoMes(meses[0] ?? "")} a ${abrevDoMes(meses[n - 1] ?? "")}`} className="block">
          <defs>
            {series.filter((s) => s.area).map((s) => {
              // o degrade parte do ponto mais alto da curva e chega a quase nada no ZERO (nunca no fundo do quadro): meses negativos nao ganham area positiva
              const topo = Math.max(0, ...s.valores.filter((v): v is number => v !== null && Number.isFinite(v)));
              return (
                <linearGradient key={s.id} id={`${uid}-${s.id}`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={y(topo)} y2={y(0)}>
                  <stop offset="0" stopColor={s.cor} stopOpacity="0.2" />
                  <stop offset="1" stopColor={s.cor} stopOpacity="0.02" />
                </linearGradient>
              );
            })}
            <clipPath id={`${uid}-pos`}><rect x={m.l} y={m.t} width={areaW} height={Math.max(0, y(0) - m.t)} /></clipPath>
            <clipPath id={`${uid}-neg`}><rect x={m.l} y={y(0)} width={areaW} height={Math.max(0, m.t + areaH - y(0))} /></clipPath>
            <pattern id={`${uid}-hach`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" stroke="#cbd2da" strokeWidth="1.5" /></pattern>
          </defs>
          {mesRef >= 0 && mesRef < n && <rect x={x(mesRef) - passoX / 2} y={m.t} width={passoX} height={areaH} fill={DESTAQUE_DO_MES} />}
          {temAndamento && <rect x={x(parcialIdx) - passoX / 2} y={m.t} width={passoX} height={areaH} fill={`url(#${uid}-hach)`} opacity={0.55}><title>Mês em andamento: os custos dele ainda não estão completos</title></rect>}
          {escala.marcas.map((v) => (
            <g key={v}>
              <line x1={m.l} x2={w - m.r} y1={y(v)} y2={y(v)} stroke={v === 0 ? EIXO : GRADE} strokeWidth={v === 0 ? 1.2 : 1} />
              <text x={m.l - 10} y={y(v) + 4} textAnchor="end" fontSize={11} fill={TEXTO}>{noEixo(v, formato)}</text>
            </g>
          ))}
          {meses.map((mes, i) => (
            <text key={mes} x={x(i)} y={altura - 9} textAnchor="middle" fontSize={11} fill={i === mesRef || i === h ? TINTA : TEXTO} fontWeight={i === mesRef || i === h ? 600 : 400}>{abrevDoMes(mes)}{mes === parcial ? "*" : ""}</text>
          ))}
          {desenhos.map((d) => d.areas.map((a, k) => (
            <g key={`${d.s.id}-a${k}`}>
              <path d={a} fill={`url(#${uid}-${d.s.id})`} clipPath={`url(#${uid}-pos)`} />
              {escala.min < 0 && <path d={a} fill={NEGATIVO} fillOpacity={0.1} clipPath={`url(#${uid}-neg)`} />}
            </g>
          )))}
          {caminhoAnterior.map((d, k) => <path key={`ant${k}`} d={d} fill="none" stroke={EIXO} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />)}
          {desenhos.map((d) => (
            <g key={d.s.id}>
              {d.solidos.map((p, k) => <path key={`s${k}`} d={p} fill="none" stroke={d.s.cor} strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" />)}
              {d.soltos.map((p, k) => <circle key={`o${k}`} cx={p.x} cy={p.y} r={4} fill={d.s.cor} stroke="#fff" strokeWidth={2} />)}
              {d.abertos.map((p, k) => <circle key={`ab${k}`} cx={p.x} cy={p.y} r={4.5} fill="#fff" stroke={d.s.cor} strokeWidth={2} />)}
            </g>
          ))}
          {referencia && lugarDaReferencia && (
            <g>
              <line x1={m.l} x2={w - m.r} y1={y(referencia.valor)} y2={y(referencia.valor)} stroke={TEXTO} strokeWidth={1.5} strokeDasharray="6 4" />
              <text x={lugarDaReferencia.x} y={lugarDaReferencia.y} fontSize={11} fill={TEXTO} stroke="#fff" strokeWidth={3} paintOrder="stroke">{textoDaReferencia}</text>
            </g>
          )}
          {h !== null && <line x1={x(h)} x2={x(h)} y1={m.t} y2={m.t + areaH} stroke={EIXO} strokeWidth={1} />}
          {series.map((s) => {
            const i = h ?? mesRef;
            const v = i >= 0 && i < n ? valorDe(s, i) : null;
            if (v === null) return null;
            const oco = meses[i] === parcial;
            return <circle key={s.id} cx={x(i)} cy={y(v)} r={5} fill={oco ? "#fff" : s.cor} stroke={oco ? s.cor : "#fff"} strokeWidth={2.5} />;
          })}
          <rect x={m.l} y={m.t} width={areaW} height={areaH} fill="transparent" onPointerMove={mover} onPointerDown={mover} onPointerLeave={() => setHover(null)} style={{ touchAction: "pan-y" }} />
        </svg>
        {h !== null && (
          <Dica esquerda={posicaoDaDica(x(h), w)} topo={m.t}>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-300">{mesLongo(meses[h])}{meses[h] === parcial ? " (em andamento)" : ""}</p>
            <div className="space-y-1">
              {series.map((s) => { const v = valorDe(s, h); return <LinhaDaDica key={s.id} cor={s.cor} rotulo={s.rotulo} valor={v === null ? "sem dado" : emTexto(v, formato)} />; })}
            </div>
            {(referencia || anteriorEmHover !== null) && (
              <div className="mt-1.5 space-y-1 border-t border-white/20 pt-1.5">
                {referencia && <LinhaDaDica rotulo={referencia.rotulo} valor={emTexto(referencia.valor, formato)} fraco />}
                {anterior && anteriorEmHover !== null && <LinhaDaDica rotulo={anterior.rotulo} valor={emTexto(anteriorEmHover, formato)} fraco />}
              </div>
            )}
          </Dica>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ mini grafico dos cartoes

/** A curva dos 12 meses de um numero, sem eixos, com o mes de referencia marcado. Desenhada numa caixa fixa de 100 x 40 e esticada, por isso o marcador e' um ponto HTML (nao deforma). */
export function Sparkline({ valores, cor, mesRef, altura = 44, rotulo }: { valores: ReadonlyArray<number | null>; cor: string; mesRef: number; altura?: number; rotulo: string }) {
  const uid = useId().replace(/:/g, "");
  const nums = valores.filter((v): v is number => v !== null && Number.isFinite(v));
  if (nums.length < 2) return <div style={{ height: altura }} aria-hidden />;
  // faixa minima: uma variacao pequena perto do tamanho do valor nao vira montanha-russa (ver `faixaDoMiniGrafico`)
  const { lo, hi } = faixaDoMiniGrafico(Math.min(...nums), Math.max(...nums));
  const W = 100;
  const H = 40;
  const n = valores.length;
  const px = (i: number): number => 3 + (n <= 1 ? 0.5 : i / (n - 1)) * (W - 6);
  const py = (v: number): number => H - ((v - lo) / (hi - lo || 1)) * H;
  const grupos = trechos(valores).filter((g) => g.length > 1).map((g) => g.map((i): Ponto => ({ x: px(i), y: py(valores[i] as number) })));
  const vRef = mesRef >= 0 && mesRef < n ? valores[mesRef] : null;
  return (
    <div className="relative w-full" style={{ height: altura }} role="img" aria-label={rotulo}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
        <defs>
          <linearGradient id={`${uid}-g`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={cor} stopOpacity="0.22" /><stop offset="1" stopColor={cor} stopOpacity="0.01" /></linearGradient>
        </defs>
        {lo < 0 && hi > 0 && <line x1="0" x2={W} y1={py(0)} y2={py(0)} stroke={EIXO} strokeWidth={1} vectorEffect="non-scaling-stroke" opacity={0.7} />}
        {grupos.map((pts, k) => (
          <g key={k}>
            <path d={areaSuave(pts, H)} fill={`url(#${uid}-g)`} />
            <path d={caminhoSuave(pts)} fill="none" stroke={cor} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </g>
        ))}
      </svg>
      {vRef !== null && vRef !== undefined && (
        <span className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-sm" style={{ left: `${px(mesRef)}%`, top: `${(py(vRef) / H) * 100}%`, background: cor }} />
      )}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ ponte da receita ao lucro

const COR_PASSO: Record<PassoDaPonte["id"], string> = {
  receita: "#0e9f94", retencoes: "#eda100", liquida: "#5eb8b0", custos: "#eb6834", impostos: "#c0507a", pessoal: "#2a78d6", resultado: "#475467", adm: "#6b4fd0", lucro: TINTA,
};

/** A ponte "da receita ao lucro" na horizontal: cada linha e' um passo, as barras flutuam de onde o passo anterior parou, e no fim fica o resultado. Cabe em qualquer largura. */
export function PonteExecutiva({ passos, rotuloBase, onAbrir, podeAbrir }: { passos: ReadonlyArray<PassoDaPonte>; rotuloBase: string; onAbrir?: (id: PassoDaPonte["id"]) => void; podeAbrir?: (id: PassoDaPonte["id"]) => boolean }) {
  const [ref, w] = useLargura<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const estreito = w < 520;
  const colL = estreito ? 136 : 190;
  const colV = estreito ? 92 : 112;
  const colP = estreito ? 0 : 46;
  const linha = 38;
  const linhaParte = 26;
  const barraH = 16;
  const barraParteH = 8;
  const larguraBarras = Math.max(60, w - colL - colV - colP - 12);
  // cada passo ocupa uma linha; as partes dele (CLT e PJ no pessoal; custos dos nucleos e impostos da empresa no custo ADM) ocupam uma linha menor cada, logo abaixo
  const alturas = passos.map((p) => linha + (p.partes?.length ?? 0) * linhaParte);
  const topos = alturas.map((_, i) => alturas.slice(0, i).reduce((s, a) => s + a, 0));
  const alt = alturas.reduce((s, a) => s + a, 0) + 6;

  let corrente = 0;
  const geom = passos.map((p) => {
    if (p.tipo === "menos") {
      const de = corrente;
      corrente = Math.round((corrente - p.valor) * 100) / 100;
      return { p, ini: Math.min(de, corrente), fim: Math.max(de, corrente), alvo: corrente };
    }
    corrente = p.valor;
    return { p, ini: Math.min(0, p.valor), fim: Math.max(0, p.valor), alvo: p.valor };
  });
  const dMin = Math.min(0, ...geom.map((g) => g.ini));
  const dMax = Math.max(0, ...geom.map((g) => g.fim));
  const span = dMax - dMin;
  const sx = (v: number): number => colL + ((v - dMin) / (span || 1)) * larguraBarras;
  const vazio = !(span > 0);

  if (!passos.length || vazio) return <p className="rounded-xl border border-dashed border-gray-200 px-5 py-10 text-center text-sm text-gray-500">Sem valores neste período.</p>;

  return (
    <div ref={ref} className="relative w-full">
      <svg width={w} height={alt} role="img" aria-label={`Da receita ao lucro: ${passos.map((p) => `${p.rotulo} ${moeda(p.valor)}${p.partes?.length ? ` (${p.partes.map((x) => `${x.rotulo} ${moeda(x.valor)}`).join("; ")})` : ""}`).join("; ")}`} className="block">
        <line x1={sx(0)} x2={sx(0)} y1={0} y2={alt} stroke={EIXO} strokeWidth={1} />
        {geom.map((g, i) => {
          const topo = topos[i];
          const yBarra = topo + (linha - barraH) / 2;
          const x1 = sx(g.ini);
          const larg = Math.max(2, sx(g.fim) - x1);
          const total = g.p.tipo !== "menos";
          const negativoFinal = (g.p.id === "resultado" || g.p.id === "lucro") && g.p.valor < 0;
          const cor = negativoFinal ? NEGATIVO : COR_PASSO[g.p.id];
          const raios: readonly [number, number, number, number] = total ? (g.p.valor >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4]) : [4, 4, 4, 4];
          const proximo = geom[i + 1];
          const textoValor = g.p.tipo === "menos" ? `−${moedaCompacta(Math.abs(g.p.valor))}` : moedaCompacta(g.p.valor);
          // o passo abre "de onde vem este numero" (com o teclado tambem: Enter ou espaco)
          const abre = !!onAbrir && (!podeAbrir || podeAbrir(g.p.id));
          return (
            <g
              key={g.p.id} data-passo={g.p.id} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}
              role={abre ? "button" : undefined} tabIndex={abre ? 0 : undefined} aria-label={abre ? `${g.p.rotulo}: ver de onde vem este número` : undefined} style={abre ? { cursor: "pointer" } : undefined}
              onClick={abre ? () => onAbrir?.(g.p.id) : undefined}
              onKeyDown={abre ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onAbrir?.(g.p.id); } } : undefined}
            >
              <title>{`${g.p.rotulo}: ${moeda(g.p.valor)}${g.p.pct === null ? "" : ` · ${percentual(g.p.pct, 1)} da ${rotuloBase}`}${g.p.dica ? ` · ${g.p.dica}` : ""}${g.p.partes?.length ? ` · ${g.p.partes.map((x) => `${x.rotulo} ${moeda(x.valor)}`).join(" · ")}` : ""}`}</title>
              <rect x={0} y={topo + 1} width={w} height={alturas[i] - 2} rx={8} fill={hover === i ? "#f4f6f8" : "transparent"} />
              <text x={8} y={topo + linha / 2 + 4.5} fontSize={13} fill={total ? "#111827" : "#4b5563"} fontWeight={total ? 600 : 400}>{g.p.tipo === "menos" ? "− " : ""}{g.p.rotulo}</text>
              <path d={retanguloArredondado(x1, yBarra, larg, barraH, raios)} fill={cor} />
              {proximo && <line x1={sx(g.alvo)} x2={sx(g.alvo)} y1={yBarra + barraH} y2={topos[i + 1] + (linha - barraH) / 2} stroke="#d5dae1" strokeWidth={1} />}
              <text x={w - colP - 6} y={topo + linha / 2 + 4.5} textAnchor="end" fontSize={13} fill={negativoFinal ? NEGATIVO : "#111827"} fontWeight={total ? 600 : 400}>{textoValor}</text>
              {!estreito && g.p.pct !== null && <text x={w - 4} y={topo + linha / 2 + 4.5} textAnchor="end" fontSize={12} fill="#98a2b3">{percentual(g.p.pct, 0)}</text>}
              {g.p.partes?.map((parte, k) => {
                const yParte = topo + linha + k * linhaParte;
                const larguraParte = Math.max(2, sx(g.ini + Math.abs(parte.valor)) - sx(g.ini));
                return (
                  <g key={parte.rotulo} data-parte={parte.rotulo}>
                    <text x={22} y={yParte + linhaParte / 2 + 4} fontSize={12} fill="#6b7280">{estreito && parte.rotulo.length > 18 ? `${parte.rotulo.slice(0, 17)}…` : parte.rotulo}</text>
                    <path d={retanguloArredondado(x1, yParte + (linhaParte - barraParteH) / 2, larguraParte, barraParteH, [3, 3, 3, 3])} fill={cor} opacity={0.5} />
                    <text x={w - colP - 6} y={yParte + linhaParte / 2 + 4} textAnchor="end" fontSize={12} fill="#6b7280">{moedaCompacta(parte.valor)}</text>
                    {!estreito && parte.pct !== null && <text x={w - 4} y={yParte + linhaParte / 2 + 4} textAnchor="end" fontSize={11.5} fill="#98a2b3">{percentual(parte.pct, 0)}</text>}
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ curva ABC

export type PontoDaCurva = { chave: string; rotulo: string; valor: number; participacao: number; acumulada: number; faixa: "A" | "B" | "C" };
const COR_FAIXA: Record<PontoDaCurva["faixa"], string> = { A: "#0e9f94", B: "#eda100", C: "#9aa5b1" };

/** A curva ABC: quanto do resultado positivo os contratos, do maior para o menor, somam. Uma curva so' (nada de segundo eixo); as faixas A, B e C ficam marcadas nos 80% e 95%. */
export function CurvaABC({ itens, altura = 290 }: { itens: ReadonlyArray<PontoDaCurva>; altura?: number }) {
  const [ref, w] = useLargura<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const uid = useId().replace(/:/g, "");
  const estreito = w < 520;
  const m = { t: 26, r: 18, b: 32, l: estreito ? 40 : 50 };
  const areaW = Math.max(60, w - m.l - m.r);
  const areaH = altura - m.t - m.b;
  const n = itens.length;
  const x = (k: number): number => m.l + (n === 0 ? 0 : (k / n) * areaW);
  const y = (p: number): number => m.t + areaH - Math.min(1, Math.max(0, p)) * areaH;
  if (n === 0) return <p className="rounded-xl border border-dashed border-gray-200 px-5 py-10 text-center text-sm text-gray-500">Sem contratos para a curva.</p>;

  const pontos: Ponto[] = [{ x: x(0), y: y(0) }, ...itens.map((it, i) => ({ x: x(i + 1), y: y(it.acumulada) }))];
  const kA = itens.filter((i) => i.faixa === "A").length;
  const kB = itens.filter((i) => i.faixa === "B").length;
  const zonas: { id: "A" | "B" | "C"; de: number; ate: number }[] = [{ id: "A", de: 0, ate: kA }, { id: "B", de: kA, ate: kA + kB }, { id: "C", de: kA + kB, ate: n }];
  const mover = (e: EventoPonteiro<SVGRectElement>) => {
    const caixa = e.currentTarget.getBoundingClientRect();
    const i = maisProximo(e.clientX - caixa.left + m.l, itens.map((_, k) => x(k + 1)));
    setHover(i >= 0 ? i : null);
  };
  const it = hover === null ? null : itens[hover];
  const marcasX = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * n));

  return (
    <div>
      <div ref={ref} className="relative w-full">
        <svg width={w} height={altura} role="img" aria-label={`Curva ABC: ${kA} contratos na faixa A, ${kB} na B e ${n - kA - kB} na C`} className="block">
          <defs>
            <linearGradient id={`${uid}-abc`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0e9f94" stopOpacity="0.2" /><stop offset="1" stopColor="#0e9f94" stopOpacity="0.01" /></linearGradient>
          </defs>
          {[0, 0.25, 0.5, 0.75, 1].map((p) => (
            <g key={p}>
              <line x1={m.l} x2={w - m.r} y1={y(p)} y2={y(p)} stroke={p === 0 ? EIXO : GRADE} strokeWidth={p === 0 ? 1.2 : 1} />
              <text x={m.l - 8} y={y(p) + 4} textAnchor="end" fontSize={11} fill={TEXTO}>{`${p * 100}%`}</text>
            </g>
          ))}
          {marcasX.map((k, j) => <text key={`${k}-${j}`} x={x(k)} y={altura - 10} textAnchor={j === 0 ? "start" : j === marcasX.length - 1 ? "end" : "middle"} fontSize={11} fill={TEXTO}>{k}</text>)}
          {[0.8, 0.95].map((p) => (
            <g key={p}>
              <line x1={m.l} x2={w - m.r} y1={y(p)} y2={y(p)} stroke={TEXTO} strokeWidth={1.5} strokeDasharray="6 4" />
              <text x={w - m.r - 4} y={y(p) + 14} textAnchor="end" fontSize={11} fill={TEXTO}>{`${p * 100}% do resultado`}</text>
            </g>
          ))}
          {zonas.filter((z) => z.ate > z.de).map((z) => (
            <g key={z.id}>
              {z.de > 0 && <line x1={x(z.de)} x2={x(z.de)} y1={m.t} y2={m.t + areaH} stroke={GRADE} strokeWidth={1} />}
              {x(z.ate) - x(z.de) > 22 && (
                <g>
                  <rect x={(x(z.de) + x(z.ate)) / 2 - 11} y={4} width={22} height={17} rx={8.5} fill={z.id === "A" ? "#d1fae5" : z.id === "B" ? "#fef3c7" : "#f3f4f6"} />
                  <text x={(x(z.de) + x(z.ate)) / 2} y={16.5} textAnchor="middle" fontSize={11} fontWeight={600} fill={z.id === "A" ? "#065f46" : z.id === "B" ? "#92400e" : "#4b5563"}>{z.id}</text>
                </g>
              )}
            </g>
          ))}
          <path d={areaSuave(pontos, y(0))} fill={`url(#${uid}-abc)`} />
          <path d={caminhoSuave(pontos)} fill="none" stroke="#0e9f94" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" />
          {it && hover !== null && (
            <g>
              <line x1={x(hover + 1)} x2={x(hover + 1)} y1={m.t} y2={m.t + areaH} stroke={EIXO} strokeWidth={1} />
              <circle cx={x(hover + 1)} cy={y(it.acumulada)} r={5} fill={COR_FAIXA[it.faixa]} stroke="#fff" strokeWidth={2.5} />
            </g>
          )}
          <rect x={m.l} y={m.t} width={areaW} height={areaH} fill="transparent" onPointerMove={mover} onPointerDown={mover} onPointerLeave={() => setHover(null)} style={{ touchAction: "pan-y" }} />
        </svg>
        {it && hover !== null && (
          <Dica esquerda={posicaoDaDica(x(hover + 1), w)} topo={m.t + 6}>
            <p className="mb-1.5 truncate text-[11px] font-semibold uppercase tracking-wide text-gray-300">{`${hover + 1}º · ${it.rotulo}`}</p>
            <div className="space-y-1">
              <LinhaDaDica rotulo="Resultado no período" valor={moeda(it.valor)} />
              <LinhaDaDica rotulo="Parte do resultado" valor={percentual(it.participacao, 1)} />
              <LinhaDaDica rotulo="Soma até aqui" valor={percentual(it.acumulada, 0)} />
              <LinhaDaDica rotulo="Faixa" valor={it.faixa} fraco />
            </div>
          </Dica>
        )}
      </div>
      <p className="mt-1 text-xs text-gray-500">Contratos do maior para o menor resultado (eixo de baixo: quantos contratos) e quanto eles somam do resultado positivo (eixo da esquerda). Faixa A: {kA} · B: {kB} · C: {n - kA - kB}.</p>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ colunas empilhadas

export type SerieEmpilhada = { id: string; rotulo: string; cor: string; valores: ReadonlyArray<number> };

/**
 * Colunas divididas em partes (o custo ADM de cada mes e de onde ele vem; o valor fechado de cada ano). Segmentos separados por uma folga de 2 px; a ponta de cima arredondada; o total fica
 * escrito no topo da coluna (so' no mes de referencia e no que esta sob o mouse quando a coluna e' estreita) e a dica mostra cada parte e o total.
 * Sem os parametros opcionais as colunas sao meses (abreviados no eixo, por extenso na dica, valores em reais).
 */
export function ColunasEmpilhadas({ meses, series, temDado, mesRef, parcial, altura = 290, rotulo, rotuloDoPonto = abrevDoMes, rotuloLongo = mesLongo, formatoValor = moeda, formatoEixo = abreviar, rotuloTotal = "Total do mês" }: {
  /** Uma chave por coluna (aaaa-mm para meses; qualquer texto para outras colunas, como o ano). */
  meses: ReadonlyArray<string>; series: ReadonlyArray<SerieEmpilhada>; temDado: ReadonlyArray<boolean>; mesRef: number; parcial?: string; altura?: number; rotulo: string;
  /** Nome curto da coluna no eixo. */
  rotuloDoPonto?: (chave: string) => string;
  /** Nome da coluna por extenso, na dica. */
  rotuloLongo?: (chave: string) => string;
  /** Valor completo (dica). */
  formatoValor?: (v: number) => string;
  /** Valor curto (eixo e topo da coluna). */
  formatoEixo?: (v: number) => string;
  rotuloTotal?: string;
}) {
  const [ref, w] = useLargura<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const estreito = w < 520;
  const m = { t: 18, r: estreito ? 14 : 26, b: 30, l: estreito ? 46 : 62 };
  const areaW = Math.max(60, w - m.l - m.r);
  const areaH = altura - m.t - m.b;
  const n = meses.length;
  const passoX = areaW / Math.max(1, n);
  const cx = (i: number): number => m.l + passoX * i + passoX / 2;
  const larg = Math.max(8, Math.min(24, passoX * 0.56));

  const empilhado = meses.map((_, i) => {
    const pos = series.reduce((s, x) => s + (temDado[i] ? Math.max(0, x.valores[i] ?? 0) : 0), 0);
    const neg = series.reduce((s, x) => s + (temDado[i] ? Math.min(0, x.valores[i] ?? 0) : 0), 0);
    return { pos, neg };
  });
  const escala = escalaDoEixo(Math.min(0, ...empilhado.map((e) => e.neg)), Math.max(0, ...empilhado.map((e) => e.pos)));
  const y = (v: number): number => m.t + areaH - ((v - escala.min) / (escala.max - escala.min || 1)) * areaH;
  if (!temDado.some(Boolean) || series.length === 0) return <p className="rounded-xl border border-dashed border-gray-200 px-5 py-10 text-center text-sm text-gray-500">Sem dados neste período.</p>;

  const ultimaPositiva = (i: number): number => { for (let k = series.length - 1; k >= 0; k--) if ((series[k].valores[i] ?? 0) > 0) return k; return -1; };
  const ultimaNegativa = (i: number): number => { for (let k = series.length - 1; k >= 0; k--) if ((series[k].valores[i] ?? 0) < 0) return k; return -1; };
  const totalDe = (i: number): number => empilhado[i].pos + empilhado[i].neg;
  // o total no topo de todas as colunas so' quando elas sao largas o bastante para os numeros nao se tocarem
  const totaisEmTodas = passoX >= 46;

  return (
    <div>
      {series.length > 1 && (
        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600">
          {series.map((s) => <span key={s.id} className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: s.cor }} />{s.rotulo}</span>)}
        </div>
      )}
      <div ref={ref} className="relative w-full">
        <svg width={w} height={altura} role="img" aria-label={`${rotulo}: ${series.map((s) => s.rotulo).join(", ")}`} className="block">
          {mesRef >= 0 && mesRef < n && <rect x={cx(mesRef) - passoX / 2} y={m.t} width={passoX} height={areaH} fill={DESTAQUE_DO_MES} />}
          {hover !== null && temDado[hover] && hover !== mesRef && <rect x={cx(hover) - passoX / 2} y={m.t} width={passoX} height={areaH} fill="rgba(15,23,42,0.045)" />}
          {escala.marcas.map((v) => (
            <g key={v}>
              <line x1={m.l} x2={w - m.r} y1={y(v)} y2={y(v)} stroke={v === 0 ? EIXO : GRADE} strokeWidth={v === 0 ? 1.2 : 1} />
              <text x={m.l - 10} y={y(v) + 4} textAnchor="end" fontSize={11} fill={TEXTO}>{formatoEixo(v)}</text>
            </g>
          ))}
          {meses.map((mes, i) => (
            <g key={mes} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
              <text x={cx(i)} y={altura - 9} textAnchor="middle" fontSize={11} fill={i === mesRef || i === hover ? TINTA : TEXTO} fontWeight={i === mesRef || i === hover ? 600 : 400}>{rotuloDoPonto(mes)}{mes === parcial ? "*" : ""}</text>
              {temDado[i] && Math.abs(totalDe(i)) >= 0.005 && (totaisEmTodas || i === mesRef || i === hover) && (
                <text x={cx(i)} y={y(Math.max(0, empilhado[i].pos)) - 6} textAnchor="middle" fontSize={11} fontWeight={i === mesRef ? 600 : 400} fill={i === mesRef ? TINTA : TEXTO}>{formatoEixo(totalDe(i))}</text>
              )}
              {temDado[i] && (() => {
                let acPos = 0;
                let acNeg = 0;
                const kP = ultimaPositiva(i);
                const kN = ultimaNegativa(i);
                return series.map((s, k) => {
                  const v = s.valores[i] ?? 0;
                  if (v === 0) return null;
                  const de = v > 0 ? acPos : acNeg;
                  const ate = de + v;
                  if (v > 0) acPos = ate; else acNeg = ate;
                  const yTopo = y(Math.max(de, ate)) + 1;
                  const yBase = y(Math.min(de, ate)) - 1;
                  const alt = Math.max(1, yBase - yTopo);
                  const arredondaTopo = v > 0 && k === kP;
                  const arredondaBase = v < 0 && k === kN;
                  return <path key={s.id} d={retanguloArredondado(cx(i) - larg / 2, yTopo, larg, alt, [arredondaTopo ? 4 : 0, arredondaTopo ? 4 : 0, arredondaBase ? 4 : 0, arredondaBase ? 4 : 0])} fill={s.cor} opacity={temDado[i] && meses[i] === parcial ? 0.7 : 1} />;
                });
              })()}
              <rect x={cx(i) - passoX / 2} y={m.t} width={passoX} height={areaH} fill="transparent" />
            </g>
          ))}
        </svg>
        {hover !== null && temDado[hover] && (
          <Dica esquerda={posicaoDaDica(cx(hover), w, 256)} topo={m.t} largura={256}>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-300">{rotuloLongo(meses[hover])}{meses[hover] === parcial ? " (em andamento)" : ""}</p>
            <div className="space-y-1">
              {series.filter((s) => (s.valores[hover] ?? 0) !== 0).map((s) => <LinhaDaDica key={s.id} cor={s.cor} rotulo={s.rotulo} valor={formatoValor(s.valores[hover] ?? 0)} />)}
            </div>
            <div className="mt-1.5 border-t border-white/20 pt-1.5"><LinhaDaDica rotulo={rotuloTotal} valor={formatoValor(totalDe(hover))} /></div>
          </Dica>
        )}
      </div>
    </div>
  );
}
