"use client";

// Rito de Gestao, aba "Resultado geral": os quatro numeros da diretoria (faturamento, resultado operacional, custo ADM e lucro) em cartoes com a curva dos 12 meses; numa segunda fileira, do que
// eles se fazem (custos, impostos e custo de pessoal, da empresa inteira, com a divisao dentro do cartao); "Como o lucro fecha", a conta feita na tela com a prova de que bate ao centavo; a curva
// mes a mes (ou acumulada) das tres series juntas, a margem, a ponte da receita ao lucro e a tabela mes a mes. Por area ou por cliente ficam faturamento, resultado operacional, margem e o que sai
// dos contratos (o custo ADM e o lucro sao da empresa). Nada e' digitado: sao os numeros do Resultado Operacional.

import { useState, type ReactNode } from "react";
import { Cartao } from "@/components/custos/ui";
import { mesLongo, moeda, moedaCompacta, percentual } from "@/lib/custos/formato";
import { margemDe } from "@/lib/resultado/calculo";
import type { QuadroDaArea } from "@/lib/rito/areaAdm";
import { mesesDoAno, resumirMargem, resumirNumero, type AreaDoRito, type RealizadoDoAno } from "@/lib/rito/calculos";
import type { PartesDoAno } from "@/lib/rito/partes";
import { metricaDoPasso, type PassoDaPonte } from "@/lib/rito/ponte";
import { ID_CLT, ID_PJ, type MetricaId } from "@/lib/rito/variacao";
import ContaQueFecha, { type ColunaDaConta, type ContaDoPeriodo } from "./ContaQueFecha";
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
// As cores dos cartoes da segunda fileira sao as mesmas dos passos da ponte "da receita ao lucro" (cada coisa tem a sua cor nas duas telas)
const COR_CUSTOS = "#eb6834";
const COR_IMPOSTOS = "#c0507a";
const COR_PESSOAL = "#2a78d6";

