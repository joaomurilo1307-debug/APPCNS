"use client";

// Rito de Gestao: a gaveta "de onde vem este numero". Aberta ao clicar num cartao, num valor da tabela mes a mes ou num passo da ponte (?det=), mostra de que o numero e' feito (por contrato, por
// conta, por tipo de custo...) e o que mudou contra o mes anterior ou contra a media do ano. Os valores sao os do Senior, nos mesmos criterios da tela; cada lista fecha ao centavo com o numero.

import { useEffect, useMemo, useRef, useState } from "react";
import type { ContratoCusto, TipoCusto } from "@/lib/custos/agregacao";
import { mesLongo, moeda, percentual } from "@/lib/custos/formato";
import type { LinhaDoResultado, Opcoes } from "@/lib/resultado/calculo";
import { textoDoPeriodo } from "@/lib/rito/calculos";
import { ID_IMPOSTOS, ID_PESSOAL, altasEQuedas, centrosDaConta, contasDoEscopo, detalheDaComposicao, explicar, listaPorConta, periodoAcumulado, periodoDoMes, porImpacto, porValor, type Comparador, type ItemDeVariacao, type LinhaDoQuadro, type MetricaId } from "@/lib/rito/variacao";
import { Aviso, Segmentado, abrevDoMes } from "./ui";
import { LinhaDeVariacao, PilulaDeVariacao, corDoDelta, deltaTexto, rotuloDaBase, setaDoDelta } from "./variacoes-ui";

export const TITULO_DA_METRICA: Record<MetricaId, string> = {
  fat: "Faturamento", ro: "Resultado operacional", adm: "Custo ADM", lucro: "Lucro", custo: "Custo total", margem: "Margem operacional", pessoal: "Custo de pessoal dos contratos", impostos: "Impostos dos contratos",
  custos: "Custos de fornecedores e da operação", impostosTotal: "Impostos (contratos e empresa)", pessoalTotal: "Custo de pessoal",
};
const COMO: Record<MetricaId, string> = {
  fat: "Receita dos contratos no mês (líquida das retenções ou bruta, conforme o filtro), a mesma da tela Receita e Medição.",
  ro: "Faturamento menos os custos, os impostos e o pessoal dos contratos, antes do custo ADM. Os impostos dos contratos são o PIS e a COFINS da empresa divididos pela receita, como no Resultado Operacional.",
  adm: "Custos, pessoal e impostos da empresa nos centros administrativos (IRPJ, CSLL, IPTU e taxas). Com o rateio ADM ligado, o pessoal dos núcleos ADM vai para os contratos e aqui fica o que sobrou nos núcleos.",
  lucro: "Resultado operacional dos contratos menos o custo ADM. É o resultado de todos os centros somados, já com os impostos pagos descontados, e fecha com o total da empresa no Resultado Operacional.",
  custo: "Tudo o que sai do resultado nos centros desta visão: custos de fornecedores e da operação, impostos da empresa e custo de pessoal.",
  margem: "Resultado operacional dividido pelo faturamento. A variação é repartida entre os contratos: cada um empurra a margem pelo quanto o resultado dele ficou acima ou abaixo do que a margem da comparação daria sobre o faturamento dele, dividido pelo faturamento do período.",
  pessoal: "Folha CLT (com encargos, provisões e pró-labore) e PJ da sede lançados pelo DP, nos contratos. Inclui o timesheet, que leva o custo de cada pessoa para os contratos em que as horas foram aprovadas, e o rateio ADM, que divide o custo dos núcleos administrativos entre os contratos. CLT e PJ somam o pessoal, ao centavo.",
  impostos: "PIS e COFINS que a empresa paga (contas 165 e 168 do Senior), divididos entre os contratos pela receita bruta de cada mês: quem fatura mais leva mais. Os demais impostos da empresa (IRPJ, CSLL, IPTU, ITR, parcelamentos, taxas e IR dos sócios) ficam no ADM Financeiro e entram no Custo ADM. As retenções das notas já saem da receita e não contam duas vezes.",
  custos: "Custo realizado no Senior, pago a fornecedores e à operação, nos contratos e nos núcleos administrativos, sem os impostos e sem o pessoal (que têm cartão próprio). Segue o critério escolhido: data de pagamento ou competência.",
  impostosTotal: "Tudo o que a empresa paga de imposto por conta própria: o PIS e a COFINS (contas 165 e 168 do Senior), divididos entre os contratos pela receita bruta de cada mês, mais IRPJ, CSLL, IPTU, ITR, parcelamentos, taxas e IR dos sócios, que ficam no ADM Financeiro. As retenções das notas já saem da receita e não contam duas vezes.",
  pessoalTotal: "Folha CLT (com encargos, provisões e pró-labore) e PJ da sede lançados pelo DP, nos contratos e nos núcleos administrativos. O timesheet e o rateio ADM só mudam o custo de lugar: somando todos os centros dão zero, então o total da empresa não muda. CLT e PJ somam o pessoal, ao centavo.",
};
const COMO_IMPOSTOS_LANCADOS = "Cada imposto está onde o Senior o lançou, sem dividir entre os contratos: aqui ficam os lançados nos próprios contratos e, no Custo ADM, os lançados nos núcleos administrativos. As retenções das notas já saem da receita e não contam duas vezes.";
const COMO_IMPOSTOS_TOTAL_LANCADOS = "Cada imposto está onde o Senior o lançou, sem dividir entre os contratos: o total soma os lançados nos próprios contratos e nos núcleos administrativos. As retenções das notas já saem da receita e não contam duas vezes.";
/** Com os impostos "onde foram lancados" o PIS e a COFINS nao sao divididos: os textos que falam deles mudam. */
const textoDoComo = (m: MetricaId, nosContratos: boolean): string => {
  if (nosContratos) return COMO[m];
  if (m === "impostos") return COMO_IMPOSTOS_LANCADOS;
  if (m === "impostosTotal") return COMO_IMPOSTOS_TOTAL_LANCADOS;
  if (m === "ro") return "Faturamento menos os custos, os impostos lançados nos próprios contratos e o pessoal dos contratos, antes do custo ADM.";
  if (m === "adm") return "Custos, pessoal e impostos lançados nos centros administrativos, incluindo o PIS e a COFINS, que aqui não são divididos entre os contratos. Com o rateio ADM ligado, o pessoal dos núcleos ADM vai para os contratos e aqui fica o que sobrou nos núcleos.";
  return COMO[m];
};
const FRASE_ANTIGA_DAS_RETENCOES = " As retenções das notas já saem da receita e não contam duas vezes.";
const RETENCOES_EM_IMPOSTOS = "Na receita bruta, as retenções das notas (o que o cliente retém ao pagar a nota fiscal) entram em Impostos, e o resultado fica igual ao da receita líquida.";
/** Na receita bruta as retencoes das notas estao dentro dos impostos: o texto de "como e' calculado" diz isso (e deixa de dizer que elas saem da receita). */
const comoSeCalcula = (m: MetricaId, nosContratos: boolean, retencoesEmImpostos = false): string => {
  const t = textoDoComo(m, nosContratos);
  if (!retencoesEmImpostos) return t;
  if (m === "impostos" || m === "impostosTotal") return t.includes(FRASE_ANTIGA_DAS_RETENCOES) ? t.replace(FRASE_ANTIGA_DAS_RETENCOES, ` ${RETENCOES_EM_IMPOSTOS}`) : `${t} ${RETENCOES_EM_IMPOSTOS}`;
  if (m === "ro" || m === "lucro" || m === "margem" || m === "custo") return `${t} ${RETENCOES_EM_IMPOSTOS}`;
  return t;
};
const SEM_ABERTOS: ReadonlySet<string> = new Set<string>();
const LIMITE = 8;
const LIMITE_DO_DETALHE = 6;

