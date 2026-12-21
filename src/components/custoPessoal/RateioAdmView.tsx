"use client";

// Aba "Rateio ADM" do custo de pessoal (CONFERENCIA): o custo de pessoal que fica nos nucleos ADM (CLT e PJ que nao fazem timesheet) dividido entre os contratos, mes a mes.
// Peso do contrato = 60% x parcela de pessoas + 40% x parcela do faturamento bruto (src/lib/rateioAdm). A soma dos contratos e' igual ao custo dos nucleos, ao centavo.
// Ja entra em Pessoal no Resultado Operacional (ligado em 16/12/2026, sempre com os pesos padrao 60/40 e o medido sem nota); mudar os pesos aqui so' simula. A aba Custo por centro nao muda.

import { useEffect, useMemo, useState } from "react";
import { Cartao, Kpi } from "@/components/custos/ui";
import { estiloCelulaCalor } from "@/components/custos/graficos";
import BotaoExcel from "@/components/BotaoExcel";
import { abaDeLinhas } from "@/lib/exportarExcel";
import { dataHoraCurta, mesCurto, mesLongo, moeda, moedaCompacta, percentual } from "@/lib/custos/formato";
import type { MesDoRateioAdm } from "@/lib/rateioAdm/calculo";

type Resposta = {
  opcoes: { pesoPessoas: number; pesoFaturamento: number; comSemNota: boolean };
  meses: MesDoRateioAdm[];
  origensDoRateio: { codccu: string; nome: string }[];
  mesesFechados: string[];
  atualizadoEm: string | null;
  rateioTimesheetAtivo: boolean;
};

const GRUPOS = [
  { id: "folha", rotulo: "Folha" },
  { id: "provisoes", rotulo: "Provisões" },
  { id: "prolabore", rotulo: "Pró-labore" },
  { id: "pj", rotulo: "PJ" },
] as const;

const n2 = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const p2 = (v: number) => percentual(v, 2);
const curto = (v: number) => (v ? moedaCompacta(v).replace("R$ ", "") : "–");
const OPCOES_PESO = Array.from({ length: 11 }, (_, i) => i * 10);

