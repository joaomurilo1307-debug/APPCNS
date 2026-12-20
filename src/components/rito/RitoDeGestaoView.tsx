"use client";

// Rito de Gestao: faturamento, resultado operacional, custo ADM e lucro contra as metas do ano, por area e por contrato. Tudo vem dos mesmos motores do Resultado Operacional
// (receita = Receita e Medicao; custo = Custo por Centro de Custo; pessoal = folha, so' com o acesso restrito). So' as metas sao digitadas (aba Metas, gravadas em Configuracao).

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import BotaoExcel from "@/components/BotaoExcel";
import { gravarSelecao } from "@/lib/areas";
import type { BaseMes, ContratoCusto } from "@/lib/custos/agregacao";
import { dataHoraCurta, maiusculaInicial, mesCurto, mesLongo } from "@/lib/custos/formato";
import { abaDeLinhas, type AbaExcel } from "@/lib/exportarExcel";
import { descontarNotasPj, type AjusteNotaPj } from "@/lib/pjs/mesclar";
import { juntarCentros, margemDe, type Opcoes } from "@/lib/resultado/calculo";
import { montarLinhas, type CentroDaApi } from "@/lib/resultado/montar";
import { composicaoAdm, contratosDoAno, derivarMetas, mesesDoAno, pareto, realizadoDoAno, somar, ultimoMesComDado } from "@/lib/rito/calculos";
import { ANO_MINIMO, anoValido, metasPreenchidas, metasVazias, ROTULO_AREA_RITO, type MetasGravadas } from "@/lib/rito/metas";
import CustoAdmRito from "./CustoAdmRito";
import MetasEditor from "./MetasEditor";
import PainelGeral, { type FiltroArea } from "./PainelGeral";
import PorContrato from "./PorContrato";
import { Aviso, Segmentado } from "./ui";

type DadosApi = { hoje: string; mesAtual: string; meses: string[]; centros: CentroDaApi[]; podePessoal: boolean; mesesComFolha: string[]; pessoalAtualizadoEm: string | null; notasPj?: AjusteNotaPj[]; selecaoAtiva?: number | null; medicaoAtualizadaEm: string | null; faturamentoErro: string | null };
type DadosCusto = { contratos: ContratoCusto[]; meses: string[]; temCompetencia?: boolean; atualizacao: { ultimaOk: { finalizadoEm: string | null } | null; emCurso: unknown | null } };
type RespostaMetas = { metas: MetasGravadas; podeEditar: boolean };
type Carga<T> = { estado: "carregando" } | { estado: "erro"; mensagem: string } | { estado: "ok"; dados: T };
type Aba = "geral" | "contratos" | "adm" | "metas";