const pontosPercentuais = (v: number): string => `${v > 0 ? "+" : ""}${(v * 100).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} p.p.`;

/** O fechamento de um detalhe aberto: todas as partes (tambem as que a lista nao mostra) somam o valor da linha que abriu, ao centavo. */
function FechamentoDoDetalhe({ linha, partes, mostradas, modo }: { linha: ItemDeVariacao; partes: ReadonlyArray<ItemDeVariacao>; mostradas: ReadonlyArray<ItemDeVariacao>; modo: "mudou" | "feito" }) {
  const valorDe = (x: ItemDeVariacao): number => (modo === "mudou" ? x.delta ?? 0 : x.atual);
  const cent = (v: number): number => Math.round(v * 100);
  const soma = partes.reduce((s, x) => s + cent(valorDe(x)), 0);
  const ocultas = partes.filter((x) => !mostradas.includes(x));
  const somaOcultas = ocultas.reduce((s, x) => s + cent(valorDe(x)), 0);
  const alvo = cent(valorDe(linha));
  const fecha = soma === alvo;
  const quais = partes.length === 1 ? (modo === "mudou" ? "a variação" : "a parte") : `as ${partes.length} ${modo === "mudou" ? "variações" : "partes"}`;
  return (
    <div data-fecha-detalhe={fecha ? "sim" : "nao"} className="mt-1 space-y-0.5 border-t border-gray-200 py-2 text-[12px] leading-snug">
      {ocultas.length > 0 && <p className="text-gray-600">Mostrando as {mostradas.length} maiores de {partes.length}: {ocultas.length === 1 ? "a outra soma" : `as outras ${ocultas.length} somam`} <b className="tabular-nums">{moeda(somaOcultas / 100)}</b>.</p>}
      {fecha
        ? <p className="text-emerald-800">✓ Somando {quais}: <b className="tabular-nums">{moeda(soma / 100)}</b>, igual {modo === "mudou" ? "à variação" : "ao valor"} desta linha.</p>
        : <p className="font-medium text-red-700">Somando {quais}: {moeda(soma / 100)}; esta linha vale {moeda(alvo / 100)} (diferença de {moeda((soma - alvo) / 100)}).</p>}
    </div>
  );
}

