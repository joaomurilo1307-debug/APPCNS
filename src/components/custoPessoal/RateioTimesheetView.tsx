"use client";

// Aba "Rateio timesheet" do custo de pessoal (CONFERENCIA): quem tem o timesheet aprovado no mes (CLT e PJ do DP) tem o custo do mes dividido entre os contratos pelas horas.
// Aqui se confere, da hora ao valor: as horas aprovadas de cada pessoa, as horas de cada contrato, o percentual (horas do contrato / horas aprovadas) e o valor que ele leva, alem do que
// cada centro enviou e recebeu e se o total de antes e o de depois sao iguais (tem que ser, ao centavo). So' leitura: nada se altera. Regras em src/lib/timesheet. A lista pessoa a pessoa
// e' dado de remuneracao: abre sob demanda e cada abertura fica na auditoria.

import { useEffect, useMemo, useState } from "react";
import { Cartao, Kpi } from "@/components/custos/ui";
import BotaoExcel from "@/components/BotaoExcel";
import { abaDeLinhas } from "@/lib/exportarExcel";
import { dataHoraCurta, mesCurto, mesLongo, moeda, moedaCompacta, percentual } from "@/lib/custos/formato";
import { GRUPOS_CENTRO, type GrupoCentro } from "@/lib/custoPessoal/escopo";
import { nomeBonito } from "@/lib/custoPessoal/formato";
import type { MesConferido } from "@/lib/timesheet/conferencia";
import { horasTexto, type HorasDoMes, type QuemMovimentou } from "@/lib/timesheet/horas";
import { conferirContratosDoRateio, conferirHorasDosContratos, contratosDoRateio, type PessoaDoRateio } from "@/lib/timesheet/porContrato";

type Movimento = { codccu: string; mes: string; saiu: number; entrou: number; nome: string; grupo: GrupoCentro } & Partial<QuemMovimentou>;
type Resposta = {
  ativo: boolean;
  meses: MesConferido[];
  /** Horas aprovadas por mes (ausente quando a rota nao traz as horas). */
  horas?: HorasDoMes[];
  movimentos: Movimento[];
  info: {
    pessoasRateadas: { clt: number; pj: number };
    semLigacao: number;
    aproximadas: number;
    conflitos: number;
    homonimos: number;
    contratosSemCentro: { nome: string; horas: number }[];
    erro: string | null;
  };
  mesesFechados: string[];
  atualizadoEm: string | null;
};

/** Soma em centavos inteiros (sem ruido de ponto flutuante). */
const somar = (xs: ReadonlyArray<number>) => xs.reduce((s, v) => s + Math.round(v * 100), 0) / 100;
const rotuloDoGrupo = (g: GrupoCentro) => GRUPOS_CENTRO.find((x) => x.id === g)?.rotulo ?? "";
const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const horasDecimais = (minutos: number) => Math.round((minutos / 60) * 100) / 100;
const pessoasTexto = (n: number) => `${n} ${n === 1 ? "pessoa" : "pessoas"}`;