const ABAS: ReadonlyArray<{ id: Aba; rotulo: string }> = [
  { id: "geral", rotulo: "Resultado geral" },
  { id: "contratos", rotulo: "Por contrato" },
  { id: "adm", rotulo: "Custo ADM" },
  { id: "metas", rotulo: "Metas" },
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
  const [metasCarga, setMetasCarga] = useState<Carga<RespostaMetas>>({ estado: "carregando" });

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
  const carregou = !!dados && !!dadosCusto;
  const temCompetencia = !!dadosCusto?.temCompetencia;
  const base: BaseMes = params.get("base") === "competencia" && temCompetencia ? "competencia" : "pagamento";
  const liquida = params.get("rec") !== "bruta";
  const comPessoal = !!dados?.podePessoal;
  const opcoes: Opcoes = useMemo(() => ({ liquida, comPessoal }), [liquida, comPessoal]);
  const meses = useMemo(() => dados?.meses ?? [], [dados]);
  const mesParcial = dados?.mesAtual ?? "";

  // as linhas sao as do Resultado Operacional, so' que SEM dividir o custo dos nucleos ADM entre os contratos: o custo ADM aparece a parte e o lucro (resultado operacional - custo ADM) fecha com o da empresa
  const contratosCusto = useMemo(() => (dadosCusto ? descontarNotasPj(dadosCusto.contratos, dados?.notasPj ?? []) : []), [dadosCusto, dados]);
  const linhas = useMemo(() => {
    if (!dados || !dadosCusto) return [];
    return juntarCentros(montarLinhas(dados.centros, contratosCusto, dados.meses, { base, tipo: "todos", impostosNosContratos: true, rateioAdmNosContratos: false }));
  }, [dados, dadosCusto, contratosCusto, base]);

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
  const anoParam = Number(params.get("ano"));
  const ano = anos.includes(anoParam) ? anoParam : anoValido(anoDoPadrao) ? anoDoPadrao : anos.includes(anoAtual) ? anoAtual : anos[0] ?? ANO_MINIMO;

  const real = useMemo(() => realizadoDoAno(linhas, meses, ano, opcoes), [linhas, meses, ano, opcoes]);
  // comparacao com o ano anterior: so' existe de 2027 em diante (a competencia e o custo de pessoal so' sao confiaveis a partir de 2026)
  const realAnt = useMemo(() => (anoValido(ano - 1) ? realizadoDoAno(linhas, meses, ano - 1, opcoes) : realizadoDoAno([], [], ano - 1, opcoes)), [linhas, meses, ano, opcoes]);
  const ultimoDoAno = ultimoMesComDado(real.temDado);
  const padraoMes = padraoAte.startsWith(`${ano}-`) ? Number(padraoAte.slice(5, 7)) - 1 : ultimoDoAno >= 0 ? ultimoDoAno : 0;
  const mesParam = Number(params.get("mes")) - 1;
  const mesRef = Number.isInteger(mesParam) && mesParam >= 0 && mesParam <= 11 ? mesParam : padraoMes;
  const mesChave = mesesDoAno(ano)[mesRef];

  const areaParam = params.get("area");
  const area: FiltroArea = areaParam === "ENGENHARIA" || areaParam === "AMBIENTAL" ? areaParam : "todas";
  const abaParam = params.get("aba");
  const aba: Aba = ABAS.find((a) => a.id === abaParam)?.id ?? "geral";

  useEffect(() => {
    if (!carregou) return;
    const c = new AbortController();
    setMetasCarga({ estado: "carregando" });
    buscar<RespostaMetas>(`/api/rito-de-gestao/metas?ano=${ano}`, "Não foi possível carregar as metas do ano.", c.signal).then((d) => setMetasCarga({ estado: "ok", dados: d })).catch((e) => !c.signal.aborted && setMetasCarga({ estado: "erro", mensagem: e.message }));
    return () => c.abort();
  }, [carregou, ano]);

  const metas = metasCarga.estado === "ok" ? metasCarga.dados.metas : null;
  const podeEditar = metasCarga.estado === "ok" && metasCarga.dados.podeEditar;
  const metasDerivadas = useMemo(() => derivarMetas(metas ?? metasVazias(ano)), [metas, ano]);
  const contratos = useMemo(() => contratosDoAno(linhas, meses, ano, mesRef, opcoes, area), [linhas, meses, ano, mesRef, opcoes, area]);
  const nucleos = useMemo(() => composicaoAdm(linhas, meses, ano, mesRef, opcoes), [linhas, meses, ano, mesRef, opcoes]);
  const temAlgumDado = real.temDado.some(Boolean);

  if (api.estado === "erro" || custo.estado === "erro") {
    return <Aviso tom="erro">{api.estado === "erro" ? api.mensagem : custo.estado === "erro" ? custo.mensagem : ""}</Aviso>;
  }
  if (!dados || !dadosCusto) return <Esqueleto />;

  const mesesSemFolha = comPessoal ? mesesDoAno(ano).filter((m, i) => i <= mesRef && real.temDado[i] && m !== mesParcial && !dados.mesesComFolha.includes(m)) : [];
  const semAreaNoAno = somar(real.semArea.faturamento);
  const temSemArea = Math.abs(semAreaNoAno) >= 0.005 || Math.abs(somar(real.semArea.resultado)) >= 0.005;
  const atualizacao = [
    dados.medicaoAtualizadaEm && `receita do Senior de ${dataHoraCurta(dados.medicaoAtualizadaEm)}`,
    dadosCusto.atualizacao.ultimaOk?.finalizadoEm && `custos do Senior de ${dataHoraCurta(dadosCusto.atualizacao.ultimaOk.finalizadoEm)}`,
    comPessoal && dados.pessoalAtualizadoEm && `folha até ${mesCurto(dados.mesesComFolha[dados.mesesComFolha.length - 1] ?? "")}`,
  ].filter(Boolean).join(" · ");

  const exportarTudo = (): AbaExcel[] => {
    const ate = mesRef;
    const nota = `Rito de Gestão ${ano} · até ${mesLongo(mesChave)} · ${aba === "geral" && area !== "todas" ? `área ${ROTULO_AREA_RITO[area]} · ` : ""}receita ${liquida ? "líquida (após retenções)" : "bruta"} · custo por ${base === "competencia" ? "competência" : "data de pagamento"} · ${comPessoal ? "com custo de pessoal" : "SEM custo de pessoal (sem acesso)"}${dados.selecaoAtiva ? ` · filtro de contratos ativo (${dados.selecaoAtiva})` : ""}`;
    const mesesAno = mesesDoAno(ano);
    const dado = (i: number, v: number): number | null => (real.temDado[i] ? v : null);
    let geral: (string | number | null)[][];
    if (area === "todas") {
      const e = real.empresa, m = metasDerivadas.empresa;
      geral = [["Mês", "Faturamento realizado", "Faturamento meta", "Resultado operacional realizado", "Resultado operacional meta", "Custo ADM realizado", "Custo ADM meta", "Lucro realizado", "Lucro meta"]];
      mesesAno.forEach((mes, i) => geral.push([mesCurto(mes), dado(i, e.faturamento[i]), m.faturamento[i], dado(i, e.resultado[i]), m.resultado[i], dado(i, e.custoAdm[i]), m.custoAdm[i], dado(i, e.lucro[i]), m.lucro[i]]));
      geral.push([`Acumulado até ${mesCurto(mesChave)}`, somar(e.faturamento.slice(0, ate + 1)), somar(m.faturamento.slice(0, ate + 1)), somar(e.resultado.slice(0, ate + 1)), somar(m.resultado.slice(0, ate + 1)), somar(e.custoAdm.slice(0, ate + 1)), somar(m.custoAdm.slice(0, ate + 1)), somar(e.lucro.slice(0, ate + 1)), somar(m.lucro.slice(0, ate + 1))]);
    } else {
      const s = real.areas[area], m = metasDerivadas.areas[area];
      geral = [["Mês", "Faturamento realizado", "Faturamento meta", "Resultado operacional realizado", "Resultado operacional meta", "Margem realizada", "Margem meta"]];
      mesesAno.forEach((mes, i) => geral.push([mesCurto(mes), dado(i, s.faturamento[i]), m.faturamento[i], dado(i, s.resultado[i]), m.resultado[i], real.temDado[i] ? margemDe(s.resultado[i], s.faturamento[i]) : null, margemDe(m.resultado[i], m.faturamento[i])]));
      const f = somar(s.faturamento.slice(0, ate + 1)), r = somar(s.resultado.slice(0, ate + 1)), fm = somar(m.faturamento.slice(0, ate + 1)), rm = somar(m.resultado.slice(0, ate + 1));
      geral.push([`Acumulado até ${mesCurto(mesChave)}`, f, fm, r, rm, margemDe(r, f), margemDe(rm, fm)]);
    }
    const ordenados = [...contratos].sort((a, b) => b.acumulado - a.acumulado);
    const faixas = new Map(pareto(ordenados.map((c) => ({ chave: c.codccu, valor: c.acumulado }))).map((p) => [p.chave, p] as const));
    const porContrato: (string | number | null)[][] = [["Contrato", "CCU", "Cliente", "Área", ...mesesAno.map((m) => mesCurto(m)), "Acumulado", "Faturamento acumulado", "Margem", "Curva ABC", "Participação"]];
    for (const c of ordenados) {
      const p = faixas.get(c.codccu);
      porContrato.push([c.nome, c.codccu, c.cliente, c.area === "ENGENHARIA" || c.area === "AMBIENTAL" ? ROTULO_AREA_RITO[c.area] : "Sem área", ...c.resultado.map((v, i) => dado(i, v)), c.acumulado, c.baseAcumulada, c.margem, p?.faixa ?? "", p ? p.participacao : null]);
    }
    const adm: (string | number | null)[][] = [["Núcleo", "CCU", "Pertence a", ...mesesAno.map((m) => mesCurto(m)), "Acumulado", "Participação"]];
    for (const n of nucleos) adm.push([n.nome, n.codccu, n.deArea ? ROTULO_PARTE[n.deArea] ?? "Estrutura da empresa" : "Estrutura da empresa", ...n.total.map((v, i) => dado(i, v)), n.acumulado, n.participacao]);
    adm.push(["Custo ADM (total)", "", "", ...real.empresa.custoAdm.map((v, i) => dado(i, v)), somar(real.empresa.custoAdm.slice(0, ate + 1)), null]);
    adm.push(["Meta (teto)", "", "", ...metasDerivadas.empresa.custoAdm, somar(metasDerivadas.empresa.custoAdm.slice(0, ate + 1)), null]);
    const pct = { "Margem": "percentual", "Margem realizada": "percentual", "Margem meta": "percentual", "Participação": "percentual" } as const;
    return [abaDeLinhas("Resultado geral", geral, nota, true, pct), abaDeLinhas("Por contrato", porContrato, nota, false, pct), abaDeLinhas("Custo ADM", adm, nota, false, pct)];
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-gray-900">Rito de Gestão</h1>
          <p className="mt-1 max-w-3xl text-[14px] leading-relaxed text-gray-500">Faturamento, resultado operacional, custo ADM e lucro contra as metas do ano, por área e por contrato. Os números são os mesmos do Resultado Operacional: o que se digita aqui são só as metas.</p>
        </div>
        <div className="flex items-center gap-3 text-xs text-gray-500">
          {atualizacao && <span className="max-w-md text-right">{atualizacao}</span>}
          <BotaoExcel arquivo={`rito-de-gestao-${ano}`} gerar={exportarTudo} desabilitado={metasCarga.estado !== "ok" || !temAlgumDado} />
        </div>
      </header>

      <section aria-label="Filtros do Rito de Gestão" className="rounded-2xl border border-gray-100 bg-white p-4 shadow-soft">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <Segmentado rotulo="Ano" valor={String(ano)} opcoes={anos.map((a) => ({ id: String(a), rotulo: String(a) }))} onMudar={(v) => mudarUrl({ ano: v, mes: null })} />
            <label className="flex items-center gap-2">
              <span className="text-[11.5px] font-semibold uppercase tracking-wide text-gray-500">Mês de referência</span>
              <select value={mesRef} onChange={(e) => mudarUrl({ mes: String(Number(e.target.value) + 1) })} className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[13px] text-gray-800 focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand">
                {mesesDoAno(ano).map((m, i) => <option key={m} value={i}>{maiusculaInicial(mesLongo(m))}{real.temDado[i] ? (m === mesParcial ? " (em andamento)" : "") : " (sem dados)"}</option>)}
              </select>
            </label>
          </div>
          {(aba === "geral" || aba === "contratos") && (
            <Segmentado<FiltroArea> rotulo="Área" valor={area} onMudar={(v) => mudarUrl({ area: v === "todas" ? null : v })} opcoes={[{ id: "todas", rotulo: "Empresa" }, { id: "ENGENHARIA", rotulo: "Engenharia" }, { id: "AMBIENTAL", rotulo: "Ambiental" }]} />
          )}
          <Segmentado rotulo="Receita" valor={liquida ? "liquida" : "bruta"} onMudar={(v) => mudarUrl({ rec: v === "bruta" ? "bruta" : null })} opcoes={[{ id: "liquida", rotulo: "Líquida", ajuda: "Receita depois das retenções de imposto das notas" }, { id: "bruta", rotulo: "Bruta", ajuda: "Receita das notas, sem descontar as retenções" }]} />
          {temCompetencia && (
            <Segmentado rotulo="Custo por" valor={base} onMudar={(v) => mudarUrl({ base: v === "competencia" ? "competencia" : null })} opcoes={[{ id: "pagamento", rotulo: "Pagamento", ajuda: "Custo no mês em que foi pago" }, { id: "competencia", rotulo: "Competência", ajuda: "Custo no mês a que se refere (vale de 2026 em diante)" }]} />
          )}
        </div>
      </section>

      <div className="space-y-2">
        {!!dados.faturamentoErro && <Aviso tom="atencao">Não foi possível ler a receita do Senior agora, então o faturamento pode estar incompleto. Detalhe: {dados.faturamentoErro}</Aviso>}
        {!!dados.selecaoAtiva && (
          <Aviso tom="atencao">
            O filtro de contratos do topo da página está ligado ({dados.selecaoAtiva} {dados.selecaoAtiva === 1 ? "contrato escolhido" : "contratos escolhidos"}): estes números são só desses contratos, não os da empresa.{" "}
            <button type="button" className="font-semibold underline" onClick={() => { gravarSelecao(null); window.location.reload(); }}>Ver todos os contratos</button>
          </Aviso>
        )}
        {!dados.podePessoal && <Aviso tom="atencao">Você não tem acesso ao custo de pessoal: o resultado operacional, o custo ADM e o lucro mostrados aqui estão sem a folha e por isso aparecem diferentes das metas. Peça ao administrador a liberação de Custo de pessoal.</Aviso>}
        {mesesSemFolha.length > 0 && <Aviso tom="atencao">A folha ainda não foi carregada em {mesesSemFolha.map((m) => mesCurto(m)).join(", ")}: nesses meses o custo de pessoal está zerado, então o resultado operacional e o lucro aparecem acima do real e o custo ADM abaixo.</Aviso>}
        {temSemArea && aba !== "metas" && <Aviso tom="info">Há contratos sem área no cadastro: {semAreaNoAno !== 0 ? `${semAreaNoAno.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} de faturamento em ${ano} ` : ""}entram nos números da empresa, mas não em Engenharia nem em Ambiental. Defina a área em Contratos para separar.</Aviso>}
        {metas && !metasPreenchidas(metas) && aba !== "metas" && (
          <Aviso tom="info">
            As metas de {ano} ainda não foram cadastradas: os painéis mostram só o realizado, sem comparação.{" "}
            {podeEditar ? <button type="button" className="font-semibold underline" onClick={() => mudarUrl({ aba: "metas" })}>Cadastrar as metas</button> : "Peça a quem tem o nível Editar neste módulo para cadastrar."}
          </Aviso>
        )}
      </div>

      <Segmentado<Aba> valor={aba} onMudar={(v) => mudarUrl({ aba: v === "geral" ? null : v })} opcoes={ABAS} />

      {metasCarga.estado === "carregando" && <Esqueleto />}
      {metasCarga.estado === "erro" && <Aviso tom="erro">{metasCarga.mensagem}</Aviso>}
      {metasCarga.estado === "ok" && aba === "metas" && (
        <MetasEditor
          key={`${ano}-${metasCarga.dados.metas.atualizadoEm ?? "novo"}`} ano={ano} metas={metasCarga.dados.metas} podeEditar={metasCarga.dados.podeEditar}
          onSalvou={(m) => setMetasCarga((anterior) => (anterior.estado === "ok" ? { estado: "ok", dados: { ...anterior.dados, metas: m } } : anterior))}
        />
      )}
      {metasCarga.estado === "ok" && aba !== "metas" && !temAlgumDado && (
        <Aviso tom="info">Ainda não há realizado em {ano}: os números entram assim que o Senior trouxer receita e custo do ano. As metas já podem ser cadastradas na aba Metas.</Aviso>
      )}
      {metasCarga.estado === "ok" && aba === "geral" && temAlgumDado && (
        <>
          {area !== "todas" && <Aviso tom="info">Na visão por área aparecem faturamento, resultado operacional e margem. O custo ADM e o lucro são da empresa: escolha Empresa no filtro de área para vê-los.</Aviso>}
          <PainelGeral ano={ano} mesRef={mesRef} mesParcial={mesParcial} area={area} real={real} realAnt={realAnt} metas={metasDerivadas} />
        </>
      )}
      {metasCarga.estado === "ok" && aba === "contratos" && temAlgumDado && <PorContrato ano={ano} mesRef={mesRef} mesParcial={mesParcial} area={area} contratos={contratos} temDado={real.temDado} metas={metasDerivadas} />}
      {metasCarga.estado === "ok" && aba === "adm" && temAlgumDado && <CustoAdmRito ano={ano} mesRef={mesRef} mesParcial={mesParcial} real={real} realAnt={realAnt} metas={metasDerivadas} nucleos={nucleos} />}

      <details className="rounded-2xl border border-gray-100 bg-white p-4 text-[13px] leading-relaxed text-gray-600 shadow-soft">
        <summary className="cursor-pointer text-[13.5px] font-semibold text-gray-800">Como os números são calculados</summary>
        <ul className="mt-3 list-disc space-y-1.5 pl-5">
          <li><b>Faturamento:</b> receita dos contratos no mês (líquida das retenções, ou bruta, conforme o filtro), a mesma da tela Receita e Medição.</li>
          <li><b>Resultado operacional:</b> faturamento menos custos e pessoal dos contratos, antes do custo ADM. Os impostos da empresa entram nos contratos (PIS e COFINS pela receita), como no Resultado Operacional.</li>
          <li><b>Custo ADM:</b> custos e pessoal dos centros administrativos (estrutura da empresa e ADM de área), mais os impostos que ficam nesses centros. A meta é um teto: ficar abaixo dela é bom.</li>
          <li><b>Lucro:</b> resultado operacional menos custo ADM. É o resultado de todos os centros somados e fecha ao centavo com o total da empresa no Resultado Operacional.</li>
          <li><b>Meta:</b> o faturamento e a margem de cada área e o custo ADM são digitados na aba Metas. O resultado operacional da meta é o faturamento vezes a margem, e o lucro da meta é o resultado operacional menos o custo ADM.</li>
          <li><b>Acumulado:</b> de janeiro até o mês de referência. O mês em andamento fica hachurado e só entra no acumulado se for o mês de referência.</li>
          <li><b>Contratos sem área:</b> entram na empresa e no lucro, mas não em Engenharia nem em Ambiental até a área ser definida no cadastro.</li>
        </ul>
      </details>
    </div>
  );
}