export type PropsDaGavetaDeComposicao = {
  metrica: MetricaId;
  /** Mes de referencia da gaveta (aaaa-mm) e o periodo: so' o mes ou o acumulado de janeiro ate ele. */
  mesChave: string;
  periodo: "mes" | "acumulado";
  /** Os 12 meses do ano (aaaa-mm) e quais tem dado: para andar de um mes para o outro. */
  mesesDoAno: ReadonlyArray<string>;
  temDado: ReadonlyArray<boolean>;
  contratos: ReadonlyArray<LinhaDoResultado>;
  adm: ReadonlyArray<LinhaDoResultado> | null;
  custos: ReadonlyArray<ContratoCusto>;
  meses: ReadonlyArray<string>;
  tipo: TipoCusto;
  opcoes: Opcoes;
  mesParcial: string;
  /** "custos por data de pagamento" ou "custos por competência". */
  regime: string;
  rotuloBase: string;
  enderecoRO?: string;
  /** PIS e COFINS divididos entre os contratos (padrao) ou cada imposto onde foi lancado: so' muda o texto dos impostos. */
  impostosNosContratos?: boolean;
  /** A linha do quadro (ou do primeiro detalhe) que a gaveta ja abre aberta: o clique numa parte do cartao ou do passo da ponte (?detp=). */
  parte?: string | null;
  /** So' contrato abre a gaveta do contrato (o ADM nao tem). */
  podeAbrir: (codccu: string) => boolean;
  onAbrirContrato: (codccu: string) => void;
  onMes: (mesChave: string) => void;
  onPeriodo: (p: "mes" | "acumulado") => void;
  onFechar: () => void;
};

