"use client";

// Rito de Gestao, aba "Resultado geral": os quatro numeros da diretoria (faturamento, resultado operacional, custo ADM e lucro) em cartoes com a curva dos 12 meses, a curva mes a mes (ou
// acumulada) das tres series juntas, a margem, a ponte da receita ao lucro e a tabela mes a mes. Por area ou por cliente ficam faturamento, resultado operacional e margem (o custo ADM e o
// lucro sao da empresa). Nada e' digitado: sao os numeros do Resultado Operacional.

import { useState, type ReactNode } from "react";
import { Cartao } from "@/components/custos/ui";
import { moeda, moedaCompacta, percentual } from "@/lib/custos/formato";
import { margemDe } from "@/lib/resultado/calculo";
import type { QuadroDaArea } from "@/lib/rito/areaAdm";
import { mesesDoAno, resumirMargem, resumirNumero, type AreaDoRito, type RealizadoDoAno } from "@/lib/rito/calculos";
import { metricaDoPasso, type PassoDaPonte } from "@/lib/rito/ponte";
import { GraficoSerie, PonteExecutiva, SERIE, type SerieDoGrafico } from "./graficos";
import IndicadorCartao from "./IndicadorCartao";
import ResultadoDaArea from "./ResultadoDaArea";
import { Segmentado, abrevDoMes } from "./ui";
import type { AbrirDetalhe } from "./variacoes-ui";

export type FiltroArea = "todas" | AreaDoRito;
type Modo = "mensal" | "acumulado";

const CLIQUE = "-mx-1 rounded px-1 py-0.5 transition hover:bg-brand/10 hover:text-brand-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40";
// Na tabela mes a mes cada valor abre "de onde vem este numero" (a composicao e o que mudou), no mes da linha ou no acumulado
const Dinheiro = ({ v, onAbrir, dica }: { v: number | null; onAbrir?: () => void; dica?: string }) => (
  <td title={v === null ? undefined : moeda(v)} className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums">
    {v === null ? <span className="text-gray-300">–</span> : onAbrir ? <button type="button" onClick={onAbrir} title={dica} aria-label={dica ? `${dica}: ${moeda(v)}` : undefined} className={CLIQUE}>{moedaCompacta(v)}</button> : moedaCompacta(v)}
  </td>
);
const Pct = ({ v, onAbrir, dica }: { v: number | null; onAbrir?: () => void; dica?: string }) => (
  <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums">
    {v === null ? <span className="text-gray-300">–</span> : onAbrir ? <button type="button" onClick={onAbrir} title={dica} aria-label={dica ? `${dica}: ${percentual(v, 1)}` : undefined} className={CLIQUE}>{percentual(v, 1)}</button> : percentual(v, 1)}
  </td>
);

const arred = (v: number): number => Math.round(v * 100) / 100 || 0;