export default function RateioTimesheetView({ embutido = false, mesInicial = null }: { embutido?: boolean; mesInicial?: string | null }) {
  const [dados, setDados] = useState<Resposta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [mesEscolhido, setMesEscolhido] = useState<string | null>(null);
  const [pessoas, setPessoas] = useState<{ mes: string; lista: PessoaDoRateio[] } | null>(null);
  const [abrindo, setAbrindo] = useState(false);
  const [erroPessoas, setErroPessoas] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [modoDaLista, setModoDaLista] = useState<"pessoa" | "contrato">("pessoa");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/custo-pessoal/rateio-timesheet", { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (controller.signal.aborted) return;
        if (!r.ok) return setErro(j.error || "Não foi possível carregar o rateio do timesheet.");
        setDados(j as Resposta);
      })
      .catch(() => !controller.signal.aborted && setErro("Não foi possível carregar o rateio do timesheet."));
    return () => controller.abort();
  }, []);

  const mes: MesConferido | null = useMemo(() => {
    if (!dados || dados.meses.length === 0) return null;
    const comDivisao = dados.meses.filter((m) => m.pessoasClt + m.pessoasPj > 0);
    return dados.meses.find((m) => m.mes === mesEscolhido) ?? dados.meses.find((m) => m.mes === mesInicial) ?? comDivisao[comDivisao.length - 1] ?? dados.meses[dados.meses.length - 1];
  }, [dados, mesEscolhido, mesInicial]);

  const movimentos = useMemo(() => {
    if (!dados || !mes) return [];
    return dados.movimentos
      .filter((m) => m.mes === mes.mes)
      .sort((a, b) => Math.max(b.saiu, b.entrou) - Math.max(a.saiu, a.entrou) || a.nome.localeCompare(b.nome, "pt-BR"));
  }, [dados, mes]);

  if (erro) return <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800">{erro}</div>;
  if (!dados) return <div className="space-y-4" aria-busy><div className="h-28 animate-pulse rounded-2xl bg-gray-200/70" /><div className="h-72 animate-pulse rounded-2xl bg-gray-200/70" /></div>;

  const info = dados.info;
  const explicacao = (
    <div className="space-y-2 text-[13.5px] leading-relaxed text-gray-700">
      <p>
        <b>Como funciona:</b> quem tem o timesheet aprovado no mês (CLT e PJ do DP) tem o custo do mês dividido entre os contratos, na proporção das horas lançadas em cada um: <b>valor do contrato = custo da pessoa × horas no contrato ÷ horas aprovadas no mês</b>. Quem não tem timesheet aprovado fica no centro de custo de origem.
      </p>
      <p>
        {embutido ? "Aqui" : "Esta aba"} mostra, mês a mês, da hora ao valor: as horas de cada pessoa, o percentual de cada contrato, o que cada centro enviou e recebeu, e se o total de antes e o de depois é o mesmo, ao centavo. O custo dos núcleos ADM de quem <b>não</b> faz timesheet tem outra regra: {embutido ? <>o <b>Rateio ADM</b>, na outra parte deste demonstrativo.</> : <>aba <b>Rateio ADM</b>.</>}
      </p>
    </div>
  );

  if (!mes || !dados.ativo) {
    return (
      <Cartao titulo="Rateio timesheet" subtitulo="Conferência da divisão do custo de pessoal pelas horas aprovadas">
        {explicacao}
        {info.erro && <p role="alert" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-[13px] text-amber-900">O timesheet não pôde ser lido ({info.erro}): o custo segue sem divisão.</p>}
        <p className="mt-4 rounded-xl border border-dashed border-gray-200 px-5 py-8 text-center text-sm text-gray-500">Ainda não há timesheet aprovado carregado: nenhum custo foi dividido pelas horas.</p>
      </Cartao>
    );
  }

  const aberto = !dados.mesesFechados.includes(mes.mes);
  const diferencaZero = Math.abs(mes.diferenca) < 0.005;
  const totSaiu = somar(movimentos.map((m) => m.saiu));
  const totEntrou = somar(movimentos.map((m) => m.entrou));
  const saldoFecha = Math.abs(totSaiu - totEntrou) < 0.005;
  const totais = {
    dividido: somar(dados.meses.map((m) => m.custoDividido)),
    antes: somar(dados.meses.map((m) => m.antes)),
    depois: somar(dados.meses.map((m) => m.depois)),
    diferenca: somar(dados.meses.map((m) => m.diferenca)),
  };
  const hMes = dados.horas?.find((h) => h.mes === mes.mes) ?? null;
  const lista = pessoas && pessoas.mes === mes.mes ? pessoas.lista : null;
  const filtro = semAcento(busca.trim());
  const listaVisivel = lista ? lista.filter((p) => !filtro || semAcento(p.nome).includes(filtro)) : [];
  // a mesma lista, contrato a contrato (so' as pessoas da busca): o que cada contrato recebeu, de quem, com as horas e a parte das horas
  const contratosDaLista = contratosDoRateio(listaVisivel);
  const conferenciaDosContratos = conferirContratosDoRateio(listaVisivel);
  const conferenciaDasHoras = conferirHorasDosContratos(listaVisivel);
  const horasDosContratosTotal = contratosDaLista.reduce((s, c) => s + (c.minutos ?? 0), 0);
  const horasTextoCheio = (h: number) => `${h.toLocaleString("pt-BR")} h`;
  const pendencias = info.contratosSemCentro.length > 0 || info.semLigacao > 0 || info.homonimos > 0 || info.aproximadas > 0 || info.conflitos > 0;

  const abrirPessoas = () => {
    setAbrindo(true);
    setErroPessoas(null);
    const alvo = mes.mes;
    fetch(`/api/custo-pessoal/rateio-timesheet/pessoas?mes=${alvo}`, { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || "Não foi possível abrir a lista pessoa a pessoa.");
        setPessoas({ mes: alvo, lista: j.pessoas as PessoaDoRateio[] });
      })
      .catch((e) => setErroPessoas(e instanceof Error ? e.message : "Não foi possível abrir a lista pessoa a pessoa."))
      .finally(() => setAbrindo(false));
  };

  const abasExcel = () => {
    const resumo: (string | number)[][] = [["Mês", "Pessoas CLT divididas", "Pessoas PJ divididas", "Horas aprovadas", "Custo dividido", "Total antes do rateio", "Total depois do rateio", "Diferença"]];
    const minutosDoMes = (chave: string) => dados.horas?.find((h) => h.mes === chave)?.minutos;
    for (const m of dados.meses) {
      const hm = minutosDoMes(m.mes);
      resumo.push([mesCurto(m.mes), m.pessoasClt, m.pessoasPj, hm !== undefined ? horasDecimais(hm) : "", m.custoDividido, m.antes, m.depois, m.diferenca]);
    }
    resumo.push(["TOTAL", "", "", "", totais.dividido, totais.antes, totais.depois, totais.diferenca]);
    const centros: (string | number)[][] = [["Mês", "Centro de custo", "CCU", "Grupo", "Enviou", "Recebeu", "Saldo (recebeu − enviou)", "Pessoas que enviaram", "Pessoas que receberam", "Horas lançadas (de quem recebeu)"]];
    for (const m of dados.movimentos) centros.push([mesCurto(m.mes), m.nome, m.codccu, rotuloDoGrupo(m.grupo), m.saiu, m.entrou, Math.round((m.entrou - m.saiu) * 100) / 100, m.pessoasSairam ?? "", m.pessoasEntraram ?? "", m.minutosEntraram !== undefined ? horasDecimais(m.minutosEntraram) : ""]);
    const abas = [
      abaDeLinhas("Resumo por mês", resumo, "Rateio do timesheet · custo de pessoal (CLT com pró-labore e PJ do DP) antes e depois da divisão pelas horas aprovadas. A diferença tem que ser 0,00. Horas em horas decimais.", true),
      abaDeLinhas("Centros", centros, "O que cada centro de custo enviou e recebeu pela divisão do timesheet (por pessoa; não compensa pessoas diferentes). Horas em horas decimais."),
    ];
    if (lista) {
      const linhas: (string | number)[][] = [["Mês", "Pessoa", "Tipo", "Custo do mês", "Horas aprovadas no mês", "Estava em", "Foi dividido em", "Horas no centro", "% das horas", "Valor no centro"]];
      for (const p of lista) {
        const origem = p.origem.map((o) => `${o.nome} (${moeda(o.valor)})`).join(" + ");
        const total = typeof p.minutos === "number" ? p.minutos : 0;
        for (const x of p.partes) linhas.push([mesCurto(pessoas!.mes), nomeBonito(p.nome), p.tipo, p.total, total > 0 ? horasDecimais(total) : "", origem, `${x.nome} (CCU ${x.codccu})`, typeof x.minutos === "number" ? horasDecimais(x.minutos) : "", total > 0 && typeof x.minutos === "number" ? x.minutos / total : x.pct, x.valor]);
      }
      abas.push(abaDeLinhas("Pessoa a pessoa", linhas, `Pessoa a pessoa em ${mesLongo(pessoas!.mes)}. Valor = custo do mês × horas no centro ÷ horas aprovadas. Horas em horas decimais. Dado de remuneração: uso restrito.`));
      const porContrato: (string | number)[][] = [["Mês", "Contrato", "CCU", "Pessoa", "Tipo", "Horas", "% das horas", "Valor no contrato", "Total do contrato", "Horas do contrato"]];
      for (const c of contratosDoRateio(lista)) for (const x of c.pessoas) porContrato.push([mesCurto(pessoas!.mes), c.nome, c.codccu, nomeBonito(x.nome), x.tipo, typeof x.minutos === "number" ? horasDecimais(x.minutos) : "", x.pctHoras ?? x.pct, x.valor, c.total, typeof c.minutos === "number" ? horasDecimais(c.minutos) : ""]);
      abas.push(abaDeLinhas("Contrato a contrato", porContrato, `Contrato a contrato em ${mesLongo(pessoas!.mes)}: quem teve o custo dividido para cada contrato. Horas em horas decimais. Dado de remuneração: uso restrito.`));
    }
    return abas;
  };

  return (
    <div className="space-y-5">
      <Cartao
        titulo="Rateio timesheet"
        subtitulo={embutido ? "O custo de pessoal dividido pelas horas aprovadas no timesheet. Já vale no Pessoal dos contratos, aqui e no Resultado Operacional." : "Conferência: o custo de pessoal dividido pelas horas aprovadas no timesheet. Já vale nas telas de custo e no Resultado Operacional."}
        acao={<BotaoExcel arquivo="rateio-timesheet-custo-de-pessoal" gerar={abasExcel} />}
      >
        {explicacao}
        <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-3 border-t border-gray-100 pt-4">
          <label className="text-[12px] font-semibold uppercase tracking-wide text-gray-500">
            Mês
            <select value={mes.mes} onChange={(e) => setMesEscolhido(e.target.value)} className="mt-1 block rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[13.5px] font-normal normal-case text-gray-800 focus:border-brand focus:outline-none">
              {dados.meses.map((m) => <option key={m.mes} value={m.mes}>{mesLongo(m.mes).replace(" de ", " ")}{dados.mesesFechados.includes(m.mes) ? "" : " (em aberto)"}</option>)}
            </select>
          </label>
          <p className="pb-1.5 text-[13px] text-gray-600">
            No total: <b>{info.pessoasRateadas.clt}</b> CLT e <b>{info.pessoasRateadas.pj}</b> PJ com custo dividido (pessoa × mês).
          </p>
          {dados.atualizadoEm && <p className="pb-1.5 text-xs text-gray-500">Folha do Senior de {dataHoraCurta(dados.atualizadoEm)}</p>}
        </div>
        {info.erro && <p role="alert" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-[13px] text-amber-900">O timesheet teve um problema na leitura ({info.erro}): o custo pode estar sem divisão.</p>}
      </Cartao>

      {aberto && <div role="status" className="rounded-2xl border border-gray-200 bg-gray-50 px-5 py-3 text-[13px] text-gray-700">{mesLongo(mes.mes)} está em aberto: a folha e o timesheet ainda podem mudar.</div>}

      <div className={`grid grid-cols-2 gap-3 ${hMes ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
        <Kpi rotulo={`Custo dividido · ${mesCurto(mes.mes)}`} valor={moedaCompacta(mes.custoDividido)} detalhe={moeda(mes.custoDividido)} destaque />
        <Kpi rotulo="Pessoas divididas" valor={String(mes.pessoasClt + mes.pessoasPj)} detalhe={`${mes.pessoasClt} CLT · ${mes.pessoasPj} PJ`} />
        {hMes && (
          <Kpi
            rotulo="Horas aprovadas"
            valor={horasTexto(hMes.minutos)}
            detalhe={<><span className="block">{horasTexto(hMes.minutosEmContratos)} em contratos</span><span className="block">{horasTexto(hMes.minutosSemCentro)} sem centro de custo</span></>}
          />
        )}
        <Kpi rotulo="Total depois do rateio" valor={moedaCompacta(mes.depois)} detalhe={`antes: ${moeda(mes.antes)}`} />
        <Kpi rotulo="Diferença" valor={moeda(mes.diferenca)} detalhe={diferencaZero ? "fecha ao centavo" : "não fecha: avise o time"} />
      </div>

      <Cartao
        titulo="Pessoa a pessoa e contrato a contrato" subtitulo={`Quem teve o custo dividido em ${mesLongo(mes.mes)}: as horas, o percentual de cada destino e o valor, da pessoa ao contrato · dado de remuneração: uso restrito`}
        acao={lista && lista.length > 0 ? (
          <div className="flex gap-1.5" role="tablist" aria-label="Forma de ver a divisão">
            {([["pessoa", "Por pessoa"], ["contrato", "Por contrato"]] as const).map(([id, rotulo]) => (
              <button key={id} type="button" role="tab" aria-selected={modoDaLista === id} onClick={() => setModoDaLista(id)} className={`rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition ${modoDaLista === id ? "border-brand bg-brand text-white" : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"}`}>{rotulo}</button>
            ))}
          </div>
        ) : undefined}
      >
        {lista === null ? (
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={abrirPessoas} disabled={abrindo} className="rounded-lg border border-gray-200 bg-white px-3.5 py-2 text-[13px] font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60">{abrindo ? "Abrindo…" : `Abrir a lista de ${mesLongo(mes.mes)}`}</button>
            <p className="text-[12px] text-gray-500">Abrir a lista fica registrado na auditoria (como a folha do centro de custo).</p>
            {erroPessoas && <p role="alert" className="w-full rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-[13px] text-red-800">{erroPessoas}</p>}
          </div>
        ) : lista.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-200 px-5 py-6 text-center text-sm text-gray-500">Ninguém teve o custo dividido em {mesLongo(mes.mes)}.</p>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pessoa" aria-label="Buscar pessoa" className="w-64 max-w-full rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[13.5px] focus:border-brand focus:outline-none" />
              <span className="text-[12px] text-gray-500">{listaVisivel.length} de {lista.length} pessoas</span>
            </div>
            {modoDaLista === "pessoa" ? (
            <>
            <div className="overflow-x-auto rounded-xl border border-gray-100">
              <table className="w-full min-w-[760px] text-[13px] tabular-nums" aria-label="Timesheet pessoa a pessoa">
                <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Pessoa e destino do custo</th>
                    <th className="px-2.5 py-2 text-right">Horas</th>
                    <th className="px-2.5 py-2 text-right">% das horas</th>
                    <th className="px-2.5 py-2 text-right">Valor</th>
                    <th className="border-l border-gray-200 px-3 py-2 text-center">Fecha?</th>
                  </tr>
                </thead>
                {listaVisivel.map((p, i) => {
                  const total = typeof p.minutos === "number" ? p.minutos : 0;
                  const temHoras = total > 0;
                  const fechaValor = Math.abs(somar(p.partes.map((x) => x.valor)) - p.total) < 0.005;
                  const fechaHoras = !temHoras || p.partes.reduce((s, x) => s + (x.minutos ?? 0), 0) === total;
                  const fecha = fechaValor && fechaHoras;
                  return (
                    <tbody key={`${p.tipo}|${p.nome}|${i}`} data-pessoa={p.nome} className="border-t-2 border-gray-200">
                      <tr className="bg-gray-50/70 align-top">
                        <td className="px-3 py-2">
                          <span className="font-semibold text-gray-900">{nomeBonito(p.nome)}</span>
                          <span className="ml-2 rounded-full bg-white px-2 py-0.5 text-[11px] text-gray-500 ring-1 ring-gray-200">{p.tipo}</span>
                          <div className="mt-0.5 text-[12px] text-gray-500">Custo do mês em {p.origem.map((o) => `${o.nome} (${moeda(o.valor)})`).join(" + ")}</div>
                        </td>
                        <td className="px-2.5 py-2 text-right font-semibold text-gray-900">{temHoras ? horasTexto(total) : "–"}</td>
                        <td className="px-2.5 py-2 text-right font-semibold text-gray-900">{temHoras ? percentual(1, 2) : ""}</td>
                        <td className="px-2.5 py-2 text-right font-semibold text-gray-900">{moeda(p.total)}</td>
                        <td className={`border-l border-gray-200 px-3 py-2 text-center font-semibold ${fecha ? "text-emerald-700" : "text-red-700"}`}>{fecha ? "sim" : "não"}</td>
                      </tr>
                      {p.partes.map((x) => {
                        const semCentro = x.minutosSemCentro ?? 0;
                        return (
                          <tr key={x.codccu} data-destino={x.codccu} className="border-t border-gray-100 align-top text-gray-700">
                            <td className="py-1.5 pl-8 pr-3">
                              <span aria-hidden="true" className="mr-1.5 text-gray-300">↳</span>
                              {x.nome}
                              <span className="ml-2 text-[11px] text-gray-400">CCU {x.codccu}</span>
                              {semCentro > 0 && <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-800">inclui {horasTexto(semCentro)} sem centro de custo</span>}
                            </td>
                            <td className="px-2.5 py-1.5 text-right">{temHoras ? horasTexto(x.minutos ?? 0) : "–"}</td>
                            <td className="px-2.5 py-1.5 text-right">{temHoras ? percentual((x.minutos ?? 0) / total, 2) : percentual(x.pct, 2)}</td>
                            <td className="px-2.5 py-1.5 text-right">{moeda(x.valor)}</td>
                            <td className="border-l border-gray-100" />
                          </tr>
                        );
                      })}
                    </tbody>
                  );
                })}
              </table>
            </div>
            <p className="mt-3 text-[12px] leading-snug text-gray-500">
              Em cada pessoa, a linha de cima é o total (horas aprovadas no mês, 100% e o custo do mês) e as de baixo são os destinos: <b>valor = custo do mês × horas do destino ÷ horas aprovadas</b>. &quot;Fecha?&quot; = as horas somam o total e os valores somam o custo da pessoa, ao centavo. Horas sem centro de custo (férias, atestados, atividades sem contrato) ficam onde o custo já estava. Percentuais com 2 casas (a conta usa as horas exatas); o centavo que sobra da divisão vai para o destino de maior resto, e a soma é sempre o custo.
            </p>
            </>
            ) : (
            <>
              <div className="overflow-x-auto rounded-xl border border-gray-100">
                <table className="w-full min-w-[760px] text-[13px] tabular-nums" aria-label="Timesheet contrato a contrato">
                  <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="px-3 py-2 text-left">Contrato</th>
                      <th className="px-2.5 py-2 text-left">Pessoas que tiveram o custo dividido para ele</th>
                      <th className="px-2.5 py-2 text-right">Horas</th>
                      <th className="border-l border-gray-200 px-3 py-2 text-right">Recebeu pelo timesheet</th>
                    </tr>
                  </thead>
                  <tbody>
                    {contratosDaLista.map((c) => (
                      <tr key={c.codccu} data-ccu={c.codccu} className="border-t border-gray-100 align-top">
                        <td className="px-3 py-1.5"><span className="font-medium text-gray-900">{c.nome}</span><span className="ml-2 text-[11px] text-gray-400">CCU {c.codccu}</span><span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-500">{pessoasTexto(c.pessoas.length)}</span></td>
                        <td className="px-2.5 py-1.5 text-[12.5px] text-gray-700">
                          {c.pessoas.map((x, k) => (
                            <div key={`${x.tipo}|${x.nome}|${k}`}>
                              {nomeBonito(x.nome)} <span className="rounded-full bg-gray-100 px-1.5 py-0.5 text-[10.5px] text-gray-500">{x.tipo}</span>{" "}
                              <span className="text-gray-500">
                                {typeof x.minutos === "number" ? `${horasTexto(x.minutos)} · ${percentual(x.pctHoras ?? x.pct, 2)} das horas dela` : `${percentual(x.pct, 1)} das horas`} · {moeda(x.valor)}
                                {(x.minutosSemCentro ?? 0) > 0 && ` (inclui ${horasTexto(x.minutosSemCentro ?? 0)} sem centro de custo)`}
                              </span>
                            </div>
                          ))}
                        </td>
                        <td className="px-2.5 py-1.5 text-right text-gray-700">{typeof c.minutos === "number" ? horasTexto(c.minutos) : "–"}</td>
                        <td className="border-l border-gray-100 px-3 py-1.5 text-right font-semibold text-gray-900">{moeda(c.total)}</td>
                      </tr>
                    ))}
                    <tr className="border-t-2 border-gray-200 bg-gray-50/80 font-semibold text-gray-900">
                      <td className="px-3 py-2">Total dividido</td>
                      <td />
                      <td className="px-2.5 py-2 text-right">{conferenciaDasHoras.completo ? horasTexto(horasDosContratosTotal) : "–"}</td>
                      <td className="border-l border-gray-200 px-3 py-2 text-right">{moeda(conferenciaDosContratos.dividido)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p role="status" className={`mt-3 text-[12px] leading-snug ${conferenciaDosContratos.fecha && (!conferenciaDasHoras.completo || conferenciaDasHoras.fecha) ? "text-emerald-800" : "font-medium text-red-700"}`}>
                {conferenciaDosContratos.fecha
                  ? `✓ A soma dos contratos (${moeda(conferenciaDosContratos.dividido)}) é igual ao custo das ${listaVisivel.length} ${listaVisivel.length === 1 ? "pessoa" : "pessoas"} no mês (${moeda(conferenciaDosContratos.custoDasPessoas)}), ao centavo.`
                  : `Não fecha: os contratos somam ${moeda(conferenciaDosContratos.dividido)} e as pessoas custam ${moeda(conferenciaDosContratos.custoDasPessoas)}. Avise o Núcleo de Inovação.`}
                {conferenciaDasHoras.completo && (conferenciaDasHoras.fecha
                  ? ` ✓ As horas dos contratos (${horasTexto(conferenciaDasHoras.dosContratos)}) são as horas aprovadas das pessoas (${horasTexto(conferenciaDasHoras.dasPessoas)}).`
                  : ` As horas dos contratos (${horasTexto(conferenciaDasHoras.dosContratos)}) não batem com as horas aprovadas das pessoas (${horasTexto(conferenciaDasHoras.dasPessoas)}). Avise o Núcleo de Inovação.`)}
              </p>
            </>
            )}
          </>
        )}
      </Cartao>

      <Cartao titulo="O que cada centro enviou e recebeu" subtitulo={`${mesLongo(mes.mes)} · por pessoa: quem divide o custo entre dois contratos tira do centro de origem e coloca no destino`}>
        {movimentos.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-200 px-5 py-6 text-center text-sm text-gray-500">Nenhum custo foi dividido pelo timesheet neste mês.</p>
        ) : (
          <>
            <div className="overflow-x-auto rounded-xl border border-gray-100">
              <table className="w-full min-w-[620px] text-[13px] tabular-nums">
                <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Centro de custo</th>
                    <th className="px-2.5 py-2 text-right">Enviou</th>
                    <th className="px-2.5 py-2 text-right">Recebeu</th>
                    <th className="border-l border-gray-200 px-3 py-2 text-right">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {movimentos.map((m) => {
                    const saldo = Math.round((m.entrou - m.saiu) * 100) / 100;
                    return (
                      <tr key={m.codccu} className="border-t border-gray-100">
                        <td className="px-3 py-1.5"><span className="font-medium text-gray-900">{m.nome}</span><span className="ml-2 text-[11px] text-gray-400">CCU {m.codccu}</span><span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-500">{rotuloDoGrupo(m.grupo)}</span></td>
                        <td className="px-2.5 py-1.5 text-right">
                          {m.saiu ? moeda(m.saiu) : "–"}
                          {m.saiu > 0 && (m.pessoasSairam ?? 0) > 0 && <span className="block text-[11px] text-gray-400">{pessoasTexto(m.pessoasSairam ?? 0)}</span>}
                        </td>
                        <td className="px-2.5 py-1.5 text-right">
                          {m.entrou ? moeda(m.entrou) : "–"}
                          {m.entrou > 0 && (m.pessoasEntraram ?? 0) > 0 && <span className="block text-[11px] text-gray-400">{pessoasTexto(m.pessoasEntraram ?? 0)} · {horasTexto(m.minutosEntraram ?? 0)}</span>}
                        </td>
                        <td className={`border-l border-gray-100 px-3 py-1.5 text-right font-semibold ${saldo < 0 ? "text-red-700" : saldo > 0 ? "text-emerald-700" : "text-gray-500"}`}>{moeda(saldo)}</td>
                      </tr>
                    );
                  })}
                  <tr className="border-t-2 border-gray-200 bg-gray-50/80 font-semibold text-gray-900">
                    <td className="px-3 py-2">Total</td>
                    <td className="px-2.5 py-2 text-right">{moeda(totSaiu)}</td>
                    <td className="px-2.5 py-2 text-right">{moeda(totEntrou)}</td>
                    <td className={`border-l border-gray-200 px-3 py-2 text-right ${saldoFecha ? "text-emerald-700" : "text-red-700"}`}>{moeda(Math.round((totEntrou - totSaiu) * 100) / 100)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[12px] leading-snug text-gray-500">O que saiu de uns centros entra em outros: o total enviado é igual ao total recebido ({moeda(totSaiu)}).{movimentos.some((m) => m.pessoasEntraram !== undefined) ? " Abaixo de cada valor: quantas pessoas tiveram custo saindo ou entrando no centro e as horas que elas lançaram nele." : ""}</p>
          </>
        )}
      </Cartao>

      <Cartao titulo="Mês a mês" subtitulo="Custo de pessoal (CLT com pró-labore e PJ do DP) antes e depois da divisão pelas horas · clique no mês para abrir os centros dele">
        <div className="overflow-x-auto rounded-xl border border-gray-100">
          <table className="w-full min-w-[720px] text-[13px] tabular-nums">
            <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-3 py-2 text-left">Mês</th>
                <th className="px-2.5 py-2 text-right">Pessoas CLT</th>
                <th className="px-2.5 py-2 text-right">Pessoas PJ</th>
                <th className="px-2.5 py-2 text-right">Custo dividido</th>
                <th className="px-2.5 py-2 text-right">Total antes</th>
                <th className="px-2.5 py-2 text-right">Total depois</th>
                <th className="border-l border-gray-200 px-3 py-2 text-right">Diferença</th>
              </tr>
            </thead>
            <tbody>
              {dados.meses.map((m) => (
                <tr key={m.mes} className={`border-t border-gray-100 ${m.mes === mes.mes ? "bg-teal-50/60" : ""}`}>
                  <td className="px-3 py-1.5">
                    <button type="button" onClick={() => setMesEscolhido(m.mes)} aria-pressed={m.mes === mes.mes} className="font-medium text-gray-900 hover:text-brand">{mesCurto(m.mes)}</button>
                    {!dados.mesesFechados.includes(m.mes) && <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-500">em aberto</span>}
                  </td>
                  <td className="px-2.5 py-1.5 text-right">{m.pessoasClt || "–"}</td>
                  <td className="px-2.5 py-1.5 text-right">{m.pessoasPj || "–"}</td>
                  <td className="px-2.5 py-1.5 text-right">{m.custoDividido ? moeda(m.custoDividido) : "–"}</td>
                  <td className="px-2.5 py-1.5 text-right">{moeda(m.antes)}</td>
                  <td className="px-2.5 py-1.5 text-right">{moeda(m.depois)}</td>
                  <td className={`border-l border-gray-100 px-3 py-1.5 text-right font-semibold ${Math.abs(m.diferenca) < 0.005 ? "text-emerald-700" : "text-red-700"}`}>{moeda(m.diferenca)}</td>
                </tr>
              ))}
              <tr className="border-t-2 border-gray-200 bg-gray-50/80 font-semibold text-gray-900">
                <td className="px-3 py-2">Total</td>
                <td className="px-2.5 py-2" />
                <td className="px-2.5 py-2" />
                <td className="px-2.5 py-2 text-right">{moeda(totais.dividido)}</td>
                <td className="px-2.5 py-2 text-right">{moeda(totais.antes)}</td>
                <td className="px-2.5 py-2 text-right">{moeda(totais.depois)}</td>
                <td className={`border-l border-gray-200 px-3 py-2 text-right ${Math.abs(totais.diferenca) < 0.005 ? "text-emerald-700" : "text-red-700"}`}>{moeda(totais.diferenca)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[12px] leading-snug text-gray-500">Antes = a folha e o PJ como vieram do Senior e do DP; depois = com a divisão pelas horas aprovadas. A divisão é em centavos inteiros: a soma dos centros não muda.</p>
      </Cartao>

      {pendencias && (
        <Cartao titulo="O que ficou sem dividir" subtitulo="Pendências do timesheet para ajustar na origem (Vindula ou cadastro de contratos); enquanto isso o custo fica onde estava">
          <ul className="list-disc space-y-1.5 pl-5 text-[13.5px] leading-relaxed text-gray-700">
            {info.contratosSemCentro.length > 0 && (
              <li>
                <b>{info.contratosSemCentro.length} contratos do timesheet sem centro de custo</b> (as horas ficam no centro de origem):{" "}
                {info.contratosSemCentro.slice(0, 8).map((c) => `${c.nome} (${horasTextoCheio(c.horas)})`).join(" · ")}
                {info.contratosSemCentro.length > 8 && ` · e mais ${info.contratosSemCentro.length - 8}`}.
              </li>
            )}
            {info.semLigacao > 0 && <li><b>{info.semLigacao} pessoas do timesheet</b> não foram achadas na folha nem no PJ: nada foi movido para elas.</li>}
            {info.homonimos > 0 && <li><b>{info.homonimos} nomes</b> com mais de uma matrícula na folha: o nome não separa, então nada é movido.</li>}
            {info.aproximadas > 0 && <li><b>{info.aproximadas} ligações</b> foram feitas por aproximação do nome (vale conferir).</li>}
            {info.conflitos > 0 && <li><b>{info.conflitos} casos</b> de duas pessoas do timesheet na mesma pessoa da folha no mês: vale a primeira.</li>}
          </ul>
        </Cartao>
      )}
    </div>
  );
}