export default function GavetaDeComposicao(p: PropsDaGavetaDeComposicao) {
  const { metrica, mesChave, periodo, mesesDoAno, temDado, contratos, adm, custos, meses, tipo, opcoes, mesParcial } = p;
  const [comparador, setComparador] = useState<Comparador>("anterior");
  const [dimId, setDimId] = useState<string | null>(null);
  const [visao, setVisao] = useState<"mudou" | "feito">("mudou");
  const [todos, setTodos] = useState(false);
  const [todosDaMargem, setTodosDaMargem] = useState(false);
  // as linhas abertas valem para o contexto em que foram abertas (metrica, mes, periodo, dimensao, comparador, visao): mudou o contexto, fecham; a gaveta pode nascer com uma delas aberta (`parte`)
  const chaveDoContexto = `${metrica}|${mesChave}|${periodo}|${dimId ?? ""}|${comparador}|${visao}`;
  const [linhasAbertas, setLinhasAbertas] = useState<{ chave: string; ids: ReadonlySet<string> }>(() => ({ chave: chaveDoContexto, ids: p.parte ? new Set([`q:${p.parte}`, p.parte]) : SEM_ABERTOS }));
  const abertos: ReadonlySet<string> = linhasAbertas.chave === chaveDoContexto ? linhasAbertas.ids : SEM_ABERTOS;
  const fechar = useRef<HTMLButtonElement | null>(null);

  // Esc fecha a gaveta, como nas outras (com outro dialogo por cima, o Esc e' dele). O foco vai para o botao de fechar ao abrir.
  const { onFechar } = p;
  useEffect(() => { fechar.current?.focus(); }, []);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && document.querySelectorAll('[role="dialog"]').length <= 1) onFechar();
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [onFechar]);
  useEffect(() => { setTodos(false); setTodosDaMargem(false); }, [metrica, mesChave, periodo, dimId, comparador, visao]);

  const acumulado = periodo === "acumulado";
  const per = useMemo(() => (acumulado ? periodoAcumulado(meses, mesChave) : periodoDoMes(meses, mesChave, comparador, mesParcial)), [acumulado, meses, mesChave, comparador, mesParcial]);
  const { impostosNosContratos } = p;
  const expl = useMemo(() => (per ? explicar({ metrica, contratos, adm, custos, meses, tipo, opcoes, periodo: per, impostosNosContratos }) : null), [per, metrica, contratos, adm, custos, meses, tipo, opcoes, impostosNosContratos]);
  const contas = useMemo(() => {
    if (!per || (metrica !== "adm" && metrica !== "custo" && metrica !== "custos")) return [];
    const todas = contasDoEscopo(metrica === "adm" ? adm ?? [] : [...contratos, ...(adm ?? [])], custos, meses, tipo, opcoes, per);
    // "Custos" nao tem os impostos nem o pessoal: eles tem cartao proprio e as linhas deles ficam fora das listas por tipo e por conta
    return metrica === "custos" ? todas.filter((c) => c.grupoCodigo !== ID_IMPOSTOS && c.grupoCodigo !== ID_PESSOAL) : todas;
  }, [per, metrica, contratos, adm, custos, meses, tipo, opcoes]);

  const dim = expl?.dimensoes.find((d) => d.id === dimId) ?? expl?.dimensoes[0] ?? null;
  const temBase = !!per?.base;
  const modo: "mudou" | "feito" = temBase ? visao : "feito";
  const itens = useMemo(() => {
    if (!dim) return [];
    return modo === "mudou" ? porImpacto(dim.lista.itens.filter((x) => x.delta !== null && Math.abs(x.delta) >= 0.005)) : porValor(dim.lista.itens);
  }, [dim, modo]);
  const mostrados = todos ? itens : itens.slice(0, LIMITE);
  const escala = Math.max(0, ...itens.map((x) => Math.abs(modo === "mudou" ? x.delta ?? 0 : x.atual)));

  const titulo = TITULO_DA_METRICA[metrica];
  const indiceDoMes = mesesDoAno.indexOf(mesChave);
  const anterior = temDado.slice(0, Math.max(indiceDoMes, 0)).lastIndexOf(true);
  const seguinte = temDado.findIndex((t, i) => i > indiceDoMes && t);
  const mesRotulo = acumulado ? textoDoPeriodo(Math.max(indiceDoMes, 0), mesLongo(mesChave)) : mesLongo(mesChave);
  const base = per ? rotuloDaBase(per, meses) : null;
  const sentido = expl?.sentido ?? "maior";
  const emAndamento = mesChave === mesParcial;

  // O que ha dentro de uma linha: os contratos de uma conta, as contas de um tipo de custo e, no pessoal e na "receita ao resultado", o CLT e o PJ, de onde vem e quais contratos
  const detalhe = (item: ItemDeVariacao): { rotulo: string; itens: ItemDeVariacao[] } | null => {
    if (!per || !dim) return null;
    if (dim.id === "conta") return { rotulo: "Contratos", itens: centrosDaConta(contas, item.id).itens };
    if (dim.id === "tipo") return { rotulo: "Contas", itens: listaPorConta(contas.filter((c) => `grupo:${c.grupoCodigo}` === item.id)).itens };
    return detalheDaComposicao({ metrica, dimId: dim.id, itemId: item.id, contratos, adm, periodo: per, opcoes, impostosNosContratos });
  };
  const alternar = (id: string) => setLinhasAbertas((s) => { const n = new Set<string>(s.chave === chaveDoContexto ? s.ids : SEM_ABERTOS); if (n.has(id)) n.delete(id); else n.add(id); return { chave: chaveDoContexto, ids: n }; });

  const lista = (xs: ReadonlyArray<ItemDeVariacao>, sent: "maior" | "menor", m: "mudou" | "feito", esc: number, totalAtual: number | null, aninhada: boolean, marca?: string) => (
    <ul className={aninhada ? "" : "divide-y-0"} data-dimensao={marca ?? dim?.id}>
      {xs.map((it) => {
        const aberto = !aninhada ? detalhe(it) : null;
        const filhos = aberto ? aberto.itens : null;
        const ordenados = filhos ? (m === "mudou" ? porImpacto(filhos.filter((x) => x.delta !== null && Math.abs(x.delta) >= 0.005)) : porValor(filhos)).slice(0, LIMITE_DO_DETALHE) : [];
        const escFilhos = Math.max(0, ...ordenados.map((x) => Math.abs(m === "mudou" ? x.delta ?? 0 : x.atual)));
        // todas as partes que o detalhe conta (a lista mostra so' as maiores): o fechamento embaixo prova que elas somam o valor da linha
        const partesDoDetalhe = filhos ? (m === "mudou" ? filhos.filter((x) => x.delta !== null && Math.abs(x.delta) >= 0.005) : filhos) : [];
        return (
          <LinhaDeVariacao
            key={it.id} item={it} modo={m} sentido={sent} escala={esc} total={totalAtual}
            aoAbrir={it.codccu && p.podeAbrir(it.codccu) ? () => p.onAbrirContrato(it.codccu as string) : undefined} tituloAbrir={`${it.rotulo} · abrir o contrato`}
            aoAlternar={filhos && filhos.length > 0 ? () => alternar(it.id) : undefined} rotuloAlternar={aberto?.rotulo} expandido={abertos.has(it.id)}
            filhos={filhos && ordenados.length > 0 ? <>{lista(ordenados, sent, m, escFilhos, null, true)}<FechamentoDoDetalhe linha={it} partes={partesDoDetalhe} mostradas={ordenados} modo={m} /></> : filhos ? <p className="py-2 text-[12.5px] text-gray-500">Nada a detalhar neste período.</p> : undefined}
          />
        );
      })}
    </ul>
  );

  const maisAltas = dim && dim.id !== "natureza" && modo === "mudou" ? altasEQuedas(dim.lista.itens) : null;
  const verbo = sentido === "menor" ? { alta: "Mais aumentou", queda: "Mais reduziu" } : { alta: "Mais subiu", queda: "Mais caiu" };
  // A soma das partes tem que dar o numero da tela; na margem (uma razao) a lista em reais fecha com o resultado operacional, que e' o numerador dela
  const ehMargem = expl?.formato === "percentual";
  const referencia = !expl ? null : ehMargem ? expl.margem?.resultado.atual ?? null : expl.atual;
  const diferenca = dim && referencia !== null ? Math.round((dim.lista.total.atual - referencia) * 100) / 100 : 0;
  const alvo = ehMargem ? "o resultado operacional" : "o número da tela";

  // O quadro "de que e' feito" / "onde esta": cada linha abre, centro a centro (contratos ou nucleos ADM), e o que abre soma o valor da linha ao centavo. No faturamento e nos impostos ele vem
  // primeiro (e' a resposta a "de que e' feito"); no pessoal fica depois das listas.
  const quadro = expl?.quadro ?? null;
  const quadroPrimeiro = metrica === "fat" || metrica === "impostos" || metrica === "impostosTotal";
  const conteudoDoQuadro = (l: LinhaDoQuadro) => {
    const filhos = l.detalhe?.itens ?? [];
    const relevantes = modo === "mudou" ? filhos.filter((x) => x.delta !== null && Math.abs(x.delta) >= 0.005) : filhos;
    const ordenados = (modo === "mudou" ? porImpacto(relevantes) : porValor(relevantes)).slice(0, LIMITE_DO_DETALHE);
    if (ordenados.length === 0) return <p className="py-2 text-[12.5px] text-gray-500">Nada a detalhar neste período.</p>;
    const esc = Math.max(0, ...ordenados.map((x) => Math.abs(modo === "mudou" ? x.delta ?? 0 : x.atual)));
    const daLinha: ItemDeVariacao = { id: l.id, rotulo: l.rotulo, sub: l.sub, codccu: null, atual: l.atual, base: l.base, delta: l.base === null ? null : Math.round((l.atual - l.base) * 100) / 100, pct: null };
    return <>{lista(ordenados, sentido, modo, esc, null, true, "quadro-detalhe")}<FechamentoDoDetalhe linha={daLinha} partes={relevantes} mostradas={ordenados} modo={modo} /></>;
  };
  const secaoDoQuadro = quadro ? (
    <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-soft" aria-label={quadro.titulo} data-quadro={metrica}>
      <h3 className="text-[14px] font-semibold text-gray-900">{quadro.titulo}</h3>
      <ul className="mt-2" data-dimensao="quadro">
        {quadro.linhas.map((l) => {
          const idAberto = `q:${l.id}`;
          const aberta = abertos.has(idAberto);
          return (
            <li key={l.id} data-item={l.id} className="border-b border-gray-100 py-2.5 last:border-b-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[13.5px] font-medium text-gray-900">{l.rotulo}{l.esteNumero && <span className="ml-2 rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand-dark">este número</span>}</p>
                  {l.sub && <p className="text-[12px] text-gray-500">{l.sub}</p>}
                  {l.partes.length > 0 && <p className="text-[12px] tabular-nums text-gray-500">{l.partes.map((x) => `${x.rotulo} ${moeda(x.valor)}`).join(" · ")}</p>}
                </div>
                <div className="shrink-0 text-right">
                  <p className="whitespace-nowrap text-[13.5px] font-semibold tabular-nums text-gray-900" data-valor={l.atual}>{moeda(l.atual)}</p>
                  {l.pct !== null && <p className="whitespace-nowrap text-[12px] tabular-nums text-gray-500">{percentual(l.pct, 1)} da receita bruta</p>}
                  {l.base !== null && Math.abs(l.atual - l.base) >= 0.005 && <p className={`whitespace-nowrap text-[12px] tabular-nums ${corDoDelta(l.atual - l.base, sentido)}`}>{setaDoDelta(l.atual - l.base)} {deltaTexto(l.atual - l.base)}</p>}
                </div>
              </div>
              {l.detalhe && (
                <div className="mt-1.5">
                  <button type="button" onClick={() => alternar(idAberto)} aria-expanded={aberta} className="rounded-md px-1.5 py-0.5 text-[11.5px] font-medium text-brand-dark hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
                    {aberta ? "Fechar" : l.detalhe.rotulo}
                  </button>
                </div>
              )}
              {l.detalhe && aberta && <div className="mt-2 rounded-lg bg-gray-50 px-3 py-1">{conteudoDoQuadro(l)}</div>}
            </li>
          );
        })}
      </ul>
      <div className="flex items-start justify-between gap-3 border-t border-gray-200 pt-3" data-item="total">
        <div className="min-w-0">
          <p className="text-[13.5px] font-semibold text-gray-900">{quadro.total.rotulo}{quadro.total.esteNumero && <span className="ml-2 rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand-dark">este número</span>}</p>
          {quadro.total.sub && <p className="text-[12px] text-gray-500">{quadro.total.sub}</p>}
          {quadro.total.partes.length > 0 && <p className="text-[12px] tabular-nums text-gray-500">{quadro.total.partes.map((x) => `${x.rotulo} ${moeda(x.valor)}`).join(" · ")}</p>}
        </div>
        <div className="shrink-0 text-right">
          <p className="whitespace-nowrap text-[13.5px] font-semibold tabular-nums text-gray-900" data-valor={quadro.total.atual}>{moeda(quadro.total.atual)}</p>
          {quadro.total.pct !== null && <p className="whitespace-nowrap text-[12px] tabular-nums text-gray-500">{percentual(quadro.total.pct, 1)} da receita bruta</p>}
          {quadro.total.base !== null && Math.abs(quadro.total.atual - quadro.total.base) >= 0.005 && <p className={`whitespace-nowrap text-[12px] tabular-nums ${corDoDelta(quadro.total.atual - quadro.total.base, sentido)}`}>{setaDoDelta(quadro.total.atual - quadro.total.base)} {deltaTexto(quadro.total.atual - quadro.total.base)}</p>}
        </div>
      </div>
      {quadro.nota && <p className="mt-3 text-[12.5px] leading-relaxed text-gray-500">{quadro.nota}</p>}
    </section>
  ) : null;
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-gray-900/35 backdrop-blur-[1.5px]" onClick={p.onFechar}>
      <aside role="dialog" aria-modal="true" aria-label={`Composição de ${titulo}`} data-metrica={metrica} className="flex h-full w-full max-w-3xl flex-col bg-gray-50 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <header className="border-b border-gray-100 bg-white px-6 py-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">De onde vem este número</p>
              <h2 className="truncate text-xl font-semibold text-gray-900">{titulo}</h2>
            </div>
            <button ref={fechar} type="button" onClick={p.onFechar} aria-label="Fechar" className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">✕</button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Segmentado<"mes" | "acumulado"> rotulo="Período" valor={periodo} onMudar={p.onPeriodo} opcoes={[{ id: "mes", rotulo: "Só o mês" }, { id: "acumulado", rotulo: "Acumulado no ano" }]} />
            {!acumulado && (
              <div className="flex items-center gap-1" role="group" aria-label="Mês">
                <button type="button" disabled={anterior < 0} onClick={() => anterior >= 0 && p.onMes(mesesDoAno[anterior])} aria-label="Mês anterior" title={anterior >= 0 ? `Ir para ${mesLongo(mesesDoAno[anterior])}` : undefined} className="rounded-md border border-gray-200 bg-white px-2 py-1 text-[13px] text-gray-700 hover:bg-gray-50 disabled:opacity-40">‹ {anterior >= 0 ? abrevDoMes(mesesDoAno[anterior]) : ""}</button>
                <span className="px-2 text-[13px] font-semibold text-gray-800">{mesLongo(mesChave)}</span>
                <button type="button" disabled={seguinte < 0} onClick={() => seguinte >= 0 && p.onMes(mesesDoAno[seguinte])} aria-label="Próximo mês" title={seguinte >= 0 ? `Ir para ${mesLongo(mesesDoAno[seguinte])}` : undefined} className="rounded-md border border-gray-200 bg-white px-2 py-1 text-[13px] text-gray-700 hover:bg-gray-50 disabled:opacity-40">{seguinte >= 0 ? abrevDoMes(mesesDoAno[seguinte]) : ""} ›</button>
              </div>
            )}
          </div>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {!per || !expl ? (
            <Aviso tom="info">{!per ? `Ainda não há dados de ${mesLongo(mesChave)} para explicar.` : `${titulo} não existe nesta visão (faltam os centros que o compõem).`}</Aviso>
          ) : (
            <>
              <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-soft" aria-label="Resumo do número">
                <p className="text-[12px] font-medium text-gray-500">{acumulado ? `Acumulado de ${mesRotulo}` : `Em ${mesRotulo}`} · {p.regime}</p>
                <p className="mt-1 whitespace-nowrap text-[30px] font-semibold leading-none tracking-tight text-gray-900" data-valor={expl.atual ?? ""}>{expl.atual === null ? "–" : expl.formato === "percentual" ? percentual(expl.atual, 1) : moeda(expl.atual)}</p>
                {!acumulado && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {expl.formato === "percentual"
                      ? <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[12.5px] font-medium ${expl.delta === null ? "bg-gray-100 text-gray-500" : Math.abs(expl.delta) < 0.0005 ? "bg-gray-100 text-gray-600" : expl.delta > 0 ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`} data-delta={expl.delta ?? ""}>{expl.delta === null || base === null ? "sem base de comparação" : `${expl.delta > 0 ? "▲" : expl.delta < 0 ? "▼" : "="} ${pontosPercentuais(expl.delta)} contra ${base}`}</span>
                      : <PilulaDeVariacao delta={expl.delta} pct={expl.pct} sentido={sentido} rotulo={base ? `contra ${base}` : "sem comparação"} />}
                    <Segmentado<Comparador> valor={comparador} onMudar={setComparador} opcoes={[{ id: "anterior", rotulo: "Mês anterior" }, { id: "media", rotulo: "Média do ano" }]} />
                  </div>
                )}
                {!acumulado && per.semBase && <p className="mt-2 text-[12.5px] text-gray-500">{per.semBase}</p>}
                {!acumulado && expl.base !== null && expl.formato === "moeda" && <p className="mt-2 text-[12.5px] text-gray-500">Em {base}: <b className="tabular-nums text-gray-700">{moeda(expl.base)}</b></p>}
                {!acumulado && expl.base !== null && expl.formato === "percentual" && <p className="mt-2 text-[12.5px] text-gray-500">Em {base}: <b className="tabular-nums text-gray-700">{percentual(expl.base, 1)}</b></p>}
              </section>

              {emAndamento && <Aviso tom="atencao">Este é o mês em andamento: os custos e o pessoal ainda estão sendo lançados, então comparar com um mês fechado pode mostrar quedas que são só atraso de lançamento.</Aviso>}

              {ehMargem && expl.margem && (
                <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-soft" aria-label="Margem por contrato">
                  <h3 className="text-[14px] font-semibold text-gray-900">{temBase ? "Quem empurrou a margem" : "Margem de cada contrato"}</h3>
                  <p className="mt-0.5 text-[12.5px] text-gray-500">{temBase ? "Cada contrato soma ou tira pontos percentuais da margem da empresa; a soma é a variação total." : "Resultado de cada contrato sobre o faturamento dele no período."}</p>
                  {expl.margem.semMargem && <p className="mt-2 text-[13px] text-gray-600">{expl.margem.semMargem}</p>}
                  <dl className="mt-3 grid grid-cols-2 gap-3 text-[13px]">
                    <div className="rounded-xl bg-gray-50 px-3 py-2"><dt className="text-gray-500">Faturamento</dt><dd className="tabular-nums text-gray-900">{moeda(expl.margem.faturamento.atual)}{expl.margem.faturamento.base !== null && <span className="ml-1 text-[12px] text-gray-500">(base {moeda(expl.margem.faturamento.base)})</span>}</dd></div>
                    <div className="rounded-xl bg-gray-50 px-3 py-2"><dt className="text-gray-500">Resultado operacional</dt><dd className="tabular-nums text-gray-900">{moeda(expl.margem.resultado.atual)}{expl.margem.resultado.base !== null && <span className="ml-1 text-[12px] text-gray-500">(base {moeda(expl.margem.resultado.base)})</span>}</dd></div>
                  </dl>
                  <ul className="mt-3" data-dimensao="margem">
                    {[...expl.margem.itens].sort((a, b) => (temBase ? Math.abs(b.contribuicao ?? 0) - Math.abs(a.contribuicao ?? 0) : Math.abs(b.faturamento) - Math.abs(a.faturamento))).slice(0, todosDaMargem ? undefined : LIMITE).map((it) => (
                      <li key={it.id} data-item={it.id} className="flex items-start justify-between gap-3 border-b border-gray-100 py-2.5 last:border-b-0">
                        <div className="min-w-0">
                          {p.podeAbrir(it.codccu)
                            ? <button type="button" onClick={() => p.onAbrirContrato(it.codccu)} title={`${it.rotulo} · abrir o contrato`} className="block max-w-full truncate text-left text-[13.5px] font-medium text-gray-900 hover:text-brand">{it.rotulo}</button>
                            : <span className="block truncate text-[13.5px] font-medium text-gray-900">{it.rotulo}</span>}
                          <p className="text-[12px] text-gray-500">Margem {it.margem === null ? "sem faturamento" : percentual(it.margem, 1)} · faturou {moeda(it.faturamento)} · resultado {moeda(it.resultado)}</p>
                        </div>
                        {temBase && it.contribuicao !== null && <p className={`shrink-0 whitespace-nowrap text-[13.5px] font-semibold tabular-nums ${corDoDelta(it.contribuicao, "maior")}`} data-contribuicao={it.contribuicao}>{setaDoDelta(it.contribuicao)} {pontosPercentuais(it.contribuicao)}</p>}
                      </li>
                    ))}
                  </ul>
                  {expl.margem.itens.length > LIMITE && <button type="button" onClick={() => setTodosDaMargem((t) => !t)} className="mt-2 text-[12.5px] font-medium text-brand-dark hover:underline">{todosDaMargem ? "Mostrar só os maiores" : `Mostrar todos (${expl.margem.itens.length})`}</button>}
                </section>
              )}

              {quadroPrimeiro && secaoDoQuadro}

              {dim && (
                <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-soft" aria-label="Composição">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {ehMargem
                      ? <h3 className="text-[14px] font-semibold text-gray-900">De que é feito o resultado operacional</h3>
                      : <Segmentado<string> valor={dim.id} onMudar={setDimId} opcoes={expl.dimensoes.map((d) => ({ id: d.id, rotulo: d.rotulo }))} />}
                    {temBase && <Segmentado<"mudou" | "feito"> valor={visao} onMudar={setVisao} opcoes={[{ id: "mudou", rotulo: "O que mudou" }, { id: "feito", rotulo: "De que é feito" }]} />}
                  </div>
                  {ehMargem && <p className="mt-0.5 text-[12.5px] text-gray-500">A margem é este resultado dividido pelo faturamento.</p>}
                  {maisAltas && (maisAltas.altas[0] || maisAltas.quedas[0]) && (
                    <p className="mt-3 text-[13px] leading-relaxed text-gray-700">
                      {maisAltas.altas[0] && <span>{verbo.alta}: <b>{maisAltas.altas[0].rotulo}</b> <span className="tabular-nums" title={moeda(maisAltas.altas[0].delta as number)}>({deltaTexto(maisAltas.altas[0].delta as number)})</span>. </span>}
                      {maisAltas.quedas[0] && <span>{verbo.queda}: <b>{maisAltas.quedas[0].rotulo}</b> <span className="tabular-nums" title={moeda(maisAltas.quedas[0].delta as number)}>({deltaTexto(maisAltas.quedas[0].delta as number)})</span>.</span>}
                    </p>
                  )}
                  {dim.id === "natureza" && modo === "mudou" && <p className="mt-3 text-[12.5px] leading-relaxed text-gray-500">Os custos aparecem com sinal negativo, como na DRE: uma variação negativa em “(−) Custos” quer dizer que o custo aumentou.</p>}
                  <div className="mt-2">{itens.length === 0 ? <p className="py-6 text-center text-[13px] text-gray-500">{modo === "mudou" ? "Nada mudou entre os dois períodos." : "Nada a mostrar neste período."}</p> : lista(mostrados, dim.sentido, modo, escala, modo === "feito" && dim.id !== "natureza" ? dim.lista.total.atual : null, false)}</div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3 text-[12.5px]">
                    {itens.length > LIMITE ? <button type="button" onClick={() => setTodos((t) => !t)} className="font-medium text-brand-dark hover:underline">{todos ? "Mostrar só os maiores" : `Mostrar todos (${itens.length})`}</button> : <span />}
                    <span className="tabular-nums text-gray-600" data-total={dim.lista.total.atual}>{ehMargem ? "Resultado operacional" : "Total"}: <b className="text-gray-800">{moeda(dim.lista.total.atual)}</b>{modo === "mudou" && dim.lista.total.delta !== null && <> · variação <b className={corDoDelta(dim.lista.total.delta, dim.sentido)}>{setaDoDelta(dim.lista.total.delta)} {deltaTexto(dim.lista.total.delta)}</b></>}</span>
                  </div>
                  <p className={`mt-2 text-[12.5px] ${expl.dimensoes.every((d) => d.fecha) ? "text-gray-500" : "font-medium text-red-700"}`} data-fecha={expl.dimensoes.every((d) => d.fecha) ? "sim" : "nao"}>
                    {expl.dimensoes.every((d) => d.fecha) ? `✓ A soma das partes é igual ${ehMargem ? "ao resultado operacional" : "ao número da tela"}, ao centavo.` : `As partes não fecham com ${alvo} (diferença de ${moeda(diferenca)}). Avise o Núcleo de Inovação.`}
                  </p>
                </section>
              )}

              {!quadroPrimeiro && secaoDoQuadro}

              <section className="rounded-2xl border border-gray-100 bg-white p-5 text-[13px] leading-relaxed text-gray-600 shadow-soft" aria-label="Como é calculado">
                <h3 className="text-[13.5px] font-semibold text-gray-800">Como este número é calculado</h3>
                <p className="mt-1">{comoSeCalcula(metrica, impostosNosContratos !== false, contratos.some((l) => !!l.retencoesNosImpostos))}</p>
                <p className="mt-2 text-[12.5px] text-gray-500">Critérios: {p.regime} · {p.rotuloBase}. {acumulado ? "Acumulado de janeiro até o mês escolhido." : per.base ? (per.comparador === "media" ? "A média do ano considera só os meses fechados antes do escolhido." : "O mês anterior é o mês de calendário imediatamente antes.") : ""}</p>
                {p.enderecoRO && <p className="mt-2"><a href={p.enderecoRO} className="font-medium text-brand-dark hover:underline">Conferir no Resultado Operacional ›</a></p>}
              </section>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