export default function PainelGeral({ ano, mesRef, mesParcial, area, recorte, real, realAnt, passos, rotuloBase, regime, notaAdm, quadroArea = null, enderecoRO, rateioLigado = false, onAbrir, aposCartoes }: {
  ano: number; mesRef: number; mesParcial: string; area: FiltroArea;
  /** Abre "de onde vem este numero": os cartoes, os valores da tabela mes a mes, os passos da ponte e a margem. */
  onAbrir?: AbrirDetalhe;
  /** Algo logo abaixo dos cartoes (a leitura executiva). */
  aposCartoes?: ReactNode;
  /** Na visao de uma area (sem cliente): do resultado dos contratos ao resultado da area, depois do ADM da area. */
  quadroArea?: QuadroDaArea | null;
  /** Endereco do Resultado Operacional com os mesmos filtros (para conferir a conta la). */
  enderecoRO?: string;
  rateioLigado?: boolean;
  /** Area ou cliente escolhido: so' faturamento, resultado operacional e margem (o custo ADM e o lucro sao da empresa). */
  recorte: boolean;
  real: RealizadoDoAno; realAnt: RealizadoDoAno;
  /** A ponte da receita ao lucro do periodo (jan ate o mes de referencia). */
  passos: PassoDaPonte[];
  /** "receita liquida" ou "receita bruta": a base dos percentuais da ponte. */
  rotuloBase: string;
  /** "custos por data de pagamento" ou "custos por competência". */
  regime: string;
  /** Aviso curto sobre o rateio do pessoal ADM, quando ele esta ligado. */
  notaAdm?: string;
}) {
  const [modo, setModo] = useState<Modo>("mensal");
  const meses = mesesDoAno(ano);
  const empresa = !recorte;
  const sr = area === "todas" ? real.empresa : real.areas[area];
  const sa = area === "todas" ? realAnt.empresa : realAnt.areas[area];
  const ate = Math.min(Math.max(mesRef, 0), 11);
  const mesChave = meses[ate];
  const emAndamento = mesChave === mesParcial;
  const temAnt = !!realAnt.temDado[ate];

  const fat = resumirNumero(sr.faturamento, real.temDado, ate);
  const ro = resumirNumero(sr.resultado, real.temDado, ate);
  const margem = resumirMargem(sr.resultado, sr.faturamento, ate);
  const adm = empresa ? resumirNumero(real.empresa.custoAdm, real.temDado, ate) : null;
  const lucro = empresa ? resumirNumero(real.empresa.lucro, real.temDado, ate) : null;
  const margemMedia = fat.media !== null && ro.media !== null ? margemDe(ro.media, fat.media) : null;

  // as series: mes a mes (o mes sem dado fica vazio) ou acumuladas no ano
  const mensal = (vals: ReadonlyArray<number>, tem: ReadonlyArray<boolean>): (number | null)[] => vals.map((v, i) => (tem[i] ? v : null));
  const acumulada = (vals: ReadonlyArray<number>, tem: ReadonlyArray<boolean>): (number | null)[] => { let a = 0; return vals.map((v, i) => { if (!tem[i]) return null; a = arred(a + v); return a; }); };
  const serieDe = (vals: ReadonlyArray<number>, tem: ReadonlyArray<boolean>): (number | null)[] => (modo === "mensal" ? mensal(vals, tem) : acumulada(vals, tem));
  // o mes em andamento fica fora das curvas pequenas dos cartoes (incompleto, parece uma queda) a menos que seja o mes de referencia
  const miniatura = (vals: ReadonlyArray<number>): (number | null)[] => mensal(vals, real.temDado).map((v, i) => (meses[i] === mesParcial && i !== ate ? null : v));

  // faturamento e resultado/lucro ficam em graficos separados: cada um na sua escala (o resultado e o lucro, na escala do faturamento, virariam linhas coladas no zero; e nao ha eixo duplo)
  const serieFaturamento: SerieDoGrafico[] = [{ id: "fat", rotulo: "Faturamento", cor: SERIE.faturamento, valores: serieDe(sr.faturamento, real.temDado), area: true }];
  const serieResultado: SerieDoGrafico[] = [
    { id: "ro", rotulo: "Resultado operacional", cor: SERIE.resultado, valores: serieDe(sr.resultado, real.temDado), area: true },
    ...(empresa ? [{ id: "lucro", rotulo: "Lucro", cor: SERIE.lucro, valores: serieDe(real.empresa.lucro, real.temDado) }] : []),
  ];
  const temAnoAnterior = temAnt || realAnt.temDado.some(Boolean);
  const anteriorFat = temAnoAnterior ? { rotulo: `Faturamento em ${ano - 1}`, valores: serieDe(sa.faturamento, realAnt.temDado) } : null;
  const anteriorRo = temAnoAnterior ? { rotulo: `Resultado operacional em ${ano - 1}`, valores: serieDe(sa.resultado, realAnt.temDado) } : null;
  // a margem de um mes que ainda esta sendo lancado nao diz nada (custos e pessoal chegam depois): so' entra se for o proprio mes de referencia
  const margens: (number | null)[] = meses.map((m, i) => (real.temDado[i] && !(m === mesParcial && i !== ate) ? margemDe(sr.resultado[i], sr.faturamento[i]) : null));
  const margensAnt: (number | null)[] = meses.map((_, i) => (realAnt.temDado[i] ? margemDe(sa.resultado[i], sa.faturamento[i]) : null));

  return (
    <div className="space-y-5">
      <div className={`grid grid-cols-1 gap-4 min-[760px]:grid-cols-2 ${empresa ? "min-[1360px]:grid-cols-4" : ""}`}>
        <IndicadorCartao titulo="Faturamento" cor={SERIE.faturamento} resumo={fat} sentido="maior" mes={mesChave} mesRef={ate} anteriorAno={temAnt ? sa.faturamento[ate] : null} serie={miniatura(sr.faturamento)} parcial={emAndamento} onAbrir={onAbrir && (() => onAbrir("fat", null))} />
        <IndicadorCartao titulo="Resultado operacional" cor={SERIE.resultado} resumo={ro} sentido="maior" mes={mesChave} mesRef={ate} anteriorAno={temAnt ? sa.resultado[ate] : null} margem={margem} serie={miniatura(sr.resultado)} parcial={emAndamento} onAbrir={onAbrir && (() => onAbrir("ro", null))} />
        {adm && <IndicadorCartao titulo="Custo ADM" cor={SERIE.adm} resumo={adm} sentido="menor" mes={mesChave} mesRef={ate} anteriorAno={temAnt ? realAnt.empresa.custoAdm[ate] : null} serie={miniatura(real.empresa.custoAdm)} nota={notaAdm} parcial={emAndamento} onAbrir={onAbrir && (() => onAbrir("adm", null))} />}
        {lucro && <IndicadorCartao titulo="Lucro" cor={SERIE.lucro} resumo={lucro} sentido="maior" mes={mesChave} mesRef={ate} anteriorAno={temAnt ? realAnt.empresa.lucro[ate] : null} serie={miniatura(real.empresa.lucro)} parcial={emAndamento} onAbrir={onAbrir && (() => onAbrir("lucro", null))} />}
      </div>

      {quadroArea && <ResultadoDaArea quadro={quadroArea} ano={ano} mesRef={ate} mesParcial={mesParcial} temDado={real.temDado} enderecoRO={enderecoRO} rateioLigado={rateioLigado} />}

      {aposCartoes}

      <Cartao
        titulo="Evolução no ano"
        subtitulo={`${modo === "mensal" ? "Valor de cada mês" : `Soma acumulada de janeiro a dezembro de ${ano}`}. ${regime.charAt(0).toUpperCase()}${regime.slice(1)}. Passe o mouse para ver os números de cada mês`}
        acao={<Segmentado<Modo> valor={modo} onMudar={setModo} opcoes={[{ id: "mensal", rotulo: "Mês a mês" }, { id: "acumulado", rotulo: "Acumulado no ano" }]} />}
      >
        <div className="grid grid-cols-1 gap-x-10 gap-y-7 min-[1160px]:grid-cols-2">
          <section aria-label="Faturamento">
            <h4 className="mb-2 text-[13px] font-semibold text-gray-800">Faturamento</h4>
            <GraficoSerie
              meses={meses} series={serieFaturamento} mesRef={ate} parcial={mesParcial} altura={300}
              referencia={modo === "mensal" && fat.media !== null ? { rotulo: "Média mensal", valor: fat.media } : null}
              anterior={anteriorFat} rotulo="Faturamento"
            />
          </section>
          <section aria-label={empresa ? "Resultado operacional e lucro" : "Resultado operacional"}>
            <h4 className="mb-2 text-[13px] font-semibold text-gray-800">{empresa ? "Resultado operacional e lucro" : "Resultado operacional"}</h4>
            <GraficoSerie
              meses={meses} series={serieResultado} mesRef={ate} parcial={mesParcial} altura={300}
              referencia={modo === "mensal" && ro.media !== null ? { rotulo: "Média mensal", valor: ro.media } : null}
              anterior={anteriorRo} rotulo={empresa ? "Resultado operacional e lucro" : "Resultado operacional"}
            />
          </section>
        </div>
      </Cartao>

      <div className="grid grid-cols-1 gap-5 min-[1160px]:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <Cartao
          titulo="Margem operacional" subtitulo={`Resultado operacional dividido pelo faturamento, mês a mês. A linha tracejada é a margem acumulada até ${abrevDoMes(mesChave)}. O mês em andamento fica de fora`}
          acao={onAbrir && <button type="button" onClick={() => onAbrir("margem", null)} title="Ver quem empurrou a margem" className="rounded-md px-2 py-1 text-[12.5px] font-medium text-brand-dark transition hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">Composição ›</button>}
        >
          <GraficoSerie
            meses={meses} series={[{ id: "margem", rotulo: "Margem operacional", cor: SERIE.margem, valores: margens, area: true }]} mesRef={ate} parcial={mesParcial} altura={280} formato="percentual"
            referencia={margem.acumulada !== null ? { rotulo: "Margem acumulada", valor: margem.acumulada } : null}
            anterior={margensAnt.some((v) => v !== null) ? { rotulo: `Margem em ${ano - 1}`, valores: margensAnt } : null}
            rotulo="Margem operacional"
          />
        </Cartao>
        <Cartao titulo={empresa ? "Da receita ao lucro" : "Da receita ao resultado operacional"} subtitulo={`Acumulado de janeiro a ${abrevDoMes(mesChave)}, na ${rotuloBase} · ${regime}. Os percentuais são sobre a ${rotuloBase}`}>
          <PonteExecutiva
            passos={passos} rotuloBase={rotuloBase}
            podeAbrir={onAbrir ? (id) => metricaDoPasso(id, passos) !== null : undefined}
            onAbrir={onAbrir ? (id) => { const m = metricaDoPasso(id, passos); if (m) onAbrir(m, null, true); } : undefined}
          />
        </Cartao>
      </div>

      <Cartao titulo="Mês a mês" subtitulo={`Números de ${ano}, ${regime}. O acumulado e a média mensal vão de janeiro até o mês de referência`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-gray-200 text-[11.5px] uppercase tracking-wide text-gray-500">
                <th className="px-2.5 py-2 text-left font-semibold">Mês</th>
                <th className="px-2.5 py-2 text-right font-semibold">Faturamento</th>
                <th className="px-2.5 py-2 text-right font-semibold">Resultado operacional</th>
                <th className="px-2.5 py-2 text-right font-semibold">Margem</th>
                {empresa && <th className="px-2.5 py-2 text-right font-semibold">Custo ADM</th>}
                {empresa && <th className="px-2.5 py-2 text-right font-semibold">Lucro</th>}
              </tr>
            </thead>
            <tbody>
              {meses.map((m, i) => {
                const tem = real.temDado[i];
                const tom = m === mesParcial ? "italic text-gray-500" : i === ate ? "bg-sky-50/70 font-medium text-gray-900" : "text-gray-700";
                return (
                  <tr key={m} className={`border-b border-gray-50 ${tom}`}>
                    <td className="whitespace-nowrap px-2.5 py-1.5 text-left">{abrevDoMes(m)}{m === mesParcial ? "*" : ""}</td>
                    <Dinheiro v={tem ? sr.faturamento[i] : null} onAbrir={onAbrir && (() => onAbrir("fat", i))} dica={`Faturamento de ${abrevDoMes(m)}: ver de onde vem`} />
                    <Dinheiro v={tem ? sr.resultado[i] : null} onAbrir={onAbrir && (() => onAbrir("ro", i))} dica={`Resultado operacional de ${abrevDoMes(m)}: ver de onde vem`} />
                    <Pct v={tem ? margemDe(sr.resultado[i], sr.faturamento[i]) : null} onAbrir={onAbrir && (() => onAbrir("margem", i))} dica={`Margem de ${abrevDoMes(m)}: ver quem empurrou`} />
                    {empresa && <Dinheiro v={tem ? real.empresa.custoAdm[i] : null} onAbrir={onAbrir && (() => onAbrir("adm", i))} dica={`Custo ADM de ${abrevDoMes(m)}: ver de onde vem`} />}
                    {empresa && <Dinheiro v={tem ? real.empresa.lucro[i] : null} onAbrir={onAbrir && (() => onAbrir("lucro", i))} dica={`Lucro de ${abrevDoMes(m)}: ver de onde vem`} />}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-gray-200 bg-gray-50 font-semibold text-gray-900">
                <td className="whitespace-nowrap px-2.5 py-1.5 text-left">Acumulado até {abrevDoMes(mesChave)}</td>
                <Dinheiro v={fat.acumulado} onAbrir={onAbrir && (() => onAbrir("fat", null, true))} dica="Faturamento acumulado: ver de onde vem" />
                <Dinheiro v={ro.acumulado} onAbrir={onAbrir && (() => onAbrir("ro", null, true))} dica="Resultado operacional acumulado: ver de onde vem" />
                <Pct v={margem.acumulada} onAbrir={onAbrir && (() => onAbrir("margem", null, true))} dica="Margem acumulada: ver quem empurrou" />
                {adm && <Dinheiro v={adm.acumulado} onAbrir={onAbrir && (() => onAbrir("adm", null, true))} dica="Custo ADM acumulado: ver de onde vem" />}
                {lucro && <Dinheiro v={lucro.acumulado} onAbrir={onAbrir && (() => onAbrir("lucro", null, true))} dica="Lucro acumulado: ver de onde vem" />}
              </tr>
              <tr className="bg-gray-50 font-medium text-gray-600">
                <td className="whitespace-nowrap px-2.5 py-1.5 text-left">Média mensal</td>
                <Dinheiro v={fat.media} />
                <Dinheiro v={ro.media} />
                <Pct v={margemMedia} />
                {adm && <Dinheiro v={adm.media} />}
                {lucro && <Dinheiro v={lucro.media} />}
              </tr>
            </tfoot>
          </table>
        </div>
        {meses.includes(mesParcial) && <p className="mt-2 text-xs text-gray-500">* Mês em andamento: aparece nos gráficos e na tabela, mas fica fora do acumulado quando o mês de referência é um mês fechado.</p>}
      </Cartao>
    </div>
  );
}
