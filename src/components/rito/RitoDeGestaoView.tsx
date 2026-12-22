"use client";

// Rito de Gestao: a visao da diretoria, nos graficos que a Plataforma de Gestao ja usava, montada SO com o que os modulos Contratos, Financeiro e Comercial ja tem (tudo lido do Senior).
// Nada e' digitado aqui e nada vem de planilha: faturamento, resultado operacional, custo ADM e lucro saem dos mesmos motores do Resultado Operacional (receita = Receita e Medicao;
// custo = Custo por Centro de Custo; pessoal = folha, so' com o acesso restrito); a carteira vem da Receita e Medicao e o comercial vem do modulo Comercial.
// Os filtros sao os do Resultado Operacional (mesmos nomes na URL, mesmos padroes), entao com os mesmos criterios os numeros sao os mesmos; a faixa "Confere com o Resultado Operacional"
// faz essa conta na tela. O custo pode ser visto por data de pagamento ou por competencia.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import BotaoExcel from "@/components/BotaoExcel";
import ComposicaoDoResultado from "@/components/resultado/ComposicaoDoResultado";
import { gravarSelecao } from "@/lib/areas";
import { contratosNaBase, type ContratoCusto } from "@/lib/custos/agregacao";
import { somarPessoal } from "@/lib/custoPessoal/noResultado";
import { dataHoraCurta, mesCurto, mesLongo } from "@/lib/custos/formato";
import { abaDeLinhas, type AbaExcel } from "@/lib/exportarExcel";
import { descontarNotasPj, type AjusteNotaPj } from "@/lib/pjs/mesclar";
import { CENTROS_JUNTOS, juntarCentros, margemDe, type Opcoes } from "@/lib/resultado/calculo";
import { montarComposicao } from "@/lib/resultado/composicao";
import { montarLinhas, type CentroDaApi } from "@/lib/resultado/montar";
import { quadroDaArea } from "@/lib/rito/areaAdm";
import { ANO_MINIMO, ROTULO_AREA_RITO, anoValido, composicaoAdm, contratosDoAno, mesesDoAno, pareto, realizadoDoAno, resumirMargem, resumirNumero, rotuloDoMesNaPlanilha, somar, textoDoPeriodo, ultimoMesComDado } from "@/lib/rito/calculos";
import { lerOMes, type Leitura } from "@/lib/rito/leitura";
import { categoriasDoCustoAdm } from "@/lib/rito/categorias";
import { conferirComResultadoOperacional } from "@/lib/rito/conferencia";
import { fecharDivisoes } from "@/lib/rito/fechamento";
import { enderecoDoResultadoOperacional, enderecoTemFiltros, filtrosAlterados, filtrosParaGuardar, guardarFiltros, lerFiltros, lerFiltrosGuardados } from "@/lib/rito/filtros";
import { indicesDoAnoAteOMes, linhaDoCcu } from "@/lib/rito/gaveta";
import { agruparContratos } from "@/lib/rito/matriz";
import { conservacaoDePessoal, quadroDePessoal } from "@/lib/rito/pessoal";
import { partesDoAno } from "@/lib/rito/partes";
import { ponteDoAno } from "@/lib/rito/ponte";
import { contasDoEscopo, explicar, listaPorCentro, listaPorConta, mesAnteriorDe, periodoDoMes, porImpacto, type Explicacao, type Lista, type MetricaId } from "@/lib/rito/variacao";
import Carteira from "./Carteira";
import ComercialRito from "./ComercialRito";
import ConferenciaRO from "./ConferenciaRO";
import CustoAdmRito from "./CustoAdmRito";
import CustoPorCategoria from "./CustoPorCategoria";
import CustoPorConta from "./CustoPorConta";
import FiltrosDoRito from "./FiltrosDoRito";
import DemonstrativosDePessoal from "./DemonstrativosDePessoal";
import GavetaDeComposicao from "./GavetaDeComposicao";
import LeituraExecutiva from "./LeituraExecutiva";
import GavetaDoContrato from "./GavetaDoContrato";
import PainelGeral from "./PainelGeral";
import PessoalDeOndeVem from "./PessoalDeOndeVem";
import PorContrato from "./PorContrato";
import FaixaRateioAdm from "./RateioAdm";
import { Aviso, Segmentado } from "./ui";
import VariacoesDoMes from "./VariacoesDoMes";
import type { AbrirDetalhe } from "./variacoes-ui";

type DadosApi = {
  hoje: string; mesAtual: string; meses: string[]; centros: CentroDaApi[]; podePessoal: boolean; mesesComFolha: string[]; pessoalAtualizadoEm: string | null; notasPj?: AjusteNotaPj[];
  rateioAdm?: { ativo: boolean; pesoPessoas: number; comSemNota: boolean; erro?: boolean; referencias?: { mes: string; referencia: string }[] } | null;
  impostosEmpresa?: { ativo: boolean; financeiro: string; erro?: boolean } | null;
  selecaoAtiva?: number | null; medicaoAtualizadaEm: string | null; faturamentoErro: string | null;
};
type DadosCusto = { contratos: ContratoCusto[]; meses: string[]; temCompetencia?: boolean; atualizacao: { ultimaOk: { finalizadoEm: string | null } | null; emCurso: unknown | null } };
type Carga<T> = { estado: "carregando" } | { estado: "erro"; mensagem: string } | { estado: "ok"; dados: T };
type Aba = "geral" | "contratos" | "adm" | "carteira" | "comercial";

const ABAS: ReadonlyArray<{ id: Aba; rotulo: string }> = [
  { id: "geral", rotulo: "Resultado geral" },
  { id: "contratos", rotulo: "Por contrato" },
  { id: "adm", rotulo: "Custo ADM" },
  { id: "carteira", rotulo: "Carteira" },
  { id: "comercial", rotulo: "Comercial" },
];

async function buscar<T>(url: string, falha: string, sinal: AbortSignal): Promise<T> {
  const r = await fetch(url, { cache: "no-store", signal: sinal });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(r.status === 403 ? "Você não tem acesso a esta tela." : j.error || falha);
  return j as T;
}

function Esqueleto() {
  return (
    <div className="space-y-4" aria-busy aria-label="Carregando o Rito de Gestão">
      <div className="h-24 animate-pulse rounded-2xl bg-gray-200/70" />
      <div className="grid grid-cols-1 gap-3 min-[920px]:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-64 animate-pulse rounded-2xl bg-gray-200/70" />)}</div>
      <div className="h-80 animate-pulse rounded-2xl bg-gray-200/70" />
    </div>
  );
}

const ROTULO_PARTE: Record<string, string> = { ENGENHARIA: "ADM de Engenharia", AMBIENTAL: "ADM de Ambiental" };
const METRICAS_DA_GAVETA: ReadonlyArray<MetricaId> = ["fat", "ro", "adm", "lucro", "custo", "margem", "pessoal", "impostos", "custos", "impostosTotal", "pessoalTotal"];
const armazemDaAba = (): Storage | null => {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
};