export default function PainelGeral({ ano, mesRef, mesParcial, area, recorte, real, realAnt, passos, partes = null, partesAnt = null, rotuloBase, regime, notaAdm, quadroArea = null, enderecoRO, rateioLigado = false, onAbrir, aposCartoes }: {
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
  /** Custos, impostos e pessoal mes a mes (a empresa inteira, ou so' os contratos da area ou do cliente) e os do ano anterior: a segunda fileira de cartoes e a conta que fecha. */
  partes?: PartesDoAno | null;
  partesAnt?: PartesDoAno | null;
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

  // A segunda fileira: do que o faturamento se faz de resultado e de lucro. Custos, impostos e pessoal da empresa inteira (contratos e nucleos ADM somados) ou, numa area ou cliente, so' dos
  // contratos dela. Sem acesso ao pessoal (ou "antes do pessoal") o cartao de pessoal some e a conta segue sem ele; sem a linha de impostos eles ficam dentro dos custos.
  const custos = partes ? resumirNumero(partes.custos.total, real.temDado, ate) : null;
  const impostos = partes?.impostos ? resumirNumero(partes.impostos.total, real.temDado, ate) : null;
  const pessoal = partes?.pessoal ? resumirNumero(partes.pessoal.total, real.temDado, ate) : null;
  const doAnoAnterior = (v: ReadonlyArray<number> | undefined): number | null => (temAnt && v ? v[ate] ?? null : null);
  const daPartida = (v: ReadonlyArray<number> | undefined): number => v?.[ate] ?? 0;
  // cada parte de um cartao abre o demonstrativo dela: a gaveta do numero, ja com a linha aberta (`parte`) quando ela tem o que abrir
  const abrirParte = (metrica: MetricaId, parte: string | null = null): (() => void) | undefined => (onAbrir ? () => onAbrir(metrica, null, false, parte) : undefined);
  const nCartoes2 = (custos ? 1 : 0) + (impostos ? 1 : 0) + (pessoal ? 1 : 0);
  // com 1 ou 3 cartoes na fileira o ultimo ocupa a largura toda onde a grade tem 2 colunas (nunca sobra um cartao sozinho de lado); com 3 colunas (a partir de ~1180 px, cada cartao com ~280 px) cada um tem o seu lugar
  const ultimo = pessoal ? "pessoal" : impostos ? "impostos" : "custos";
  const larguraDe = (id: string): string => (nCartoes2 % 2 === 1 && id === ultimo ? (nCartoes2 === 3 ? "min-[760px]:col-span-2 min-[1180px]:col-span-1" : "min-[760px]:col-span-2") : "");
  // o faturamento: notas fiscais + notas de debito + o medido ainda sem nota (a receita bruta); na receita liquida, menos as retencoes (so' as notas fiscais tem retencao). Sem a abertura da API, so' a receita bruta e as retencoes
  const comp = partes?.composicaoDaReceita ?? null;
  const partesDaReceita = partes
    ? [
      ...(comp
        ? [{ rotulo: "Notas fiscais", valor: daPartida(comp.notasFiscais), abrir: abrirParte("fat", "nf") }, { rotulo: "Notas de débito", valor: daPartida(comp.notasDeDebito), abrir: abrirParte("fat", "nd") }, { rotulo: "Medido ainda sem nota", valor: daPartida(comp.semNota), abrir: abrirParte("fat", "sem-nota") }]
        : partes.liquida ? [{ rotulo: "Receita bruta", valor: daPartida(partes.receitaBruta), abrir: abrirParte("fat") }] : []),
      ...(partes.liquida ? [{ rotulo: "(−) Retenções", valor: daPartida(partes.retencoes), abrir: abrirParte("fat", comp ? "retencoes" : null), dica: "O que o cliente retém ao pagar a nota fiscal. Clique para ver por contrato" }] : []),
    ]
    : undefined;
  const notaDoFaturamento = partes
    ? partes.liquida
      ? "Notas fiscais + notas de débito + o medido ainda sem nota, menos as retenções. Só as notas fiscais têm retenção; a nota de débito faz parte do faturamento."
      : "Notas fiscais + notas de débito + o medido ainda sem nota. A nota de débito faz parte do faturamento; as retenções não saem daqui: entram em Impostos."
    : undefined;
  const notaDoRo = partes
    ? partes.liquida
      ? "Faturamento − custos − impostos − pessoal, só dos contratos. Começa na receita líquida."
      : "Faturamento − custos − impostos − pessoal, só dos contratos. Os impostos já levam as retenções: o resultado é o mesmo da receita líquida."
    : undefined;
  // os impostos: na receita bruta as retencoes das notas entram aqui (e o resultado nao muda); na liquida elas ja sairam do faturamento
  const retidosDoMes = daPartida(partes?.retidos?.total);
  const partesDosImpostos = partes?.impostos
    ? partes.retidos
      ? [
        { rotulo: "Retenções nas notas", valor: retidosDoMes, abrir: abrirParte("impostosTotal", "retidos"), dica: "O que o cliente retém ao pagar a nota fiscal (como PIS, COFINS, CSLL, IRRF e ISS). Clique para ver por contrato" },
        { rotulo: "Dos contratos", valor: arred(daPartida(partes.impostos.contratos) - daPartida(partes.retidos.contratos)), abrir: abrirParte("impostosTotal", "contratos") },
        ...(empresa ? [{ rotulo: "Da empresa (ADM)", valor: arred(daPartida(partes.impostos.adm) - daPartida(partes.retidos.adm)), abrir: abrirParte("impostosTotal", "empresa") }] : []),
      ]
      : empresa ? [{ rotulo: "Dos contratos", valor: daPartida(partes.impostos.contratos), abrir: abrirParte("impostosTotal", "contratos") }, { rotulo: "Da empresa (ADM)", valor: daPartida(partes.impostos.adm), abrir: abrirParte("impostosTotal", "empresa") }] : undefined
    : undefined;
  const retencaoForaDosImpostos = !!partes?.impostos && !partes.retidos && partes.liquida && Math.abs(daPartida(partes.retencoes)) >= 0.005;
  const notaDosImpostos = partes?.impostos
    ? partes.retidos
      ? "Inclui as retenções das notas (o que o cliente retém ao pagar a nota fiscal), que na receita líquida já saem direto do faturamento."
      : retencaoForaDosImpostos ? `As retenções das notas (${moeda(daPartida(partes?.retencoes))} no mês) já saíram do faturamento: não estão aqui.` : undefined
    : undefined;
  const impostoDoAdm = daPartida(partes?.impostos?.adm);
  const partesDoAdm = partes && Math.abs(impostoDoAdm) >= 0.005 ? [{ rotulo: partes.pessoal ? "Custos e pessoal dos núcleos" : "Custos dos núcleos", valor: arred(daPartida(partes.custos.adm) + daPartida(partes.pessoal?.adm)), abrir: abrirParte("adm") }, { rotulo: "Impostos da empresa", valor: impostoDoAdm, abrir: abrirParte("adm") }] : undefined;
  const partesDoLucro = lucro && adm ? [{ rotulo: "Resultado operacional", valor: ro.mes, abrir: abrirParte("ro") }, { rotulo: "(−) Custo ADM", valor: adm.mes, abrir: abrirParte("adm") }] : undefined;
  // o resultado operacional e' o dos contratos: o faturamento menos o que sai deles (custos, impostos e pessoal), as mesmas contas dos cartoes de baixo, so' a parte dos contratos
  const partesDoRo = partes && custos
    ? [
      { rotulo: "Faturamento", valor: fat.mes, abrir: abrirParte("fat") },
      { rotulo: "(−) Custos", valor: daPartida(partes.custos.contratos) },
      ...(partes.impostos ? [{ rotulo: "(−) Impostos", valor: daPartida(partes.impostos.contratos), abrir: abrirParte("impostos") }] : []),
      ...(partes.pessoal ? [{ rotulo: "(−) Pessoal", valor: daPartida(partes.pessoal.contratos), abrir: abrirParte("pessoal") }] : []),
    ]
    : undefined;
  const partesDeOnde = (p: { contratos: ReadonlyArray<number>; adm: ReadonlyArray<number> } | null | undefined, metrica: MetricaId, ids: [string | null, string | null]) => (empresa && p ? [{ rotulo: "Nos contratos", valor: daPartida(p.contratos), abrir: abrirParte(metrica, ids[0]) }, { rotulo: "No ADM", valor: daPartida(p.adm), abrir: abrirParte(metrica, ids[1]) }] : undefined);

  // "Como o lucro fecha": a conta dos cartoes, no mes e no acumulado. O resultado de cada linha e' o do cartao (nao e' recalculado): se nao fechar, a tela mostra a diferenca.
  const rotuloDoMes = mesLongo(mesChave).replace(/^./, (c) => c.toUpperCase());
  const contas: ContaDoPeriodo[] = [];
  if (custos) {
    const colunas: ColunaDaConta[] = [
      { id: "fat", rotulo: "Faturamento", metrica: "fat" },
      { id: "custos", rotulo: "Custos", metrica: "custos" },
      ...(impostos ? [{ id: "impostos", rotulo: "Impostos", metrica: "impostosTotal" as const }] : []),
      ...(pessoal ? [{ id: "pessoal", rotulo: "Pessoal", metrica: "pessoalTotal" as const }] : []),
    ];
    const valores = (k: "mes" | "acumulado"): number[] => [fat[k], custos[k], ...(impostos ? [impostos[k]] : []), ...(pessoal ? [pessoal[k]] : [])];
    const fim = empresa && lucro ? { cartao: lucro, coluna: { id: "lucro", rotulo: "Lucro", metrica: "lucro" as const } } : { cartao: ro, coluna: { id: "ro", rotulo: "Resultado operacional", metrica: "ro" as const } };
    contas.push({
      id: "receita-ao-resultado", titulo: fim.coluna.id === "lucro" ? "Do faturamento ao lucro" : "Do faturamento ao resultado operacional", colunas, resultado: fim.coluna,
      linhas: [
        { id: "mes", rotulo: rotuloDoMes, acumulado: false, valores: valores("mes"), resultado: fim.cartao.mes },
        { id: "acumulado", rotulo: `Acumulado até ${abrevDoMes(mesChave)}`, acumulado: true, valores: valores("acumulado"), resultado: fim.cartao.acumulado },
      ],
    });
  }
  if (empresa && adm && lucro) {
    contas.push({
      id: "duas-etapas", titulo: "Do resultado operacional ao lucro",
      colunas: [{ id: "ro", rotulo: "Resultado operacional", metrica: "ro" }, { id: "adm", rotulo: "Custo ADM", metrica: "adm" }],
      resultado: { id: "lucro", rotulo: "Lucro", metrica: "lucro" },
      linhas: [
        { id: "mes", rotulo: rotuloDoMes, acumulado: false, valores: [ro.mes, adm.mes], resultado: lucro.mes },
        { id: "acumulado", rotulo: `Acumulado até ${abrevDoMes(mesChave)}`, acumulado: true, valores: [ro.acumulado, adm.acumulado], resultado: lucro.acumulado },
      ],
    });
  }

  return (
    <div className="space-y-5">
      <div className={`grid grid-cols-1 gap-4 min-[760px]:grid-cols-2 ${empresa ? "min-[1360px]:grid-cols-4" : ""}`}>
        <IndicadorCartao titulo="Faturamento" legenda={partes ? (partes.liquida ? "receita líquida" : "receita bruta") : undefined} cor={SERIE.faturamento} resumo={fat} sentido="maior" mes={mesChave} mesRef={ate} anteriorAno={temAnt ? sa.faturamento[ate] : null} serie={miniatura(sr.faturamento)} partes={partesDaReceita} nota={notaDoFaturamento} parcial={emAndamento} onAbrir={onAbrir && (() => onAbrir("fat", null))} />
        <IndicadorCartao titulo="Resultado operacional" legenda="dos contratos" cor={SERIE.resultado} resumo={ro} sentido="maior" mes={mesChave} mesRef={ate} anteriorAno={temAnt ? sa.resultado[ate] : null} margem={margem} serie={miniatura(sr.resultado)} partes={partesDoRo} nota={notaDoRo} parcial={emAndamento} onAbrir={onAbrir && (() => onAbrir("ro", null))} />
        {adm && <IndicadorCartao titulo="Custo ADM" cor={SERIE.adm} resumo={adm} sentido="menor" mes={mesChave} mesRef={ate} anteriorAno={temAnt ? realAnt.empresa.custoAdm[ate] : null} serie={miniatura(real.empresa.custoAdm)} partes={partesDoAdm} nota={notaAdm} parcial={emAndamento} onAbrir={onAbrir && (() => onAbrir("adm", null))} />}
        {lucro && <IndicadorCartao titulo="Lucro" cor={SERIE.lucro} resumo={lucro} sentido="maior" mes={mesChave} mesRef={ate} anteriorAno={temAnt ? realAnt.empresa.lucro[ate] : null} serie={miniatura(real.empresa.lucro)} partes={partesDoLucro} parcial={emAndamento} onAbrir={onAbrir && (() => onAbrir("lucro", null))} />}
      </div>

      {partes && custos && (
        <div data-segunda-fileira className={`grid grid-cols-1 gap-4 min-[760px]:grid-cols-2 ${nCartoes2 === 3 ? "min-[1180px]:grid-cols-3" : ""}`}>
          <IndicadorCartao titulo="Custos" legenda="fornecedores e operação" cor={COR_CUSTOS} resumo={custos} sentido="menor" mes={mesChave} mesRef={ate} anteriorAno={doAnoAnterior(partesAnt?.custos.total)} serie={miniatura(partes.custos.total)} partes={partesDeOnde(partes.custos, "custos", [null, null])} parcial={emAndamento} className={larguraDe("custos")} onAbrir={onAbrir && (() => onAbrir("custos", null))} />
          {impostos && partes.impostos && (
            <IndicadorCartao titulo="Impostos" legenda={partes.retidos ? (empresa ? "retenções, contratos e empresa" : "retenções e contratos") : empresa ? "contratos e empresa" : "dos contratos"} cor={COR_IMPOSTOS} resumo={impostos} sentido="menor" mes={mesChave} mesRef={ate} anteriorAno={doAnoAnterior(partesAnt?.impostos?.total)} serie={miniatura(partes.impostos.total)} partes={partesDosImpostos} nota={notaDosImpostos} aoAbrirNota={retencaoForaDosImpostos ? abrirParte("impostosTotal", "retidos") : undefined} parcial={emAndamento} className={larguraDe("impostos")} onAbrir={onAbrir && (() => onAbrir("impostosTotal", null))} />
          )}
          {pessoal && partes.pessoal && (
            <IndicadorCartao titulo="Custo de pessoal" legenda="CLT e PJ" cor={COR_PESSOAL} resumo={pessoal} sentido="menor" mes={mesChave} mesRef={ate} anteriorAno={doAnoAnterior(partesAnt?.pessoal?.total)} serie={miniatura(partes.pessoal.total)} partes={partes.pessoal.clt && partes.pessoal.pj ? [{ rotulo: "CLT", valor: daPartida(partes.pessoal.clt), abrir: abrirParte("pessoalTotal", ID_CLT) }, { rotulo: "PJ da sede", valor: daPartida(partes.pessoal.pj), abrir: abrirParte("pessoalTotal", ID_PJ) }] : partesDeOnde(partes.pessoal, "pessoalTotal", ["contratos", "nucleos"])} parcial={emAndamento} className={larguraDe("pessoal")} onAbrir={onAbrir && (() => onAbrir("pessoalTotal", null))} />
          )}
        </div>
      )}

      {contas.length > 0 && <ContaQueFecha titulo={empresa ? "Como o lucro fecha" : "Como o resultado operacional fecha"} contas={contas} onAbrir={onAbrir} />}

      {quadroArea &&<ResultadoDaArea quadro={quadroArea} ano={ano} mesRef={ate} mesParcial={mesParcial} temDado={real.temDado} enderecoRO={enderecoRO} rateioLigado={rateioLigado} />}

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
            podeAbrir={onAbrir ? (id) => id === "retencoes" || metricaDoPasso(id, passos) !== null : undefined}
            onAbrir={onAbrir ? (id) => {
              // as retencoes (receita liquida) nao tem gaveta propria: abrem o faturamento, ja na linha delas
              if (id === "retencoes") { onAbrir("fat", null, true, passos.some((p) => p.id === "retencoes") && partes?.composicaoDaReceita ? "retencoes" : null); return; }
              const m = metricaDoPasso(id, passos);
              if (m) onAbrir(m, null, true);
            } : undefined}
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
