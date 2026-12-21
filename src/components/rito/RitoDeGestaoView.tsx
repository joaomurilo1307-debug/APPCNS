"use client";

// Rito de Gestao: a visao da diretoria, nos graficos que a Plataforma de Gestao ja usava, montada SO com o que os modulos Contratos, Financeiro e Comercial ja tem (tudo lido do Senior).
// Nada e' digitado aqui e nada vem de planilha: faturamento, resultado operacional, custo ADM e lucro saem dos mesmos motores do Resultado Operacional (receita = Receita e Medicao;
// custo = Custo por Centro de Custo; pessoal = folha, so' com o acesso restrito); a carteira vem da Receita e Medicao e o comercial vem do modulo Comercial.
// Os filtros sao os do Resultado Operacional (mesmos nomes na URL, mesmos padroes), entao com os mesmos criterios os numeros sao os mesmos; a faixa "Confere com o Resultado Operacional"
// faz essa conta na tela. O custo pode ser visto por data de pagamento ou por competencia.

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import BotaoExcel from "@/components/BotaoExcel";
import ComposicaoDoResultado from "@/components/resultado/ComposicaoDoResultado";
import { gravarSelecao } from "@/lib/areas";
import { contratosNaBase, type ContratoCusto } from "@/lib/custos/agregacao";
import { dataHoraCurta, mesCurto, mesLongo } from "@/lib/custos/formato";
import { abaDeLinhas, type AbaExcel } from "@/lib/exportarExcel";
import { descontarNotasPj, type AjusteNotaPj } from "@/lib/pjs/mesclar";
import { CENTROS_JUNTOS, juntarCentros, margemDe, type Opcoes } from "@/lib/resultado/calculo";
import { montarLinhas, type CentroDaApi } from "@/lib/resultado/montar";
import { ANO_MINIMO, ROTULO_AREA_RITO, anoValido, composicaoAdm, contratosDoAno, mesesDoAno, pareto, realizadoDoAno, resumirNumero, rotuloDoMesNaPlanilha, somar, textoDoPeriodo, ultimoMesComDado } from "@/lib/rito/calculos";
import { conferirComResultadoOperacional } from "@/lib/rito/conferencia";
import { enderecoDoResultadoOperacional, filtrosAlterados, lerFiltros } from "@/lib/rito/filtros";
import { indicesDoAnoAteOMes, linhaDoCcu } from "@/lib/rito/gaveta";
import { ponteDoAno } from "@/lib/rito/ponte";
import Carteira from "./Carteira";
import ComercialRito from "./ComercialRito";
import ConferenciaRO from "./ConferenciaRO";
import CustoAdmRito from "./CustoAdmRito";
import FiltrosDoRito from "./FiltrosDoRito";
import GavetaDoContrato from "./GavetaDoContrato";
import PainelGeral from "./PainelGeral";
import PorContrato from "./PorContrato";
import { Aviso, Segmentado } from "./ui";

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
    const montadas = montarLinhas(dados.centros, contratosCusto, dados.meses, { base, tipo, impostosNosContratos: impNosContratos, rateioAdmNosContratos: rateioAdmNos });
    return juntar ? juntarCentros(montadas) : montadas;
  }, [dados, dadosCusto, contratosCusto, base, tipo, impNosContratos, rateioAdmNos, juntar]);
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
  const passosDaPonte = useMemo(() => ponteDoAno(contratosDoEscopo, admDoEscopo, idxAno, opcoes), [contratosDoEscopo, admDoEscopo, idxAno, opcoes]);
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
      },
    });
  }, [linhas, idxAno, opcoes, area, cliente, real, mesRef, recorte]);
  // Gaveta do contrato (?ccu=): so' contrato (o ADM nao tem), pelo proprio CCU ou, no 210 e no 230, pela linha 210+230
  const selecionado = useMemo(() => linhaDoCcu(todasLinhas, params.get("ccu")), [todasLinhas, params]);
  const temAlgumDado = real.temDado.some(Boolean);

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
    { id: "receita", texto: liquida ? "Receita líquida" : "Receita bruta", destaque: false },
    ...(tipo !== "todos" ? [{ id: "tipo", texto: tipo === "proprio" ? "Só custos próprios" : "Só custos reembolsáveis", destaque: false }] : []),
    { id: "pessoal", texto: podePessoal ? (comPessoal ? "Com pessoal" : "Antes do pessoal") : "Sem acesso ao pessoal", destaque: false },
    ...(mostrarRateioAdm && comPessoal ? [{ id: "rateio", texto: rateioAdmNos ? "Com rateio ADM" : "Sem rateio ADM", destaque: false }] : []),
    ...(mostrarImpostos ? [{ id: "impostos", texto: impNosContratos ? "Impostos nos contratos" : "Impostos onde foram lançados", destaque: false }] : []),
    ...(area !== "todas" ? [{ id: "area", texto: `Área ${ROTULO_AREA_RITO[area]}`, destaque: false }] : []),
    ...(cliente ? [{ id: "cliente", texto: `Cliente ${cliente}`, destaque: false }] : []),
  ];

  const exportarTudo = (): AbaExcel[] => {
    const ate = mesRef;
    const mesesAno = mesesDoAno(ano);
    // o mes em andamento leva asterisco nos titulos (a tela marca "dez*"): os custos dele ainda nao estao completos
    const rotulo = (m: string): string => rotuloDoMesNaPlanilha(m, mesParcial, mesCurto(m));
    const nota = `Rito de Gestão ${ano} · até ${mesLongo(mesChave)} · ${area !== "todas" ? `área ${ROTULO_AREA_RITO[area]} · ` : ""}${cliente ? `cliente ${cliente} · ` : ""}receita ${liquida ? "líquida (após retenções)" : "bruta"} · custo por ${base === "competencia" ? "competência" : "data de pagamento"} · ${comPessoal ? "com custo de pessoal" : podePessoal ? "antes do custo de pessoal" : "SEM custo de pessoal (sem acesso)"}${rateioLigado ? " · pessoal dos núcleos ADM dividido entre os contratos" : ""}${dados.selecaoAtiva ? ` · filtro de contratos ativo (${dados.selecaoAtiva})` : ""}${mesesAno.includes(mesParcial) ? " · * mês em andamento (os custos dele ainda não estão completos)" : ""}`;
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
      geral = [["Mês", "Faturamento", "Resultado operacional", "Margem"]];
      mesesAno.forEach((mes, i) => geral.push([rotulo(mes), dado(i, s.faturamento[i]), dado(i, s.resultado[i]), real.temDado[i] ? margemDe(s.resultado[i], s.faturamento[i]) : null]));
      geral.push(["Média mensal", fat.media, ro.media, fat.media !== null && ro.media !== null ? margemDe(ro.media, fat.media) : null]);
      geral.push([`Acumulado até ${mesCurto(mesChave)}`, fat.acumulado, ro.acumulado, margemDe(ro.acumulado, fat.acumulado)]);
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
    const pct = { "Margem": "percentual", "Participação": "percentual" } as const;
    return [abaDeLinhas("Resultado geral", geral, nota, true, pct), abaDeLinhas("Por contrato", porContrato, nota, false, pct), abaDeLinhas("Custo ADM", adm, nota, true, pct)];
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

      <Segmentado<Aba> valor={aba} onMudar={(v) => mudarUrl({ aba: v === "geral" ? null : v })} opcoes={ABAS} umaLinha />

      {aba !== "comercial" && (
        <FiltrosDoRito
          escopo={aba === "geral" || aba === "contratos" ? "completo" : "contratos"} criterios={financeira}
          ano={ano} anos={anos} mesRef={mesRef} mesesDoAno={mesesDoAno(ano)} temDado={real.temDado} mesParcial={mesParcial}
          padraoAno={padraoAno} padraoMes={padraoMesDoAno} onPeriodo={(a, m) => mudarUrl({ ano: String(a), mes: String(m + 1) })}
          area={area} clientes={clientes} cliente={cliente} filtros={filtros}
          temCompetencia={temCompetencia} podePessoal={podePessoal} mostrarImpostos={mostrarImpostos} mostrarRateioAdm={mostrarRateioAdm} mostrarJuntar={mostrarJuntar}
          alterados={alterados} mudarUrl={mudarUrl}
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

      {financeira && temAlgumDado && <ConferenciaRO conferencia={conferencia} periodo={periodoTexto} enderecoRO={enderecoRO} />}

      <div className="space-y-2">
        {financeira && !!dados.faturamentoErro && <Aviso tom="atencao">Não foi possível ler a receita do Senior agora, então o faturamento pode estar incompleto. Detalhe: {dados.faturamentoErro}</Aviso>}
        {(financeira || aba === "carteira") && !!dados.selecaoAtiva && (
          <Aviso tom="atencao">
            O filtro de contratos está ligado ({dados.selecaoAtiva} {dados.selecaoAtiva === 1 ? "contrato escolhido" : "contratos escolhidos"}): estes números são só desses contratos, não os da empresa.{" "}
            <button type="button" className="font-semibold underline" onClick={() => { gravarSelecao(null); window.location.reload(); }}>Ver todos os contratos</button>
          </Aviso>
        )}
        {financeira && !podePessoal && <Aviso tom="atencao">Você não tem acesso ao custo de pessoal: o resultado operacional, o custo ADM e o lucro mostrados aqui estão sem a folha, então não são os números da empresa. Peça ao administrador a liberação de Custo de pessoal.</Aviso>}
        {financeira && mesesSemFolha.length > 0 && <Aviso tom="atencao">A folha ainda não foi carregada em {mesesSemFolha.map((m) => mesCurto(m)).join(", ")}: nesses meses o custo de pessoal está zerado, então o resultado operacional e o lucro aparecem acima do real e o custo ADM abaixo.</Aviso>}
        {financeira && cliente && <Aviso tom="info">Mostrando só os contratos do cliente <b>{cliente}</b>. O custo ADM e o lucro são da empresa e ficam de fora desta visão. <button type="button" className="font-semibold underline" onClick={() => mudarUrl({ cli: null })}>Ver todos os clientes</button></Aviso>}
        {(aba === "contratos" || aba === "adm") && rateioLigado && (
          <Aviso tom="info">
            O pessoal dos núcleos ADM está <b>dividido entre os contratos</b> ({Math.round((dados.rateioAdm?.pesoPessoas ?? 0.6) * 100)}% pelas pessoas e {100 - Math.round((dados.rateioAdm?.pesoPessoas ?? 0.6) * 100)}% pelo faturamento), como no Resultado Operacional: o resultado de cada contrato já carrega a parte dele e o custo ADM mostra o que sobrou nos núcleos. O lucro da empresa não muda.{" "}
            <button type="button" className="font-semibold underline" onClick={() => mudarUrl({ rad: "0" })}>Ver o custo ADM inteiro (sem rateio)</button>
          </Aviso>
        )}
        {financeira && temSemArea && <Aviso tom="info">Há contratos sem área no cadastro: {semAreaNoAno !== 0 ? `${semAreaNoAno.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} de faturamento em ${ano} ` : ""}entram nos números da empresa, mas não em Engenharia nem em Ambiental. Defina a área em Contratos para separar.</Aviso>}
      </div>

      {financeira && !temAlgumDado && <Aviso tom="info">Ainda não há realizado em {ano}: os números entram assim que o Senior trouxer receita e custo do ano.</Aviso>}
      {aba === "geral" && temAlgumDado && (
        <>
          {recorte && <Aviso tom="info">Nesta visão aparecem faturamento, resultado operacional e margem. O custo ADM e o lucro são da empresa: escolha Empresa (e todos os clientes) para vê-los.</Aviso>}
          <PainelGeral
            ano={ano} mesRef={mesRef} mesParcial={mesParcial} area={area} recorte={recorte} real={real} realAnt={realAnt}
            passos={passosDaPonte} rotuloBase={rotuloBase} regime={regime}
            notaAdm={rateioLigado ? "Depois do rateio do pessoal ADM nos contratos: aqui fica o que sobrou nos núcleos." : undefined}
          />
          <ComposicaoDoResultado
            titulo={!recorte ? "Da receita ao lucro, por tipo de custo · Empresa" : `Da receita ao resultado operacional, por tipo de custo · ${area !== "todas" ? ROTULO_AREA_RITO[area] : `Cliente ${cliente}`}`}
            linhas={linhasDre} contratos={contratosBase} meses={meses} idx={idxAno} tipo={tipo} opcoes={opcoes} mesParcial={mesParcial} pessoalLiberado={podePessoal} abaInicial="mensal" compacto
          />
        </>
      )}
      {aba === "contratos" && temAlgumDado && <PorContrato ano={ano} mesRef={mesRef} mesParcial={mesParcial} area={area} contratos={contratos} temDado={real.temDado} onAbrir={(c) => mudarUrl({ ccu: c })} />}
      {aba === "adm" && temAlgumDado && (
        <>
          <CustoAdmRito ano={ano} mesRef={mesRef} mesParcial={mesParcial} real={real} realAnt={realAnt} nucleos={nucleos} regime={regime} notaRateio={rateioLigado ? "Depois do rateio do pessoal ADM nos contratos: aqui fica o que sobrou nos núcleos." : undefined} />
          <ComposicaoDoResultado titulo="Custo ADM por tipo de custo" linhas={linhasDre} contratos={contratosBase} meses={meses} idx={idxAno} tipo={tipo} opcoes={opcoes} mesParcial={mesParcial} pessoalLiberado={podePessoal} abaInicial="mensal" compacto />
        </>
      )}
      {aba === "carteira" && <Carteira ano={ano} mesRef={mesRef} mesParcial={mesParcial} onAbrir={(c) => mudarUrl({ ccu: c })} podeAbrir={(c) => !!linhaDoCcu(todasLinhas, c)} />}
      {aba === "comercial" && <ComercialRito />}

      <details className="rounded-2xl border border-gray-100 bg-white p-4 text-[13px] leading-relaxed text-gray-600 shadow-soft">
        <summary className="cursor-pointer text-[13.5px] font-semibold text-gray-800">Como os números são calculados</summary>
        <ul className="mt-3 list-disc space-y-1.5 pl-5">
          <li><b>Filtros:</b> são os do Resultado Operacional, com os mesmos nomes e os mesmos padrões. Com os mesmos critérios os números são os mesmos, e a faixa “Confere com o Resultado Operacional” faz essa conta na própria tela, no mesmo período.</li>
          <li><b>Custo por data de pagamento ou por competência:</b> o botão “Custo por” escolhe em que mês cada custo entra. Pela data de pagamento, cada parcela cai no mês em que foi paga. Pela competência, a compra inteira cai no mês da nota fiscal (vale de 2026 em diante). A receita não muda; muda o mês de cada custo, e portanto o resultado, o custo ADM e o lucro de cada mês.</li>
          <li><b>Faturamento:</b> receita dos contratos no mês (líquida das retenções, ou bruta, conforme o filtro), a mesma da tela Receita e Medição.</li>
          <li><b>Resultado operacional:</b> faturamento menos custos e pessoal dos contratos, antes do custo ADM. Os impostos da empresa entram nos contratos (PIS e COFINS pela receita), como no Resultado Operacional.</li>
          <li><b>Custo ADM:</b> custos e pessoal dos centros administrativos (estrutura da empresa e ADM de área), mais os demais impostos pagos pela empresa (IRPJ, CSLL, IPTU e taxas), que ficam no ADM Financeiro. Com o rateio ADM ligado (como no Resultado Operacional), o pessoal dos núcleos ADM vai para os contratos e aqui fica o que sobrou nos núcleos; sem o rateio, o custo ADM aparece inteiro.</li>
          <li><b>Lucro:</b> resultado operacional menos custo ADM. É o resultado de todos os centros somados, já com os impostos pagos descontados (PIS e COFINS nos contratos; IRPJ, CSLL, IPTU e taxas no ADM Financeiro), e fecha com o total da empresa no Resultado Operacional. Imposto ainda não pago não entra. O lucro não muda com o rateio ADM.</li>
          <li><b>Por tipo de custo:</b> a tabela “Da receita ao lucro” abre o resultado nos tipos de conta do Senior, mês a mês (como as visões de setor, contrato e ADM da Plataforma), e a última linha é o mesmo número dos cartões: o lucro na Empresa, o resultado operacional na área e no contrato, o custo ADM (com sinal negativo) na aba Custo ADM.</li>
          <li><b>Gaveta do contrato:</b> clicar no contrato (Por contrato ou Carteira) abre a ficha e a DRE do contrato, mês a mês, nos mesmos critérios da tela.</li>
          <li><b>Comparações:</b> a linha tracejada dos gráficos é a média mensal do ano até o mês de referência. Os cartões comparam com o mês anterior e com o mesmo mês do ano anterior (esta só existe de 2027 em diante, porque a competência e o custo de pessoal do Senior só são confiáveis a partir de 2026). Não há meta digitada: tudo vem do que o Senior já registrou.</li>
          <li><b>Acumulado:</b> de janeiro até o mês de referência. O mês em andamento fica tracejado nos gráficos e só entra no acumulado se for o mês de referência.</li>
          <li><b>Carteira:</b> contratado, medido e saldo de cada contrato vêm da Receita e Medição (pedidos de venda do Senior). A cobertura é o saldo a medir dividido pela média dos últimos 3 meses medidos.</li>
          <li><b>Comercial:</b> propostas e contratos do módulo Comercial, com as mesmas regras do indicador (taxa de fechamento = valor ganho ÷ valor apresentado, contra a meta do módulo).</li>
          <li><b>Contratos sem área:</b> entram na empresa e no lucro, mas não em Engenharia nem em Ambiental até a área ser definida no cadastro.</li>
        </ul>
      </details>

      {selecionado && (financeira || aba === "carteira") && (
        <GavetaDoContrato
          linha={selecionado} meses={meses} ano={ano} mesRef={mesRef} opcoes={opcoes} regime={base} tipo={tipo} mesParcial={mesParcial} hoje={dados.hoje}
          contratosBase={contratosBase} podePessoal={podePessoal} onFechar={() => mudarUrl({ ccu: null })}
        />
      )}
    </div>
  );
}