export default function RitoDeGestaoView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [api, setApi] = useState<Carga<DadosApi>>({ estado: "carregando" });
  const [custo, setCusto] = useState<Carga<DadosCusto>>({ estado: "carregando" });

  useEffect(() => {
    const c = new AbortController();
    buscar<DadosApi>("/api/resultado-operacional", "Não foi possível carregar a receita e o pessoal.", c.signal).then((d) => setApi({ estado: "ok", dados: d })).catch((e) => !c.signal.aborted && setApi({ estado: "erro", mensagem: e.message }));
    buscar<DadosCusto>("/api/custos-conta", "Não foi possível carregar os custos.", c.signal).then((d) => setCusto({ estado: "ok", dados: d })).catch((e) => !c.signal.aborted && setCusto({ estado: "erro", mensagem: e.message }));
    return () => c.abort();
  }, []);

  const mudarUrl = useCallback((parcial: Record<string, string | null>) => {
    const n = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(parcial)) (v === null || v === "" ? n.delete(k) : n.set(k, v));
    router.replace(`${pathname}${n.toString() ? `?${n}` : ""}`, { scroll: false });
  }, [params, pathname, router]);

  // Filtros guardados: quem sai do Rito e volta (menu, link, botao voltar de outra tela) encontra a aba, o periodo e os filtros como deixou. Fica no navegador, so' enquanto a aba esta aberta
  // (sessionStorage); um endereco que ja traz filtros (link compartilhado) manda, e "Restaurar padrao" apaga o que foi guardado.
  const filtrosJaLidos = useRef(false);
  const esperandoRestauracao = useRef(false);
  const [filtrosRestaurados, setFiltrosRestaurados] = useState(false);
  useEffect(() => {
    if (filtrosJaLidos.current) return;
    filtrosJaLidos.current = true;
    if (enderecoTemFiltros(params)) return;
    const guardados = lerFiltrosGuardados(armazemDaAba());
    if (!guardados) return;
    esperandoRestauracao.current = true;
    setFiltrosRestaurados(true);
    mudarUrl(guardados);
  }, [params, mudarUrl]);
  useEffect(() => {
    if (esperandoRestauracao.current) { esperandoRestauracao.current = false; return; } // a primeira volta depois de restaurar ainda enxerga o endereco vazio
    guardarFiltros(armazemDaAba(), filtrosParaGuardar(params));
  }, [params]);
  const mudarFiltro = useCallback((parcial: Record<string, string | null>) => { setFiltrosRestaurados(false); mudarUrl(parcial); }, [mudarUrl]);
  // "De onde vem este numero" (?det=metrica&detm=mes ou acum): a gaveta de composicao
  // `detp` = a linha da gaveta que ja abre aberta (o clique numa parte do cartao: retencoes, notas fiscais...)
  const abrirDetalhe: AbrirDetalhe = (metrica, mes, acumulado, parte) => mudarUrl({ det: metrica, detm: acumulado ? "acum" : mes === null ? null : String(mes + 1), detp: parte ?? null });

  const dados = api.estado === "ok" ? api.dados : null;
  const dadosCusto = custo.estado === "ok" ? custo.dados : null;
  const temCompetencia = !!dadosCusto?.temCompetencia;
  const podePessoal = !!dados?.podePessoal;
  // os criterios de calculo sao os do Resultado Operacional: mesmos nomes na URL e mesmos padroes
  const filtros = lerFiltros(params, { temCompetencia, podePessoal });
  const { base, tipo, liquida, comPessoal, impNosContratos, rateioAdmNos, juntar, area } = filtros;
  const opcoes: Opcoes = useMemo(() => ({ liquida, comPessoal }), [liquida, comPessoal]);
  const meses = useMemo(() => dados?.meses ?? [], [dados]);
  const mesParcial = dados?.mesAtual ?? "";

  // PJ da sede conta uma vez so': o valor do DP esta em Pessoal e as notas deles no Senior saem daqui de Custos (so' quem tem o acesso ao pessoal recebe `notasPj`)
  const contratosCusto = useMemo(() => (dadosCusto ? descontarNotasPj(dadosCusto.contratos, dados?.notasPj ?? []) : []), [dadosCusto, dados]);
  const todasLinhas = useMemo(() => {
    if (!dados || !dadosCusto) return [];
    // receita bruta: as retencoes das notas entram em Impostos (o resultado operacional e o lucro sao os mesmos da receita liquida)
    const montadas = montarLinhas(dados.centros, contratosCusto, dados.meses, { base, tipo, impostosNosContratos: impNosContratos, rateioAdmNosContratos: rateioAdmNos, retencoesComoImposto: !liquida });
    return juntar ? juntarCentros(montadas) : montadas;
  }, [dados, dadosCusto, contratosCusto, base, tipo, impNosContratos, rateioAdmNos, juntar, liquida]);
  const clientes = useMemo(() => Array.from(new Set(todasLinhas.filter((l) => l.tipo === "CONTRATO" && l.cliente).map((l) => l.cliente as string))).sort((a, b) => a.localeCompare(b, "pt-BR")), [todasLinhas]);
  const cliente = clientes.includes(filtros.cliente) ? filtros.cliente : "";
  // com cliente escolhido ficam so' os contratos dele (os centros ADM continuam na lista, mas a tela nao mostra custo ADM nem lucro nessa visao)
  const linhas = useMemo(() => (cliente ? todasLinhas.filter((l) => l.tipo === "ADMINISTRATIVO" || l.cliente === cliente) : todasLinhas), [todasLinhas, cliente]);
  const recorte = area !== "todas" || !!cliente;

  // ano e mes de referencia: o padrao e' o ultimo mes FECHADO (e, com pessoal, ate onde a folha esta carregada), como no Resultado Operacional
  const anoAtual = Number(mesParcial.slice(0, 4)) || new Date().getFullYear();
  const anos = useMemo(() => {
    const todos = new Set<number>([anoAtual, anoAtual + 1]);
    for (const m of meses) todos.add(Number(m.slice(0, 4)));
    return Array.from(todos).filter((a) => anoValido(a)).sort((a, b) => a - b);
  }, [meses, anoAtual]);
  const ultimoFechado = meses.length ? (meses[meses.length - 1] === mesParcial && meses.length > 1 ? meses[meses.length - 2] : meses[meses.length - 1]) : "";
  const ultimoComFolha = dados && comPessoal && dados.mesesComFolha.length ? dados.mesesComFolha[dados.mesesComFolha.length - 1] : null;
  const padraoAte = ultimoComFolha && ultimoComFolha < ultimoFechado ? ultimoComFolha : ultimoFechado;
  const anoDoPadrao = Number(padraoAte.slice(0, 4));
  const padraoAno = anoValido(anoDoPadrao) ? anoDoPadrao : anos.includes(anoAtual) ? anoAtual : anos[0] ?? ANO_MINIMO;
  const padraoMesDoAno = padraoAte.startsWith(`${padraoAno}-`) ? Number(padraoAte.slice(5, 7)) - 1 : 0;
  const anoParam = Number(params.get("ano"));
  const ano = anos.includes(anoParam) ? anoParam : padraoAno;

  const real = useMemo(() => realizadoDoAno(linhas, meses, ano, opcoes), [linhas, meses, ano, opcoes]);
  // comparacao com o ano anterior: so' existe de 2027 em diante (a competencia e o custo de pessoal so' sao confiaveis a partir de 2026)
  const realAnt = useMemo(() => (anoValido(ano - 1) ? realizadoDoAno(linhas, meses, ano - 1, opcoes) : realizadoDoAno([], [], ano - 1, opcoes)), [linhas, meses, ano, opcoes]);
  // faturamento da empresa mes a mes para o quadro de origem dos contratos (aba Comercial): e' o do Resultado geral; com cliente escolhido `real` e' so' dele, entao ali se usam todas as linhas
  const faturamentoDaEmpresa = useMemo(() => (cliente ? realizadoDoAno(todasLinhas, meses, ano, opcoes) : real).empresa.faturamento, [cliente, todasLinhas, meses, ano, opcoes, real]);
  const ultimoDoAno = ultimoMesComDado(real.temDado);
  const padraoMes = padraoAte.startsWith(`${ano}-`) ? Number(padraoAte.slice(5, 7)) - 1 : ultimoDoAno >= 0 ? ultimoDoAno : 0;
  const mesParam = Number(params.get("mes")) - 1;
  const mesRef = params.get("mes") !== null && Number.isInteger(mesParam) && mesParam >= 0 && mesParam <= 11 ? mesParam : padraoMes;
  const mesChave = mesesDoAno(ano)[mesRef];

  const abaParam = params.get("aba");
  const aba: Aba = ABAS.find((a) => a.id === abaParam)?.id ?? "geral";
  const financeira = aba === "geral" || aba === "contratos" || aba === "adm";

  const contratos = useMemo(() => contratosDoAno(linhas, meses, ano, mesRef, opcoes, area), [linhas, meses, ano, mesRef, opcoes, area]);
  const nucleos = useMemo(() => composicaoAdm(linhas, meses, ano, mesRef, opcoes), [linhas, meses, ano, mesRef, opcoes]);
  // Custo por conta na base escolhida (pagamento ou competencia): a DRE por tipo de custo abre os custos com ele (com o desconto das notas de PJ, como o resultado)
  const contratosBase = useMemo(() => contratosNaBase(contratosCusto, base), [contratosCusto, base]);
  // Meses do ano de janeiro ao mes de referencia (a DRE mes a mes, a ponte, a conferencia e a gaveta do contrato usam o mesmo periodo dos cartoes)
  const idxAno = useMemo(() => indicesDoAnoAteOMes(meses, ano, mesRef), [meses, ano, mesRef]);
  // DRE por tipo de custo (as visoes "setor" e "ADM" da Plataforma): a empresa inteira (o resultado e' o lucro), a area ou o cliente escolhido (o resultado operacional) ou so' os centros ADM
  const linhasDre = useMemo(
    () => (aba === "adm" ? linhas.filter((l) => l.tipo === "ADMINISTRATIVO") : !recorte ? linhas : linhas.filter((l) => l.tipo === "CONTRATO" && (area === "todas" || l.area === area))),
    [linhas, aba, recorte, area],
  );
  const contratosDoEscopo = useMemo(() => linhas.filter((l) => l.tipo === "CONTRATO" && (area === "todas" || l.area === area)), [linhas, area]);
  const admDoEscopo = useMemo(() => (recorte ? null : linhas.filter((l) => l.tipo === "ADMINISTRATIVO")), [linhas, recorte]);
  const passosDaPonte = useMemo(() => ponteDoAno(contratosDoEscopo, admDoEscopo, idxAno, opcoes, impNosContratos), [contratosDoEscopo, admDoEscopo, idxAno, opcoes, impNosContratos]);
  // Custos, impostos e pessoal mes a mes (contratos e nucleos ADM somados): a segunda fileira de cartoes e a conta que fecha. O ano anterior so' existe de 2027 em diante, como o resto
  const partes = useMemo(() => partesDoAno(contratosDoEscopo, admDoEscopo, meses, ano, opcoes), [contratosDoEscopo, admDoEscopo, meses, ano, opcoes]);
  const partesAnt = useMemo(() => (anoValido(ano - 1) ? partesDoAno(contratosDoEscopo, admDoEscopo, meses, ano - 1, opcoes) : null), [contratosDoEscopo, admDoEscopo, meses, ano, opcoes]);
  // Visao de uma area (sem cliente): do resultado dos contratos ao resultado da area, depois do ADM que atende so' ela (a mesma conta da linha "Resultado da area" do Resultado Operacional)
  const quadroArea = useMemo(() => (area !== "todas" && !cliente ? quadroDaArea(linhas, meses, ano, mesRef, opcoes, area, real) : null), [linhas, meses, ano, mesRef, opcoes, area, cliente, real]);
  // De onde vem o pessoal de cada centro (pessoas lancadas, timesheet e rateio ADM): os contratos da tela e os nucleos administrativos
  const quadroPessoalContratos = useMemo(() => (comPessoal ? quadroDePessoal(contratosDoEscopo, idxAno) : null), [comPessoal, contratosDoEscopo, idxAno]);
  const quadroPessoalAdm = useMemo(() => (comPessoal ? quadroDePessoal(linhas.filter((l) => l.tipo === "ADMINISTRATIVO"), idxAno) : null), [comPessoal, linhas, idxAno]);
  // O timesheet e o rateio ADM so' mudam o custo de lugar: somando TODOS os centros da empresa (contratos e nucleos ADM, qualquer area ou cliente) dao zero. Com o filtro de contratos ligado a API so'
  // traz alguns centros e a soma nao fecha: ai a conferencia nao vale
  const conservacao = useMemo(() => (comPessoal && !dados?.selecaoAtiva ? conservacaoDePessoal(todasLinhas, idxAno) : null), [comPessoal, dados, todasLinhas, idxAno]);
  // O que a tela divide (timesheet, rateio ADM, PJ, impostos) so' muda o custo de lugar: cada divisao com as duas pontas lado a lado (a faixa de conferencia mostra). Tambem so' vale com todos os centros
  const fechamento = useMemo(
    () => (dados && !dados.selecaoAtiva ? fecharDivisoes({ todas: todasLinhas, idx: idxAno, comPessoal, impostos: dados.impostosEmpresa?.ativo && tipo !== "reembolsavel" ? { centros: dados.centros, base } : null }) : null),
    [dados, todasLinhas, idxAno, comPessoal, tipo, base],
  );
  // Custo ADM por categoria: o mes de referencia contra a media do ano, na mesma composicao do Resultado Operacional (a soma das categorias e' o custo ADM)
  const mesesComDado = useMemo(() => real.temDado.slice(0, mesRef + 1).filter(Boolean).length, [real, mesRef]);
  const categoriasAdm = useMemo(() => {
    const adm = linhas.filter((l) => l.tipo === "ADMINISTRATIVO");
    const posicaoDoMes = meses.indexOf(mesChave);
    if (adm.length === 0 || posicaoDoMes < 0 || idxAno.length === 0) return null;
    return categoriasDoCustoAdm(montarComposicao({ linhas: adm, contratos: contratosBase, meses, tipo, opcoes, periodos: [[posicaoDoMes], idxAno], maxTipos: 99 }), mesesComDado);
  }, [linhas, meses, mesChave, idxAno, contratosBase, tipo, opcoes, mesesComDado]);
  // A conferencia: os numeros do Rito (soma mes a mes) contra o Resultado Operacional (soma do periodo de uma vez), com as mesmas linhas, os mesmos criterios e o mesmo periodo
  const conferencia = useMemo(() => {
    const serie = area === "todas" ? real.empresa : real.areas[area];
    return conferirComResultadoOperacional({
      linhas, idx: idxAno, opcoes, area, cliente,
      rito: {
        faturamento: resumirNumero(serie.faturamento, real.temDado, mesRef).acumulado,
        resultado: resumirNumero(serie.resultado, real.temDado, mesRef).acumulado,
        custoAdm: recorte ? null : resumirNumero(real.empresa.custoAdm, real.temDado, mesRef).acumulado,
        lucro: recorte ? null : resumirNumero(real.empresa.lucro, real.temDado, mesRef).acumulado,
        admDaArea: quadroArea ? quadroArea.acumulado.admDaArea : null,
      },
    });
  }, [linhas, idxAno, opcoes, area, cliente, real, mesRef, recorte, quadroArea]);
  // Gaveta do contrato (?ccu=): so' contrato (o ADM nao tem), pelo proprio CCU ou, no 210 e no 230, pela linha 210+230
  const selecionado = useMemo(() => linhaDoCcu(todasLinhas, params.get("ccu")), [todasLinhas, params]);
  const temAlgumDado = real.temDado.some(Boolean);
  // Os centros de cada aba para "O que mais mudou" e "De onde vem este numero": Resultado geral = contratos do escopo (e o ADM na visao da empresa), Por contrato = so' contratos, Custo ADM = so' o ADM
  const admDaTela = useMemo(() => linhas.filter((l) => l.tipo === "ADMINISTRATIVO"), [linhas]);
  const escopoContratos = useMemo(() => (aba === "adm" ? [] : contratosDoEscopo), [aba, contratosDoEscopo]);
  const escopoAdm = useMemo(() => (aba === "adm" || (aba === "geral" && !recorte) ? admDaTela : null), [aba, recorte, admDaTela]);
  // A leitura executiva (aba Resultado geral): as perguntas da diretoria respondidas com os numeros do mes de referencia, o mes contra o anterior
  const leituras = useMemo<Leitura[]>(() => {
    if (!dados || aba !== "geral" || !real.temDado[mesRef] || contratosDoEscopo.length === 0) return [];
    const serie = area === "todas" ? real.empresa : real.areas[area];
    const empresa = !recorte;
    const periodo = periodoDoMes(meses, mesChave, "anterior", mesParcial);
    const explicacao = (metrica: MetricaId): Explicacao | null => (periodo ? explicar({ metrica, contratos: contratosDoEscopo, adm: empresa ? admDaTela : null, custos: contratosBase, meses, tipo, opcoes, periodo, impostosNosContratos: impNosContratos }) : null);
    const doRecorte = [area !== "todas" ? `da área ${ROTULO_AREA_RITO[area]}` : null, cliente ? `do cliente ${cliente}` : null].filter((t): t is string => !!t);
    return lerOMes({
      mesChave, emAndamento: mesChave === mesParcial, semPessoal: !podePessoal, semFolhaNoMes: comPessoal && mesChave !== mesParcial && !dados.mesesComFolha.includes(mesChave),
      empresa, recorte: doRecorte.length ? doRecorte.join(" e ") : null,
      fat: resumirNumero(serie.faturamento, real.temDado, mesRef), ro: resumirNumero(serie.resultado, real.temDado, mesRef),
      adm: empresa ? resumirNumero(real.empresa.custoAdm, real.temDado, mesRef) : null, lucro: empresa ? resumirNumero(real.empresa.lucro, real.temDado, mesRef) : null,
      margem: resumirMargem(serie.resultado, serie.faturamento, mesRef), contratos,
      variacao: { ro: explicacao("ro"), lucro: explicacao("lucro"), custo: explicacao("custo") }, rotuloCentro: empresa ? "centro" : "contrato",
    });
  }, [dados, aba, real, mesRef, area, recorte, cliente, meses, mesChave, mesParcial, contratosDoEscopo, admDaTela, contratosBase, tipo, opcoes, podePessoal, comPessoal, contratos, impNosContratos]);
  const detalheParam = params.get("det");
  const detalheMetrica = METRICAS_DA_GAVETA.find((m) => m === detalheParam) ?? null;
  const detalhePParam = params.get("detp");
  const detalheParte = detalhePParam !== null && /^[A-Za-z0-9:_|-]{1,40}$/.test(detalhePParam) ? detalhePParam : null;
  const detalheMesParam = params.get("detm");
  const detalheAcumulado = detalheMesParam === "acum";
  const detalheMesIdx = detalheMesParam !== null && /^\d{1,2}$/.test(detalheMesParam) && Number(detalheMesParam) >= 1 && Number(detalheMesParam) <= 12 ? Number(detalheMesParam) - 1 : mesRef;
  const detalheMes = mesesDoAno(ano)[detalheAcumulado ? mesRef : detalheMesIdx];

  if (api.estado === "erro" || custo.estado === "erro") {
    return <Aviso tom="erro">{api.estado === "erro" ? api.mensagem : custo.estado === "erro" ? custo.mensagem : ""}</Aviso>;
  }
  if (!dados || !dadosCusto) return <Esqueleto />;

  const mostrarImpostos = !!dados.impostosEmpresa?.ativo && tipo !== "reembolsavel";
  const mostrarRateioAdm = podePessoal && !!dados.rateioAdm?.ativo;
  const mostrarJuntar = todasLinhas.some((l) => l.codccu === CENTROS_JUNTOS.codigo) || (todasLinhas.some((l) => l.codccu === "210") && todasLinhas.some((l) => l.codccu === "230")) || !juntar;
  const rateioLigado = comPessoal && !!dados.rateioAdm?.ativo && rateioAdmNos;
  const regime = base === "competencia" ? "custos por competência" : "custos por data de pagamento";
  const rotuloBase = liquida ? "receita líquida" : "receita bruta";
  const alterados = filtrosAlterados(filtros, cliente, { podePessoal, mostrarImpostos, mostrarRateioAdm, mostrarJuntar, temCompetencia, periodoAlterado: ano !== padraoAno || mesRef !== padraoMesDoAno });
  const periodoTexto = textoDoPeriodo(mesRef, mesLongo(mesChave));
  const enderecoRO = enderecoDoResultadoOperacional(filtros, cliente, meses.includes(`${ano}-01`) ? `${ano}-01` : "", meses.includes(mesChave) ? mesChave : "");

  const mesesSemFolha = comPessoal ? mesesDoAno(ano).filter((m, i) => i <= mesRef && real.temDado[i] && m !== mesParcial && !dados.mesesComFolha.includes(m)) : [];
  const semAreaNoAno = somar(real.semArea.faturamento);
  const temSemArea = Math.abs(semAreaNoAno) >= 0.005 || Math.abs(somar(real.semArea.resultado)) >= 0.005;
  const atualizacao = [
    dados.medicaoAtualizadaEm && `receita do Senior de ${dataHoraCurta(dados.medicaoAtualizadaEm)}`,
    dadosCusto.atualizacao.ultimaOk?.finalizadoEm && `custos do Senior de ${dataHoraCurta(dadosCusto.atualizacao.ultimaOk.finalizadoEm)}`,
    comPessoal && dados.pessoalAtualizadoEm && `folha até ${mesCurto(dados.mesesComFolha[dados.mesesComFolha.length - 1] ?? "")}`,
  ].filter(Boolean).join(" · ");

  const criterios = [
    { id: "regime", texto: base === "competencia" ? "Custos por competência" : "Custos por data de pagamento", destaque: true },
    { id: "periodo", texto: `Período: ${periodoTexto}` },
    { id: "receita", texto: liquida ? "Receita líquida" : "Receita bruta (retenções em Impostos)", destaque: false },
    ...(tipo !== "todos" ? [{ id: "tipo", texto: tipo === "proprio" ? "Só custos próprios" : "Só custos reembolsáveis", destaque: false }] : []),
    { id: "pessoal", texto: podePessoal ? (comPessoal ? "Com pessoal" : "Antes do pessoal") : "Sem acesso ao pessoal", destaque: false },
    ...(mostrarRateioAdm && comPessoal ? [{ id: "rateio", texto: rateioAdmNos ? "Com rateio ADM" : "Sem rateio ADM", destaque: false }] : []),
    ...(mostrarImpostos ? [{ id: "impostos", texto: impNosContratos ? "PIS e COFINS divididos entre os contratos" : "Impostos onde foram lançados", destaque: false }] : []),
    ...(area !== "todas" ? [{ id: "area", texto: `Área ${ROTULO_AREA_RITO[area]}`, destaque: false }] : []),
    ...(cliente ? [{ id: "cliente", texto: `Cliente ${cliente}`, destaque: false }] : []),
  ];

  // Por que a conferencia do timesheet e do rateio ADM (soma zero) nao vale nesta visao: so' vale com todos os centros da empresa
  const semConferenciaDoPessoal: string | null = !conservacao && dados.selecaoAtiva
    ? `O filtro de contratos está ligado (${dados.selecaoAtiva}): o timesheet e o rateio ADM só somam zero com todos os centros da empresa, e a API traz só os contratos escolhidos, então a conferência não vale aqui.`
    : null;

  const exportarTudo = (): AbaExcel[] => {
    const ate = mesRef;
    const mesesAno = mesesDoAno(ano);
    // o mes em andamento leva asterisco nos titulos (a tela marca "dez*"): os custos dele ainda nao estao completos
    const rotulo = (m: string): string => rotuloDoMesNaPlanilha(m, mesParcial, mesCurto(m));
    const nota = `Rito de Gestão ${ano} · até ${mesLongo(mesChave)} · ${area !== "todas" ? `área ${ROTULO_AREA_RITO[area]} · ` : ""}${cliente ? `cliente ${cliente} · ` : ""}receita ${liquida ? "líquida (após retenções)" : "bruta (retenções em Impostos)"} · custo por ${base === "competencia" ? "competência" : "data de pagamento"} · ${comPessoal ? "com custo de pessoal" : podePessoal ? "antes do custo de pessoal" : "SEM custo de pessoal (sem acesso)"}${rateioLigado ? " · pessoal dos núcleos ADM dividido entre os contratos" : ""}${dados.selecaoAtiva ? ` · filtro de contratos ativo (${dados.selecaoAtiva})` : ""}${mesesAno.includes(mesParcial) ? " · * mês em andamento (os custos dele ainda não estão completos)" : ""}`;
    const dado = (i: number, v: number): number | null => (real.temDado[i] ? v : null);
    let geral: (string | number | null)[][];
    if (!recorte) {
      const e = real.empresa;
      const fat = resumirNumero(e.faturamento, real.temDado, ate), ro = resumirNumero(e.resultado, real.temDado, ate), adm = resumirNumero(e.custoAdm, real.temDado, ate), lu = resumirNumero(e.lucro, real.temDado, ate);
      geral = [["Mês", "Faturamento", "Resultado operacional", "Margem", "Custo ADM", "Lucro"]];
      mesesAno.forEach((mes, i) => geral.push([rotulo(mes), dado(i, e.faturamento[i]), dado(i, e.resultado[i]), real.temDado[i] ? margemDe(e.resultado[i], e.faturamento[i]) : null, dado(i, e.custoAdm[i]), dado(i, e.lucro[i])]));
      geral.push(["Média mensal", fat.media, ro.media, fat.media !== null && ro.media !== null ? margemDe(ro.media, fat.media) : null, adm.media, lu.media]);
      geral.push([`Acumulado até ${mesCurto(mesChave)}`, fat.acumulado, ro.acumulado, margemDe(ro.acumulado, fat.acumulado), adm.acumulado, lu.acumulado]);
    } else {
      const s = area === "todas" ? real.empresa : real.areas[area];
      const fat = resumirNumero(s.faturamento, real.temDado, ate), ro = resumirNumero(s.resultado, real.temDado, ate);
      // visao de uma area (sem cliente): as duas colunas da tela, o ADM que atende so' a area e o resultado da area (contratos menos esse ADM)
      const admArea = quadroArea ? resumirNumero(quadroArea.meses.map((m) => m.admDaArea), real.temDado, ate) : null;
      const resArea = quadroArea ? resumirNumero(quadroArea.meses.map((m) => m.resultadoDaArea), real.temDado, ate) : null;
      geral = [["Mês", "Faturamento", "Resultado operacional", "Margem", ...(quadroArea ? ["ADM da área", "Resultado da área"] : [])]];
      mesesAno.forEach((mes, i) => geral.push([rotulo(mes), dado(i, s.faturamento[i]), dado(i, s.resultado[i]), real.temDado[i] ? margemDe(s.resultado[i], s.faturamento[i]) : null, ...(quadroArea ? [dado(i, quadroArea.meses[i].admDaArea), dado(i, quadroArea.meses[i].resultadoDaArea)] : [])]));
      geral.push(["Média mensal", fat.media, ro.media, fat.media !== null && ro.media !== null ? margemDe(ro.media, fat.media) : null, ...(quadroArea ? [admArea?.media ?? null, resArea?.media ?? null] : [])]);
      geral.push([`Acumulado até ${mesCurto(mesChave)}`, fat.acumulado, ro.acumulado, margemDe(ro.acumulado, fat.acumulado), ...(quadroArea ? [quadroArea.acumulado.admDaArea, quadroArea.acumulado.resultadoDaArea] : [])]);
    }
    const ordenados = [...contratos].sort((a, b) => b.acumulado - a.acumulado);
    const faixas = new Map(pareto(ordenados.map((c) => ({ chave: c.codccu, valor: c.acumulado }))).map((p) => [p.chave, p] as const));
    const porContrato: (string | number | null)[][] = [["Contrato", "CCU", "Cliente", "Área", ...mesesAno.map(rotulo), "Acumulado", "Faturamento acumulado", "Margem", "Curva ABC", "Participação"]];
    for (const c of ordenados) {
      const p = faixas.get(c.codccu);
      porContrato.push([c.nome, c.codccu, c.cliente, c.area === "ENGENHARIA" || c.area === "AMBIENTAL" ? ROTULO_AREA_RITO[c.area] : "Sem área", ...c.resultado.map((v, i) => dado(i, v)), c.acumulado, c.baseAcumulada, c.margem, p?.faixa ?? "", p ? p.participacao : null]);
    }
    const adm: (string | number | null)[][] = [["Núcleo", "CCU", "Pertence a", ...mesesAno.map(rotulo), "Acumulado", "Participação"]];
    for (const n of nucleos) adm.push([n.nome, n.codccu, n.deArea ? ROTULO_PARTE[n.deArea] ?? "Estrutura da empresa" : "Estrutura da empresa", ...n.total.map((v, i) => dado(i, v)), n.acumulado, n.participacao]);
    adm.push(["Custo ADM (total)", "", "", ...real.empresa.custoAdm.map((v, i) => dado(i, v)), somar(real.empresa.custoAdm.slice(0, ate + 1)), null]);
    const pct = { "Margem": "percentual", "Participação": "percentual", "Variação": "percentual", "Parte do mês": "percentual" } as const;
    const abas: AbaExcel[] = [abaDeLinhas("Resultado geral", geral, nota, true, pct), abaDeLinhas("Por contrato", porContrato, nota, false, pct), abaDeLinhas("Custo ADM", adm, nota, true, pct)];

    // Faturamento de cada contrato, mes a mes, por area, com subtotais e total geral (a tabela do relatorio antigo)
    if (contratos.length > 0) {
      const matriz = agruparContratos(contratos, ate, "faturamento");
      const fatPorContrato: (string | number | null)[][] = [["Contrato", "CCU", "Cliente", "Área", ...mesesAno.map(rotulo), "Acumulado"]];
      for (const g of matriz.grupos) {
        fatPorContrato.push([`${g.rotulo} (subtotal)`, "", "", g.rotulo, ...g.faturamento.map((v, i) => dado(i, v)), g.totalFaturamento]);
        for (const c of g.contratos) fatPorContrato.push([c.nome, c.codccu, c.cliente, g.rotulo, ...c.base.map((v, i) => dado(i, v)), c.baseAcumulada]);
      }
      fatPorContrato.push(["Total geral", "", "", "", ...matriz.faturamento.map((v, i) => dado(i, v)), matriz.totalFaturamento]);
      abas.push(abaDeLinhas("Faturamento por contrato", fatPorContrato, nota, true, pct));
    }

    // De onde vem o pessoal de cada centro: pessoas lancadas, timesheet, rateio ADM e o que entra no resultado
    const centrosPessoal = comPessoal ? [...(quadroPessoalContratos?.centros ?? []), ...(!recorte ? quadroPessoalAdm?.centros ?? [] : [])] : [];
    if (centrosPessoal.length > 0) {
      // CLT e PJ do pessoal de cada centro (CLT + PJ = Pessoal no Resultado), quando a API trouxe a abertura do PJ
      const comVinculo = centrosPessoal.some((c) => c.pj !== undefined);
      const cltDe = (total: number, pj: number): number => Math.round((total - pj) * 100) / 100;
      const linhasPessoal: (string | number | null)[][] = [["Centro", "CCU", "Tipo", "Pessoas lançadas", "Timesheet", "Custo do centro", ...(rateioLigado ? ["Rateio ADM"] : []), "Pessoal no Resultado", ...(comVinculo ? ["Dele, CLT", "Dele, PJ"] : [])]];
      for (const c of centrosPessoal) linhasPessoal.push([c.nome, c.codccu, c.tipo === "CONTRATO" ? "Contrato" : "ADM", c.p.lancadas, c.p.timesheet, c.p.doCentro, ...(rateioLigado ? [c.p.rateioAdm] : []), c.p.noResultado, ...(comVinculo ? [cltDe(c.p.noResultado, c.pj ?? 0), c.pj ?? 0] : [])]);
      const t = somarPessoal(centrosPessoal.map((c) => c.p));
      const pjTotal = Math.round(centrosPessoal.reduce((s, c) => s + Math.round((c.pj ?? 0) * 100), 0)) / 100;
      linhasPessoal.push(["Total", "", "", t.lancadas, t.timesheet, t.doCentro, ...(rateioLigado ? [t.rateioAdm] : []), t.noResultado, ...(comVinculo ? [cltDe(t.noResultado, pjTotal), pjTotal] : [])]);
      abas.push(abaDeLinhas("Pessoal por centro", linhasPessoal, nota, true));
    }

    // Custo ADM por categoria: o mes de referencia contra a media do ano
    if (categoriasAdm && categoriasAdm.itens.length > 0) {
      const linhasCategoria: (string | number | null)[][] = [["Categoria", `Em ${mesCurto(mesChave)}`, "Média mensal", "Variação", "Parte do mês", "Acumulado"]];
      for (const i of categoriasAdm.itens) linhasCategoria.push([i.rotulo, i.mes, i.media, i.variacao, i.parte, i.acumulado]);
      linhasCategoria.push(["Custo ADM", categoriasAdm.mes, categoriasAdm.media, null, null, categoriasAdm.acumulado]);
      abas.push(abaDeLinhas("ADM por categoria", linhasCategoria, nota, true, pct));
    }

    // O que mudou de um mes para o outro (a faixa "O que mais mudou" da tela): o custo por conta e por centro no mes de referencia contra o mes anterior, todos os itens, do que mais mudou para o que menos
    const periodoAnt = periodoDoMes(meses, mesChave, "anterior", mesParcial);
    const anteriorChave = mesAnteriorDe(mesChave);
    const doEscopo = [...escopoContratos, ...(escopoAdm ?? [])];
    if (periodoAnt?.base && anteriorChave && doEscopo.length > 0) {
      const contas = contasDoEscopo(doEscopo, contratosBase, meses, tipo, opcoes, periodoAnt);
      const mudou: (string | number | null)[][] = [["Visão", "Item", `Em ${mesCurto(anteriorChave)}`, `Em ${mesCurto(mesChave)}`, "Variação (R$)", "Variação"]];
      const bloco = (visao: string, lista: Lista) => {
        for (const i of porImpacto(lista.itens)) mudou.push([visao, i.rotulo, i.base, i.atual, i.delta, i.pct]);
        mudou.push([visao, "Total", lista.total.base, lista.total.atual, lista.total.delta, lista.total.pct]);
      };
      bloco("Custo por conta", listaPorConta(contas));
      bloco(aba === "adm" ? "Custo por núcleo" : escopoAdm ? "Custo por centro" : "Custo por contrato", listaPorCentro(doEscopo, periodoAnt, opcoes, "custo"));
      abas.push(abaDeLinhas("O que mudou", mudou, nota, false, pct));
    }
    return abas;
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-gray-900">Rito de Gestão</h1>
          <p className="mt-1 max-w-3xl text-[14px] leading-relaxed text-gray-500">Os gráficos que a diretoria já conhece da Plataforma de Gestão, com os números dos módulos Contratos, Financeiro e Comercial, direto do Senior. Nada é digitado aqui.</p>
          {atualizacao && <p className="mt-1.5 text-xs text-gray-500">Atualização: {atualizacao}</p>}
        </div>
        {financeira && <BotaoExcel arquivo={`rito-de-gestao-${ano}`} gerar={exportarTudo} desabilitado={!temAlgumDado} />}
      </header>

      <Segmentado<Aba> valor={aba} onMudar={(v) => mudarFiltro({ aba: v === "geral" ? null : v, det: null, detm: null })} opcoes={ABAS} umaLinha />

      {aba !== "comercial" && (
        <FiltrosDoRito
          escopo={aba === "geral" || aba === "contratos" ? "completo" : "contratos"} criterios={financeira}
          ano={ano} anos={anos} mesRef={mesRef} mesesDoAno={mesesDoAno(ano)} temDado={real.temDado} mesParcial={mesParcial}
          padraoAno={padraoAno} padraoMes={padraoMesDoAno} onPeriodo={(a, m) => mudarFiltro({ ano: String(a), mes: String(m + 1), det: null, detm: null })}
          area={area} clientes={clientes} cliente={cliente} filtros={filtros}
          temCompetencia={temCompetencia} podePessoal={podePessoal} mostrarImpostos={mostrarImpostos} mostrarRateioAdm={mostrarRateioAdm} mostrarJuntar={mostrarJuntar}
          alterados={alterados} mudarUrl={mudarFiltro} restaurados={filtrosRestaurados}
        />
      )}

      {financeira && (
        <div className="flex flex-wrap items-center gap-1.5 text-[12.5px]" aria-label="Critérios aplicados">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500">Critérios aplicados</span>
          {criterios.map((c) => (
            <span key={c.id} className={`rounded-full px-2.5 py-1 font-medium ${c.destaque ? "bg-brand/10 text-brand-dark ring-1 ring-brand/25" : "bg-gray-100 text-gray-700"}`}>{c.texto}</span>
          ))}
        </div>
      )}

      {financeira && temAlgumDado && <ConferenciaRO conferencia={conferencia} fechamento={fechamento} semFechamento={dados.selecaoAtiva ? `As divisões (timesheet, rateio ADM, PJ e impostos) só são conferidas com todos os contratos: o filtro de contratos está ligado (${dados.selecaoAtiva}) e a API traz só os escolhidos.` : null} periodo={periodoTexto} enderecoRO={enderecoRO} />}

      {financeira && mostrarRateioAdm && comPessoal && (
        <FaixaRateioAdm ligado={rateioAdmNos} pesoPessoas={dados.rateioAdm?.pesoPessoas ?? 0.6} onMudar={(ligar) => mudarUrl({ rad: ligar ? null : "0" })} />
      )}

      <div className="space-y-2">
        {financeira && !!dados.faturamentoErro && <Aviso tom="atencao">Não foi possível ler a receita do Senior agora, então o faturamento pode estar incompleto. Detalhe: {dados.faturamentoErro}</Aviso>}
        {(financeira || aba === "carteira" || aba === "comercial") && !!dados.selecaoAtiva && (
          <Aviso tom="atencao">
            O filtro de contratos está ligado ({dados.selecaoAtiva} {dados.selecaoAtiva === 1 ? "contrato escolhido" : "contratos escolhidos"}): {aba === "comercial" ? "o quadro de origem dos contratos mostra só esses contratos, não os da empresa" : "estes números são só desses contratos, não os da empresa"}.{" "}
            <button type="button" className="font-semibold underline" onClick={() => { gravarSelecao(null); window.location.reload(); }}>Ver todos os contratos</button>
          </Aviso>
        )}
        {financeira && !podePessoal && <Aviso tom="atencao">Você não tem acesso ao custo de pessoal: o resultado operacional, o custo ADM e o lucro mostrados aqui estão sem a folha, então não são os números da empresa. Peça ao administrador a liberação de Custo de pessoal.</Aviso>}
        {financeira && mesesSemFolha.length > 0 && <Aviso tom="atencao">A folha ainda não foi carregada em {mesesSemFolha.map((m) => mesCurto(m)).join(", ")}: nesses meses o custo de pessoal está zerado, então o resultado operacional e o lucro aparecem acima do real e o custo ADM abaixo.</Aviso>}
        {financeira && cliente && <Aviso tom="info">Mostrando só os contratos do cliente <b>{cliente}</b>. O custo ADM e o lucro são da empresa e ficam de fora desta visão. <button type="button" className="font-semibold underline" onClick={() => mudarUrl({ cli: null })}>Ver todos os clientes</button></Aviso>}
        {financeira && temSemArea && <Aviso tom="info">Há contratos sem área no cadastro: {semAreaNoAno !== 0 ? `${semAreaNoAno.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} de faturamento em ${ano} ` : ""}entram nos números da empresa, mas não em Engenharia nem em Ambiental. Defina a área em Contratos para separar.</Aviso>}
      </div>

      {financeira && !temAlgumDado && <Aviso tom="info">Ainda não há realizado em {ano}: os números entram assim que o Senior trouxer receita e custo do ano.</Aviso>}
      {aba === "geral" && temAlgumDado && (
        <>
          {recorte && <Aviso tom="info">Nesta visão aparecem faturamento, custos, impostos, pessoal, resultado operacional e margem dos contratos{quadroArea ? `; o resultado da área, depois do ADM que atende só a ${ROTULO_AREA_RITO[quadroArea.area]}, está logo abaixo dos cartões` : ""}. O custo ADM da estrutura e o lucro são da empresa: escolha Empresa (e todos os clientes) para vê-los.</Aviso>}
          <PainelGeral
            ano={ano} mesRef={mesRef} mesParcial={mesParcial} area={area} recorte={recorte} real={real} realAnt={realAnt}
            passos={passosDaPonte} partes={partes} partesAnt={partesAnt} rotuloBase={rotuloBase} regime={regime}
            notaAdm={rateioLigado ? "Depois do rateio do pessoal ADM nos contratos: aqui fica o que sobrou nos núcleos." : undefined}
            quadroArea={quadroArea} enderecoRO={enderecoRO} rateioLigado={rateioLigado} onAbrir={abrirDetalhe}
            aposCartoes={leituras.length > 0 ? <LeituraExecutiva leituras={leituras} mesChave={mesChave} onAbrir={abrirDetalhe} onIrParaAba={(a) => mudarFiltro({ aba: a, det: null, detm: null })} onAbrirContrato={(c) => mudarUrl({ ccu: c, det: null, detm: null })} /> : undefined}
          />
          <ComposicaoDoResultado
            titulo={!recorte ? "Da receita ao lucro, por tipo de custo · Empresa" : `Da receita ao resultado operacional, por tipo de custo · ${area !== "todas" ? ROTULO_AREA_RITO[area] : `Cliente ${cliente}`}`}
            linhas={linhasDre} contratos={contratosBase} meses={meses} idx={idxAno} tipo={tipo} opcoes={opcoes} mesParcial={mesParcial} pessoalLiberado={podePessoal} abaInicial="mensal" compacto
          />
        </>
      )}
      {aba === "contratos" && temAlgumDado && (
        <>
          <PorContrato ano={ano} mesRef={mesRef} mesParcial={mesParcial} area={area} contratos={contratos} temDado={real.temDado} onAbrir={(c) => mudarUrl({ ccu: c })} />
          {quadroPessoalContratos && (
            <PessoalDeOndeVem
              titulo="De onde vem o pessoal de cada contrato"
              subtitulo={`Pessoas lançadas no contrato, timesheet${rateioLigado ? " e rateio ADM" : ""}: o pessoal que entra no resultado de cada contrato, ${periodoTexto}`}
              quadro={quadroPessoalContratos} periodo={periodoTexto} rateioLigado={rateioLigado} rateioDisponivel={mostrarRateioAdm}
              conservacao={conservacao} semConferencia={semConferenciaDoPessoal} onAbrir={(c) => mudarUrl({ ccu: c })}
            />
          )}
          {podePessoal && comPessoal && <DemonstrativosDePessoal mesChave={mesChave} inicial="timesheet" rateioAdmAtivo={rateioLigado} />}
        </>
      )}
      {aba === "adm" && temAlgumDado && (
        <>
          <CustoAdmRito ano={ano} mesRef={mesRef} mesParcial={mesParcial} real={real} realAnt={realAnt} nucleos={nucleos} regime={regime} notaRateio={rateioLigado ? "Depois do rateio do pessoal ADM nos contratos: aqui fica o que sobrou nos núcleos." : undefined} onAbrir={abrirDetalhe} />
          {categoriasAdm && <CustoPorCategoria dados={categoriasAdm} mesChave={mesChave} mesParcial={mesParcial} mesesComDado={mesesComDado} regime={regime} />}
          {quadroPessoalAdm && (
            <PessoalDeOndeVem
              titulo="De onde vem o pessoal dos núcleos ADM"
              subtitulo={`Pessoas lançadas em cada núcleo administrativo${rateioLigado ? ", o rateio ADM que sai para os contratos" : ""} e o que fica no custo ADM, ${periodoTexto}`}
              quadro={quadroPessoalAdm} periodo={periodoTexto} rateioLigado={rateioLigado} rateioDisponivel={mostrarRateioAdm}
              conservacao={conservacao} semConferencia={semConferenciaDoPessoal}
            />
          )}
          {podePessoal && rateioLigado && <DemonstrativosDePessoal mesChave={mesChave} inicial="rateio" rateioAdmAtivo />}
          {nucleos.length > 0 && <CustoPorConta nucleos={nucleos} linhas={linhas} contratosBase={contratosBase} meses={meses} ano={ano} mesRef={mesRef} mesParcial={mesParcial} tipo={tipo} comPessoal={comPessoal} temDado={real.temDado} regime={regime} />}
          <ComposicaoDoResultado titulo="Custo ADM por tipo de custo" linhas={linhasDre} contratos={contratosBase} meses={meses} idx={idxAno} tipo={tipo} opcoes={opcoes} mesParcial={mesParcial} pessoalLiberado={podePessoal} abaInicial="mensal" compacto />
        </>
      )}
      {aba === "carteira" && <Carteira ano={ano} mesRef={mesRef} mesParcial={mesParcial} onAbrir={(c) => mudarUrl({ ccu: c })} podeAbrir={(c) => !!linhaDoCcu(todasLinhas, c)} />}
      {aba === "comercial" && (
        <ComercialRito
          hoje={dados.hoje}
          origem={{
            centros: dados.centros, meses, ano, mesRef, liquida, mesParcial, periodo: periodoTexto, faturamentoDoRito: faturamentoDaEmpresa, recorte,
            onAbrir: (c) => mudarUrl({ ccu: c }), podeAbrir: (c) => !!linhaDoCcu(todasLinhas, c),
            anos, temDadoDoAno: real.temDado, onPeriodo: (a, m) => mudarFiltro({ ano: String(a), mes: String(m + 1), det: null, detm: null }),
          }}
        />
      )}

      {financeira && temAlgumDado && (escopoContratos.length > 0 || (escopoAdm?.length ?? 0) > 0) && (
        <VariacoesDoMes
          contratos={escopoContratos} adm={escopoAdm} custos={contratosBase} meses={meses} tipo={tipo} opcoes={opcoes} mesChave={mesChave} mesParcial={mesParcial} regime={regime}
          rotuloCentro={aba === "adm" ? "núcleo" : escopoAdm ? "centro" : "contrato"} podeAbrir={(c) => !!linhaDoCcu(todasLinhas, c)}
          onAbrirContrato={(c) => mudarUrl({ ccu: c, det: null, detm: null })} onAbrirMetrica={(m) => abrirDetalhe(m, null)}
        />
      )}

      <details className="rounded-2xl border border-gray-100 bg-white p-4 text-[13px] leading-relaxed text-gray-600 shadow-soft">
        <summary className="cursor-pointer text-[13.5px] font-semibold text-gray-800">Como os números são calculados</summary>
        <ul className="mt-3 list-disc space-y-1.5 pl-5">
          <li><b>Filtros:</b> são os do Resultado Operacional, com os mesmos nomes e os mesmos padrões. Com os mesmos critérios os números são os mesmos, e a faixa “Confere com o Resultado Operacional” faz essa conta na própria tela, no mesmo período.</li>
          <li><b>Custo por data de pagamento ou por competência:</b> o botão “Custo por” escolhe em que mês cada custo entra. Pela data de pagamento, cada parcela cai no mês em que foi paga. Pela competência, a compra inteira cai no mês da nota fiscal (vale de 2026 em diante). A receita não muda; muda o mês de cada custo, e portanto o resultado, o custo ADM e o lucro de cada mês.</li>
          <li><b>Faturamento:</b> receita dos contratos no mês (líquida das retenções, ou bruta, conforme o filtro), a mesma da tela Receita e Medição.</li>
          <li><b>Resultado operacional:</b> faturamento menos os custos, os impostos dos contratos e o custo de pessoal dos contratos, antes do custo ADM. É o do módulo Resultado Operacional.</li>
          <li><b>Impostos, cada um no seu lugar:</b> as <b>retenções</b> que o cliente faz nas notas já saem da receita líquida; os <b>impostos dos contratos</b> são o PIS e a COFINS que a empresa paga, divididos entre os contratos pela receita bruta de cada mês; os <b>impostos da empresa</b> (IRPJ, CSLL, IPTU, ITR, parcelamentos, taxas e IR dos sócios) ficam no ADM Financeiro, dentro do custo ADM. Com o filtro “Impostos onde foram lançados” o PIS e a COFINS deixam de ser divididos e cada imposto fica onde o Senior o lançou. Clicar em “Impostos dos contratos” abre o quadro com os três e o total.</li>
          <li><b>Custo de pessoal:</b> é um número só, CLT e PJ somados (folha, encargos, provisões, pró-labore e PJ da sede lançados pelo DP). Ele já traz o timesheet, que leva o custo de cada pessoa para os contratos em que as horas foram aprovadas, e o rateio ADM, que divide o pessoal dos núcleos administrativos entre os contratos. Clicar em “Pessoal” mostra o CLT e o PJ, de onde vem cada parte e em quais contratos está; mais abaixo, o demonstrativo do timesheet e do rateio ADM mostra como o custo foi dividido, mês a mês.</li>
          <li><b>Custo ADM:</b> custos, pessoal e impostos da empresa nos centros administrativos (estrutura da empresa e ADM de área). Com o rateio ADM ligado (como no Resultado Operacional), o pessoal dos núcleos ADM vai para os contratos e aqui fica o que sobrou nos núcleos; sem o rateio, o custo ADM aparece inteiro.</li>
          <li><b>Lucro:</b> resultado operacional menos custo ADM. É o resultado de todos os centros somados, já com os impostos pagos descontados, e fecha com o total da empresa no Resultado Operacional. Imposto ainda não pago não entra. O lucro não muda com o rateio ADM.</li>
          <li><b>Por tipo de custo:</b> a tabela “Da receita ao lucro” abre o resultado nos tipos de conta do Senior, mês a mês (como as visões de setor, contrato e ADM da Plataforma), e a última linha é o mesmo número dos cartões: o lucro na Empresa, o resultado operacional na área e no contrato, o custo ADM (com sinal negativo) na aba Custo ADM.</li>
          <li><b>Gaveta do contrato:</b> clicar no contrato (Por contrato, Carteira ou a origem dos contratos, no Comercial) abre a ficha e a DRE do contrato, mês a mês, nos mesmos critérios da tela.</li>
          <li><b>Comparações:</b> a linha tracejada dos gráficos é a média mensal do ano até o mês de referência. Os cartões comparam com o mês anterior e com o mesmo mês do ano anterior (esta só existe de 2027 em diante, porque a competência e o custo de pessoal do Senior só são confiáveis a partir de 2026). Não há meta digitada: tudo vem do que o Senior já registrou.</li>
          <li><b>Acumulado:</b> de janeiro até o mês de referência. O mês em andamento fica tracejado nos gráficos e só entra no acumulado se for o mês de referência.</li>
          <li><b>Carteira:</b> contratado, medido e saldo de cada contrato vêm da Receita e Medição (pedidos de venda do Senior). A cobertura é o saldo a medir dividido pela média dos últimos 3 meses medidos.</li>
          <li><b>Comercial:</b> propostas e contratos do módulo Comercial, com as mesmas regras do indicador (taxa de fechamento = valor ganho ÷ valor apresentado, contra a meta do módulo).</li>
          <li><b>Origem dos contratos (Comercial):</b> o faturamento de cada contrato vai para o ano em que o contrato foi assinado: a data do contrato inicial no cadastro do Comercial e, para o contrato que não está lá, o início dele no Senior (a tela diz qual das duas valeu). A soma dos anos é o faturamento do Resultado geral, ao centavo. O “mede até” é o saldo a medir dividido pela média dos últimos 3 meses medidos, parando no prazo do contrato (o mais longo entre o inicial e os aditivos): é uma estimativa simples, no ritmo de hoje, que não prevê novos contratos nem aditivos. Este quadro é sempre da empresa inteira: os filtros de área e de cliente não se aplicam a ele.</li>
          <li><b>Contratos sem área:</b> entram na empresa e no lucro, mas não em Engenharia nem em Ambiental até a área ser definida no cadastro.</li>
        </ul>
      </details>

      {selecionado && (financeira || aba === "carteira" || aba === "comercial") && (
        <GavetaDoContrato
          linha={selecionado} meses={meses} ano={ano} mesRef={mesRef} opcoes={opcoes} regime={base} tipo={tipo} mesParcial={mesParcial} hoje={dados.hoje}
          contratosBase={contratosBase} podePessoal={podePessoal} onFechar={() => mudarUrl({ ccu: null })}
        />
      )}

      {detalheMetrica && financeira && !selecionado && (
        <GavetaDeComposicao
          key={`${detalheMetrica}|${detalheParte ?? ""}`} parte={detalheParte}
          metrica={detalheMetrica} mesChave={detalheMes} periodo={detalheAcumulado ? "acumulado" : "mes"} mesesDoAno={mesesDoAno(ano)} temDado={real.temDado}
          contratos={escopoContratos} adm={escopoAdm} custos={contratosBase} meses={meses} tipo={tipo} opcoes={opcoes} mesParcial={mesParcial}
          regime={regime} rotuloBase={rotuloBase} enderecoRO={enderecoRO} impostosNosContratos={impNosContratos} podeAbrir={(c) => !!linhaDoCcu(todasLinhas, c)}
          onAbrirContrato={(c) => mudarUrl({ ccu: c, det: null, detm: null, detp: null })}
          onMes={(m) => mudarUrl({ detm: String(Number(m.slice(5, 7))) })}
          onPeriodo={(pd) => mudarUrl({ detm: pd === "acumulado" ? "acum" : String(mesRef + 1) })}
          onFechar={() => mudarUrl({ det: null, detm: null, detp: null })}
        />
      )}
    </div>
  );
}