/** `embutido` = dentro do Rito de Gestao: so' o que foi aplicado (60% pessoas + 40% faturamento, com o medido ainda sem nota), sem a simulacao de outros pesos; `mesInicial` abre no mes do Rito. */
export default function RateioAdmView({ embutido = false, mesInicial = null }: { embutido?: boolean; mesInicial?: string | null }) {
  const [pp, setPp] = useState(60);
  const [comSemNota, setComSemNota] = useState(true);
  const [dados, setDados] = useState<Resposta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [mesEscolhido, setMesEscolhido] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setDados(null);
    setErro(null);
    fetch(`/api/custo-pessoal/rateio-adm?pp=${pp}&semNota=${comSemNota ? 1 : 0}`, { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (controller.signal.aborted) return;
        if (!r.ok) return setErro(j.error || "Não foi possível carregar o rateio ADM.");
        setDados(j as Resposta);
      })
      .catch(() => !controller.signal.aborted && setErro("Não foi possível carregar o rateio ADM."));
    return () => controller.abort();
  }, [pp, comSemNota]);

  const mes: MesDoRateioAdm | null = useMemo(() => {
    if (!dados || dados.meses.length === 0) return null;
    return dados.meses.find((m) => m.mes === mesEscolhido) ?? dados.meses.find((m) => m.mes === mesInicial) ?? dados.meses[dados.meses.length - 1];
  }, [dados, mesEscolhido, mesInicial]);

  if (erro) return <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800">{erro}</div>;
  if (!dados) return <div className="space-y-4" aria-busy><div className="h-28 animate-pulse rounded-2xl bg-gray-200/70" /><div className="h-72 animate-pulse rounded-2xl bg-gray-200/70" /></div>;
  if (!mes) return <Cartao titulo="Rateio ADM"><p className="rounded-xl border border-dashed border-gray-200 px-5 py-10 text-center text-sm text-gray-500">Ainda não há custo de pessoal nos núcleos ADM para ratear.</p></Cartao>;

  const pf = 100 - pp;
  const aberto = !dados.mesesFechados.includes(mes.mes);
  const gruposDoMes = GRUPOS.filter((g) => mes.pool[g.id] !== 0);
  const recebem = mes.contratos.filter((c) => c.valor !== 0);
  const exemplo = mes.contratos.find((c) => c.peso > 0);
  const diferencaZero = Math.abs(mes.diferenca) < 0.005;

  // mes a mes: cada contrato que recebeu em algum mes
  const porContrato = new Map<string, { nome: string; porMes: Map<string, number>; total: number }>();
  for (const m of dados.meses) {
    for (const c of m.contratos) {
      if (c.valor === 0) continue;
      const a = porContrato.get(c.codccu) ?? { nome: c.nome, porMes: new Map<string, number>(), total: 0 };
      a.porMes.set(m.mes, c.valor);
      a.total += c.valor;
      porContrato.set(c.codccu, a);
    }
  }
  const linhasMatriz = Array.from(porContrato.entries()).sort((x, y) => y[1].total - x[1].total || x[1].nome.localeCompare(y[1].nome, "pt-BR"));
  const maxMatriz = Math.max(1, ...linhasMatriz.flatMap(([, a]) => Array.from(a.porMes.values())));

  const abasExcel = () => {
    const resumo: (string | number)[][] = [["Mês", "Custo dos núcleos ADM", "Folha", "Provisões", "Pró-labore", "PJ", "Distribuído nos contratos", "Diferença", "Pessoas (contratos)", "Faturamento bruto (contratos)", "Peso pessoas (%)", "Peso faturamento (%)", "Faturamento usado de"]];
    const contratos: (string | number)[][] = [["Mês", "Contrato", "CCU", "Pessoas", "% pessoas", "Faturamento bruto", "% faturamento", "Peso final (%)", "Folha", "Provisões", "Pró-labore", "PJ", "Rateio"]];
    const origens: (string | number)[][] = [["Mês", "Núcleo ADM", "CCU", "Folha", "Provisões", "Pró-labore", "PJ", "Total"]];
    for (const m of dados.meses) {
      resumo.push([mesCurto(m.mes), m.pool.total, m.pool.folha, m.pool.provisoes, m.pool.prolabore, m.pool.pj, m.distribuido, m.diferenca, m.totais.pessoas, m.totais.faturamento, m.pesosUsados.pessoas, m.pesosUsados.faturamento, m.faturamentoDe ? mesCurto(m.faturamentoDe) : "o próprio mês"]);
      for (const c of m.contratos) contratos.push([mesCurto(m.mes), c.nome, c.codccu, c.pessoas, c.pctPessoas, c.faturamento, c.pctFaturamento, c.peso, c.folha, c.provisoes, c.prolabore, c.pj, c.valor]);
      for (const o of m.origens) origens.push([mesCurto(m.mes), o.nome, o.codccu, o.folha, o.provisoes, o.prolabore, o.pj, o.total]);
    }
    const regra = `Rateio ADM · peso pessoas ${pp}% + peso faturamento ${pf}% · ${dados.opcoes.comSemNota ? "faturamento = receita bruta (com o medido ainda sem nota)" : "faturamento = só o que já tem nota"}. O Resultado Operacional usa sempre 60% pessoas + 40% faturamento (com o medido ainda sem nota); mudar os pesos aqui só simula.`;
    return [
      abaDeLinhas("Resumo por mês", resumo, regra),
      abaDeLinhas("Contratos por mês", contratos, regra),
      abaDeLinhas("Núcleos ADM (origem)", origens, "O custo de pessoal que fica nos núcleos ADM depois do timesheet (CLT e PJ que não fazem timesheet)."),
    ];
  };

  return (
    <div className="space-y-5">
      <Cartao
        titulo="Rateio ADM"
        subtitulo={embutido ? "O custo de pessoal que fica nos núcleos ADM, dividido entre os contratos. Já entra no Pessoal dos contratos, aqui e no Resultado Operacional." : "Conferência: o custo de pessoal que fica nos núcleos ADM, dividido entre os contratos. Já entra em Pessoal no Resultado Operacional."}
        acao={<BotaoExcel arquivo="rateio-adm-custo-de-pessoal" gerar={abasExcel} />}
      >
        <div className="space-y-3 text-[13.5px] leading-relaxed text-gray-700">
          <p>
            <b>O que é dividido:</b> o custo de pessoal (folha, provisões, pró-labore e PJ do DP) que fica nos {dados.origensDoRateio.length} núcleos ADM depois do timesheet. Quem faz timesheet continua dividido pelas horas, {embutido ? <>na outra parte deste demonstrativo, o <b>Timesheet</b></> : <>na aba <b>Rateio timesheet</b></>}; o que sobra no núcleo dessas pessoas (horas em contrato sem centro, como férias, ou timesheet ainda não aprovado) entra neste rateio.
          </p>
          <p>
            <b>Como é dividido:</b> mês a mês, entre os contratos. O peso do contrato é <b>{pp}% × sua parcela das pessoas</b> (CLT em tempo integral) + <b>{pf}% × sua parcela do faturamento bruto</b>. Um contrato com 20% das pessoas e 10% do faturamento fica com {n2(pp / 100)} × 20% + {n2(pf / 100)} × 10% = <b>{percentual((pp / 100) * 0.2 + (pf / 100) * 0.1, 1)}</b> do custo do mês. A soma das parcelas é feita só entre os contratos, então os pesos fecham em 100% e o custo todo é distribuído.
          </p>
          {embutido ? (
            <p>
              <b>Onde entra:</b> este rateio já está no <b>Pessoal</b> dos contratos, aqui no Rito e no Resultado Operacional: o custo sai dos núcleos ADM e entra nos contratos, e a soma da empresa não muda. Os pesos são sempre os mesmos: 60% pessoas e 40% faturamento, com o medido ainda sem nota.
            </p>
          ) : (
            <p>
              <b>Onde entra:</b> este rateio já está em <b>Pessoal</b> no Resultado Operacional: o custo sai dos núcleos ADM e entra nos contratos, e a soma da empresa não muda. O Resultado usa sempre os pesos padrão (60% pessoas e 40% faturamento, com o medido ainda sem nota); mudar os pesos aqui só simula. A aba <b>Custo por centro</b> continua mostrando o custo no centro onde a pessoa está.
            </p>
          )}
          {(pp !== 60 || !comSemNota) && <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">Você está simulando outros pesos: o Resultado Operacional continua com 60% pessoas, 40% faturamento e o medido ainda sem nota.</p>}
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-3 border-t border-gray-100 pt-4">
          <label className="text-[12px] font-semibold uppercase tracking-wide text-gray-500">
            Mês
            <select value={mes.mes} onChange={(e) => setMesEscolhido(e.target.value)} className="mt-1 block rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[13.5px] font-normal normal-case text-gray-800 focus:border-brand focus:outline-none">
              {dados.meses.map((m) => <option key={m.mes} value={m.mes}>{mesLongo(m.mes).replace(" de ", " ")}{dados.mesesFechados.includes(m.mes) ? "" : " (em aberto)"}</option>)}
            </select>
          </label>
          {embutido ? (
            <p className="pb-1.5 text-[13px] text-gray-600">Pesos aplicados: <b>{pp}% pessoas</b> + <b>{pf}% faturamento</b> (o medido ainda sem nota conta no faturamento).</p>
          ) : (
            <>
              <label className="text-[12px] font-semibold uppercase tracking-wide text-gray-500">
                Peso das pessoas
                <select value={pp} onChange={(e) => setPp(Number(e.target.value))} className="mt-1 block rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[13.5px] font-normal normal-case text-gray-800 focus:border-brand focus:outline-none">
                  {OPCOES_PESO.map((v) => <option key={v} value={v}>{v}%{v === 60 ? " (padrão)" : ""}</option>)}
                </select>
              </label>
              <div className="text-[12px] font-semibold uppercase tracking-wide text-gray-500">
                Peso do faturamento
                <p className="mt-1 rounded-lg border border-gray-100 bg-gray-50 px-2.5 py-1.5 text-[13.5px] font-normal normal-case text-gray-800">{pf}%</p>
              </div>
              <label className="flex items-center gap-2 pb-1.5 text-[13px] text-gray-700">
                <input type="checkbox" checked={comSemNota} onChange={(e) => setComSemNota(e.target.checked)} className="h-4 w-4 rounded border-gray-300" />
                Contar no faturamento o que foi medido e ainda não tem nota
              </label>
            </>
          )}
          {dados.atualizadoEm && <p className="pb-1.5 text-xs text-gray-500">Folha do Senior de {dataHoraCurta(dados.atualizadoEm)}</p>}
        </div>
      </Cartao>

      {mes.aviso && <div role="status" className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 text-[13.5px] text-amber-900">{mes.aviso}</div>}
      {aberto && <div role="status" className="rounded-2xl border border-gray-200 bg-gray-50 px-5 py-3 text-[13px] text-gray-700">{mesLongo(mes.mes)} está em aberto: a folha e o faturamento ainda podem mudar.</div>}
      {mes.faturamentoDe && <div role="status" className="rounded-2xl border border-sky-100 bg-sky-50/70 px-5 py-3 text-[13px] leading-snug text-sky-900">O faturamento de {mesLongo(mes.mes)} ainda está incompleto (mês em aberto). Para não pesar demais nos contratos que já faturaram, a parte do faturamento usa a proporção de <b>{mesLongo(mes.faturamentoDe)}</b>, o último mês fechado. Quando {mesLongo(mes.mes)} for fechado, passa a valer o faturamento dele. A parte das pessoas é sempre a do próprio mês.</div>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi rotulo={`Custo dos núcleos ADM · ${mesCurto(mes.mes)}`} valor={moedaCompacta(mes.pool.total)} detalhe={moeda(mes.pool.total)} destaque />
        <Kpi rotulo="Distribuído nos contratos" valor={moedaCompacta(mes.distribuido)} detalhe={moeda(mes.distribuido)} />
        <Kpi rotulo="Diferença" valor={moeda(mes.diferenca)} detalhe={diferencaZero ? "fecha ao centavo" : "não fecha: avise o time"} />
        <Kpi rotulo="Contratos que recebem" valor={String(recebem.length)} detalhe={`de ${mes.contratos.length} com pessoas ou faturamento`} />
      </div>

      <Cartao titulo="De onde vem" subtitulo={`Custo de pessoal que ficou em cada núcleo ADM em ${mesLongo(mes.mes)} (depois do timesheet)`}>
        {mes.origens.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-200 px-5 py-6 text-center text-sm text-gray-500">Sem custo de pessoal nos núcleos ADM neste mês.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-gray-100">
            <table className="w-full min-w-[640px] text-[13px] tabular-nums">
              <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-3 py-2 text-left">Núcleo ADM</th>
                  {gruposDoMes.map((g) => <th key={g.id} className="px-2.5 py-2 text-right">{g.rotulo}</th>)}
                  <th className="border-l border-gray-200 px-3 py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {mes.origens.map((o) => (
                  <tr key={o.codccu} className="border-t border-gray-100">
                    <td className="px-3 py-1.5"><span className="font-medium text-gray-900">{o.nome}</span><span className="ml-2 text-[11px] text-gray-400">CCU {o.codccu}</span></td>
                    {gruposDoMes.map((g) => <td key={g.id} className="px-2.5 py-1.5 text-right">{o[g.id] ? moeda(o[g.id]) : "–"}</td>)}
                    <td className="border-l border-gray-100 px-3 py-1.5 text-right font-semibold text-gray-900">{moeda(o.total)}</td>
                  </tr>
                ))}
                <tr className="border-t-2 border-gray-200 bg-gray-50/80 font-semibold text-gray-900">
                  <td className="px-3 py-2">Custo dos núcleos ADM</td>
                  {gruposDoMes.map((g) => <td key={g.id} className="px-2.5 py-2 text-right">{moeda(mes.pool[g.id])}</td>)}
                  <td className="border-l border-gray-200 px-3 py-2 text-right">{moeda(mes.pool.total)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
        {mes.foraDoRateio.length > 0 && (
          <p className="mt-3 text-[12px] leading-snug text-gray-500">
            Fica fora do rateio (centros administrativos que não são um dos {dados.origensDoRateio.length} núcleos ADM; o custo continua neles): {mes.foraDoRateio.map((f) => `${f.nome} (CCU ${f.codccu}) ${moeda(f.total)}`).join(" · ")}.
          </p>
        )}
      </Cartao>

      <Cartao titulo="Para onde vai" subtitulo={`Contratos em ${mesLongo(mes.mes)}: pessoas, faturamento bruto, peso e o que cada um recebe`}>
        {mes.contratos.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-200 px-5 py-6 text-center text-sm text-gray-500">Nenhum contrato com pessoas na folha ou faturamento neste mês.</p>
        ) : (
          <>
            <div className="overflow-x-auto rounded-xl border border-gray-100">
              <table className="w-full min-w-[980px] text-[13px] tabular-nums">
                <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="sticky left-0 z-10 bg-gray-50 px-3 py-2 text-left">Contrato</th>
                    <th className="px-2.5 py-2 text-right">Pessoas</th>
                    <th className="px-2.5 py-2 text-right">% pessoas</th>
                    <th className="px-2.5 py-2 text-right">Faturamento bruto{mes.faturamentoDe ? ` (${mesCurto(mes.faturamentoDe)})` : ""}</th>
                    <th className="px-2.5 py-2 text-right">% fat.</th>
                    <th className="px-2.5 py-2 text-right" title={`${pp}% × % pessoas + ${pf}% × % faturamento`}>Peso final</th>
                    {gruposDoMes.map((g) => <th key={g.id} className="px-2.5 py-2 text-right">{g.rotulo}</th>)}
                    <th className="border-l border-gray-200 px-3 py-2 text-right">Rateio</th>
                  </tr>
                </thead>
                <tbody>
                  {mes.contratos.map((c) => (
                    <tr key={c.codccu} className="border-t border-gray-100">
                      <td className="sticky left-0 z-10 bg-white px-3 py-1.5"><span className="font-medium text-gray-900">{c.nome}</span><span className="ml-2 text-[11px] text-gray-400">CCU {c.codccu}</span></td>
                      <td className="px-2.5 py-1.5 text-right">{c.pessoas ? n2(c.pessoas) : "–"}</td>
                      <td className="px-2.5 py-1.5 text-right text-gray-600">{c.pctPessoas ? p2(c.pctPessoas) : "–"}</td>
                      <td className="px-2.5 py-1.5 text-right">{c.faturamento ? moeda(c.faturamento) : "–"}</td>
                      <td className="px-2.5 py-1.5 text-right text-gray-600">{c.pctFaturamento ? p2(c.pctFaturamento) : "–"}</td>
                      <td className="px-2.5 py-1.5 text-right font-medium text-gray-900">{c.peso ? p2(c.peso) : "–"}</td>
                      {gruposDoMes.map((g) => <td key={g.id} className="px-2.5 py-1.5 text-right">{c[g.id] ? moeda(c[g.id]) : "–"}</td>)}
                      <td className="border-l border-gray-100 px-3 py-1.5 text-right font-semibold text-gray-900">{c.valor ? moeda(c.valor) : "–"}</td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-gray-200 bg-gray-50/80 font-semibold text-gray-900">
                    <td className="sticky left-0 z-10 bg-gray-50 px-3 py-2">Total dos contratos</td>
                    <td className="px-2.5 py-2 text-right">{n2(mes.totais.pessoas)}</td>
                    <td className="px-2.5 py-2 text-right">{mes.totais.pessoas ? "100%" : "–"}</td>
                    <td className="px-2.5 py-2 text-right">{moeda(mes.totais.faturamento)}</td>
                    <td className="px-2.5 py-2 text-right">{mes.totais.faturamento ? "100%" : "–"}</td>
                    <td className="px-2.5 py-2 text-right">{mes.distribuido ? "100%" : "–"}</td>
                    {gruposDoMes.map((g) => <td key={g.id} className="px-2.5 py-2 text-right">{moeda(mes.contratos.reduce((s, c) => s + c[g.id], 0))}</td>)}
                    <td className="border-l border-gray-200 px-3 py-2 text-right">{moeda(mes.distribuido)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="mt-3 space-y-1 text-[12.5px] leading-snug text-gray-600">
              {exemplo && (
                <p>
                  <b>Conferindo a conta ({exemplo.nome}):</b> {Math.round(mes.pesosUsados.pessoas * 100)}% × {p2(exemplo.pctPessoas)} + {Math.round(mes.pesosUsados.faturamento * 100)}% × {p2(exemplo.pctFaturamento)} = <b>{p2(exemplo.peso)}</b> do custo de {mesLongo(mes.mes)} ({moeda(mes.pool.total)}) = <b>{moeda(exemplo.valor)}</b>.
                </p>
              )}
              <p>
                Custo dos núcleos ADM {moeda(mes.pool.total)} − distribuído nos contratos {moeda(mes.distribuido)} = <b className={diferencaZero ? "text-emerald-700" : "text-red-700"}>{moeda(mes.diferenca)}</b>. A divisão é em centavos inteiros: nada se perde nem se cria.
              </p>
              <p>Pessoas: equivalentes de tempo integral da folha CLT depois do timesheet (quem divide as horas entre dois contratos conta a parcela em cada um). Faturamento bruto: o da tela de Resultado Operacional{dados.opcoes.comSemNota ? ", com o medido ainda sem nota" : ", só o que já tem nota"}.</p>
            </div>
          </>
        )}
      </Cartao>

      <Cartao titulo="Mês a mês" subtitulo="O que cada contrato recebe do rateio ADM · clique no mês para abrir a conta dele">
        <div className="overflow-x-auto rounded-xl border border-gray-100">
          <table className="w-full min-w-[760px] text-[13px] tabular-nums">
            <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
              <tr>
                <th className="sticky left-0 z-10 bg-gray-50 px-3 py-2 text-left">Contrato</th>
                {dados.meses.map((m) => (
                  <th key={m.mes} className="px-1 py-1 text-right">
                    <button type="button" onClick={() => setMesEscolhido(m.mes)} aria-pressed={m.mes === mes.mes} className={`whitespace-nowrap rounded-md px-1.5 py-1 text-[11px] uppercase tracking-wide ${m.mes === mes.mes ? "bg-brand text-white" : "text-gray-500 hover:bg-gray-100"}`}>{mesCurto(m.mes)}</button>
                  </th>
                ))}
                <th className="border-l border-gray-200 px-3 py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {linhasMatriz.map(([cc, a]) => (
                <tr key={cc} className="border-t border-gray-100">
                  <td className="sticky left-0 z-10 bg-white px-3 py-1.5"><span className="font-medium text-gray-900">{a.nome}</span><span className="ml-2 text-[11px] text-gray-400">CCU {cc}</span></td>
                  {dados.meses.map((m) => {
                    const v = a.porMes.get(m.mes) ?? 0;
                    return <td key={m.mes} className="px-1 py-1">{v ? <span title={`${a.nome} · ${mesLongo(m.mes)}: ${moeda(v)}`} className="block rounded-md px-1.5 py-1 text-right text-[12.5px]" style={estiloCelulaCalor(v, maxMatriz)}>{curto(v)}</span> : <span className="block px-1.5 py-1 text-right text-gray-300">–</span>}</td>;
                  })}
                  <td className="border-l border-gray-100 px-3 py-1.5 text-right font-semibold text-gray-900" title={moeda(a.total)}>{moedaCompacta(a.total)}</td>
                </tr>
              ))}
              <tr className="border-t-2 border-gray-200 bg-gray-50/80 font-semibold text-gray-900">
                <td className="sticky left-0 z-10 bg-gray-50 px-3 py-2">Distribuído nos contratos</td>
                {dados.meses.map((m) => <td key={m.mes} className="px-2.5 py-2 text-right" title={moeda(m.distribuido)}>{curto(m.distribuido)}</td>)}
                <td className="border-l border-gray-200 px-3 py-2 text-right" title={moeda(dados.meses.reduce((s, m) => s + m.distribuido, 0))}>{moedaCompacta(dados.meses.reduce((s, m) => s + m.distribuido, 0))}</td>
              </tr>
              <tr className="border-t border-gray-100 text-gray-700">
                <td className="sticky left-0 z-10 bg-white px-3 py-2">Custo dos núcleos ADM</td>
                {dados.meses.map((m) => <td key={m.mes} className="px-2.5 py-2 text-right" title={moeda(m.pool.total)}>{curto(m.pool.total)}</td>)}
                <td className="border-l border-gray-100 px-3 py-2 text-right" title={moeda(dados.meses.reduce((s, m) => s + m.pool.total, 0))}>{moedaCompacta(dados.meses.reduce((s, m) => s + m.pool.total, 0))}</td>
              </tr>
              <tr className="border-t border-gray-100 text-gray-700">
                <td className="sticky left-0 z-10 bg-white px-3 py-2">Diferença</td>
                {dados.meses.map((m) => <td key={m.mes} className={`px-2.5 py-2 text-right ${Math.abs(m.diferenca) < 0.005 ? "text-emerald-700" : "font-semibold text-red-700"}`}>{n2(m.diferenca)}</td>)}
                <td className="border-l border-gray-100 px-3 py-2 text-right text-emerald-700">{n2(dados.meses.reduce((s, m) => s + m.diferenca, 0))}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Cartao>
    </div>
  );
}
