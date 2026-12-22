"use client";

// Rito de Gestao, aba "Comercial": de que ANO vem o faturamento da empresa (o ano em que cada contrato foi assinado) e ATE QUANDO o saldo a medir ainda sustenta o faturamento. O faturamento e' o do
// Resultado geral, a carteira e' a da aba Carteira (pedidos de venda do Senior) e a assinatura e o prazo sao os do cadastro de contratos do Comercial; a conta esta em `lib/rito/safra.ts`.
// A tela abre a conta: cada ano se abre em contratos, cada contrato diz de onde veio o ano, e o saldo a medir se concilia ao centavo.

import { Fragment, useEffect, useMemo, useState } from "react";
import BotaoExcel from "@/components/BotaoExcel";
import { Cartao, Kpi } from "@/components/custos/ui";
import type { ContratoTela } from "@/lib/comercial/tipos";
import { dataHoraCurta, mesCurto, mesLongo, moeda, moedaCompacta, percentual } from "@/lib/custos/formato";
import { abaDeLinhas, type AbaExcel } from "@/lib/exportarExcel";
import { mesesDoAno } from "@/lib/rito/calculos";
import type { ContratoMedicao } from "@/lib/rito/carteira";
import { conferirComRito, corDaOrigem, mesesEntre, montarSafra, projetarPorAno, seriesDaOrigem, type CentroDaReceita, type GrupoDeOrigem, type SituacaoDoSaldo } from "@/lib/rito/safra";
import { ColunasEmpilhadas } from "./graficos";
import { Aviso, NomeAbre } from "./ui";

type RespostaMedicao = { mesAtual: string; contratos: ContratoMedicao[]; atualizacao?: { ultimaOk?: { finalizadoEm?: string | null } | null } | null };
type Carga = { estado: "carregando" } | { estado: "erro"; mensagem: string } | { estado: "ok"; dados: RespostaMedicao };

/** Setas das linhas que abrem e fecham. A "▶" leva o seletor de texto (U+FE0E): sem ele o Windows a desenha como o botao de play colorido, de emoji. */
const SETA_FECHADA = "\u25B6\uFE0E";
const SETA_ABERTA = "\u25BC";
const chaveDe = (g: GrupoDeOrigem): string => (g.ano === null ? "sem-data" : String(g.ano));
const dataBr = (iso: string | null): string => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "sem data");
const plural = (n: number, um: string, varios: string): string => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;
const SITUACAO: Record<SituacaoDoSaldo, string> = { esgotado: "Sem saldo a medir", "sem-medicao-recente": "Sem medição recente", "no-ritmo": "Medindo no ritmo", "limitado-pelo-prazo": "Saldo passa do prazo", "prazo-vencido": "Prazo vencido, ainda medindo" };

/** "Mede até": o ultimo mes em que o saldo ainda sustenta medicao no ritmo atual, sem passar do prazo do contrato. */
function AteQuando({ fim, alemDoHorizonte, saldo, mesAtual }: { fim: string | null; alemDoHorizonte: boolean; saldo: number; mesAtual: string }) {
  if (alemDoHorizonte) return <span className="font-medium text-gray-900">mais de 10 anos</span>;
  if (fim) {
    const n = Math.max(0, mesesEntre(mesAtual, fim));
    return (
      <>
        <span className="font-medium tabular-nums text-gray-900">{mesCurto(fim)}</span>
        <span className="block text-[11.5px] text-gray-500">{n === 0 ? "este mês" : plural(n, "mês", "meses")}</span>
      </>
    );
  }
  return saldo > 0.005 ? <span className="text-amber-700">sem previsão</span> : <span className="text-gray-300">–</span>;
}

/** Prazo do contrato no cadastro do Comercial (aditivos incluidos), com o que ja venceu e o que passa dele. */
function PrazoDoContrato({ prazo, saldoVencido, alemDoPrazo }: { prazo: string | null; saldoVencido: number; alemDoPrazo: number }) {
  if (!prazo) return <span className="text-gray-300" title="Contrato fora do cadastro do Comercial, ou sem vigência cadastrada">–</span>;
  return (
    <>
      <span className="tabular-nums text-gray-900" title={dataBr(prazo)}>{mesCurto(prazo.slice(0, 7))}</span>
      {saldoVencido > 0.005 && <span className="block text-[11.5px] text-red-600">{moedaCompacta(saldoVencido)} com prazo vencido</span>}
      {alemDoPrazo > 0.005 && <span className="block text-[11.5px] text-amber-700">{moedaCompacta(alemDoPrazo)} passam do prazo</span>}
    </>
  );
}

const Celula = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => <td className={`px-2.5 py-2 align-top ${className}`}>{children}</td>;

const nomeDoMes = (chave: string): string => {
  const n = mesLongo(chave).split(" de ")[0];
  return n.charAt(0).toUpperCase() + n.slice(1);
};
const SELETOR = "h-9 cursor-pointer appearance-none bg-transparent pl-1.5 pr-5 text-[13.5px] font-medium text-gray-800 focus:outline-none";

/** O periodo do quadro: ano e mes de referencia (o acumulado vai de janeiro ate ele), os mesmos do resto do Rito. */
function PeriodoDaOrigem({ ano, anos, mesRef, meses, temDado, mesParcial, onPeriodo }: {
  ano: number; anos: ReadonlyArray<number>; mesRef: number; meses: ReadonlyArray<string>; temDado: ReadonlyArray<boolean>; mesParcial: string; onPeriodo: (ano: number, mes: number) => void;
}) {
  const seta = <svg className="pointer-events-none absolute right-0.5 top-1/2 -translate-y-1/2 text-gray-400" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m6 9 6 6 6-6" /></svg>;
  return (
    <div role="group" aria-label="Período do quadro" className="flex h-[38px] items-center rounded-lg border border-gray-200 bg-white pl-3 pr-1 transition focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20 hover:border-gray-300">
      <svg className="mr-1 shrink-0 text-gray-400" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>
      <span className="relative">
        <select value={ano} aria-label="Ano" onChange={(e) => onPeriodo(Number(e.target.value), mesRef)} className={SELETOR}>
          {anos.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        {seta}
      </span>
      <span aria-hidden className="px-1 text-[12px] text-gray-400">até</span>
      <span className="relative">
        <select value={mesRef} aria-label="Mês de referência" onChange={(e) => onPeriodo(ano, Number(e.target.value))} className={SELETOR}>
          {meses.map((m, i) => <option key={m} value={i}>{nomeDoMes(m)}{m === mesParcial ? " (em andamento)" : temDado[i] ? "" : " (sem dados)"}</option>)}
        </select>
        {seta}
      </span>
    </div>
  );
}

export type PropsDaSafra = {
  /** Os centros da API do Resultado (antes de juntar), de toda a empresa. */
  centros: ReadonlyArray<CentroDaReceita>; meses: ReadonlyArray<string>; ano: number; mesRef: number; liquida: boolean; mesParcial: string;
  /** "janeiro a setembro de 2026", como a tela escreve o periodo. */
  periodo: string;
  /** Faturamento da empresa mes a mes, o do Resultado geral, para a conferencia; null quando nao ha como conferir. */
  faturamentoDoRito: ReadonlyArray<number> | null;
  /** Ha filtro de area ou cliente nos outros quadros: esta visao e' sempre a da empresa inteira. */
  recorte: boolean;
  /** Os documentos do cadastro de contratos do Comercial (contratos iniciais e aditivos). */
  cadastro: ReadonlyArray<ContratoTela>;
  onAbrir?: (ccu: string) => void; podeAbrir?: (ccu: string | null) => boolean;
  /** O seletor de periodo do quadro: anos com dado, meses do ano visto com dado, e a troca (a mesma do filtro do Rito). */
  anos: ReadonlyArray<number>; temDadoDoAno: ReadonlyArray<boolean>; onPeriodo: (ano: number, mes: number) => void;
};

export default function SafraDoFaturamento({ centros, meses, ano, mesRef, liquida, mesParcial, periodo, faturamentoDoRito, recorte, cadastro, onAbrir, podeAbrir, anos, temDadoDoAno, onPeriodo }: PropsDaSafra) {
  const [carga, setCarga] = useState<Carga>({ estado: "carregando" });
  const [abertos, setAbertos] = useState<ReadonlySet<string>>(() => new Set());

  useEffect(() => {
    const c = new AbortController();
    setCarga({ estado: "carregando" });
    fetch(`/api/medicao?de=${ano}-01&ate=${ano}-12`, { cache: "no-store", signal: c.signal })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(r.status === 403 ? "Você não tem acesso à Receita e Medição. Peça ao administrador a liberação." : j.error || "Não foi possível carregar a medição.");
        setCarga({ estado: "ok", dados: j as RespostaMedicao });
      })
      .catch((e: Error) => { if (!c.signal.aborted) setCarga({ estado: "erro", mensagem: e.message }); });
    return () => c.abort();
  }, [ano]);

  const safra = useMemo(
    () => (carga.estado === "ok" ? montarSafra({ centros, meses, ano, mesRef, liquida, mesAtual: carga.dados.mesAtual, carteira: carga.dados.contratos, cadastro }) : null),
    [carga, centros, meses, ano, mesRef, liquida, cadastro],
  );
  const series = useMemo(() => (safra ? seriesDaOrigem(safra.grupos, ano) : []), [safra, ano]);
  const projecao = useMemo(() => (safra ? projetarPorAno(safra.grupos, ano, safra.mesAtual) : null), [safra, ano]);
  const doAno = useMemo(() => mesesDoAno(ano), [ano]);

  const regime = liquida ? "líquido das retenções" : "bruto";
  const cabecalho = (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-[17px] font-semibold text-gray-900">Faturamento por ano de origem do contrato</h2>
        <p className="mt-0.5 max-w-3xl text-[13px] text-gray-500">De que ano vêm os contratos que faturam e até quando o saldo deles sustenta o faturamento. Faturamento {regime} de {periodo}.</p>
      </div>
      <PeriodoDaOrigem ano={ano} anos={anos} mesRef={mesRef} meses={doAno} temDado={temDadoDoAno} mesParcial={mesParcial} onPeriodo={onPeriodo} />
    </div>
  );

  if (carga.estado === "carregando") {
    return (
      <div className="space-y-5" aria-busy aria-label="Carregando a origem dos contratos">
        {cabecalho}
        <div className="h-28 animate-pulse rounded-2xl bg-gray-200/70" />
        <div className="h-72 animate-pulse rounded-2xl bg-gray-200/70" />
      </div>
    );
  }
  if (carga.estado === "erro") return <div className="space-y-5">{cabecalho}<Aviso tom="erro">{carga.mensagem}</Aviso></div>;
  if (!safra || !projecao) return null;

  const { total, grupos, mesAtual } = safra;
  const finalizado = carga.dados.atualizacao?.ultimaOk?.finalizadoEm;
  const conferencia = faturamentoDoRito ? conferirComRito(safra, faturamentoDoRito) : null;
  const parados = grupos.reduce((n, g) => n + g.linhas.filter((l) => l.saldoSemMedicao > 0.005).length, 0);
  const antigos = grupos.reduce((n, g) => (g.ano !== null && g.ano < ano ? n + g.contratos : n), 0); // contratos assinados antes do ano visto
  const todosAbertos = grupos.length > 0 && grupos.every((g) => abertos.has(chaveDe(g)));
  const alternar = (chave: string): void => setAbertos((a) => { const n = new Set(a); if (n.has(chave)) n.delete(chave); else n.add(chave); return n; });
  const porChaveDaProjecao = new Map(projecao.colunas.map((c) => [c.chave, c] as const));
  const c = total.conciliacao;
  const partesDoSaldo = [
    { rotulo: "No gráfico", valor: c.noGrafico },
    ...(c.semMedicaoRecente > 0.004 ? [{ rotulo: "Sem medição recente", valor: c.semMedicaoRecente }] : []),
    ...(c.alemDoPrazo > 0.004 ? [{ rotulo: "Passa do prazo do contrato", valor: c.alemDoPrazo }] : []),
    ...(Math.abs(c.medidoAcima) > 0.004 ? [{ rotulo: "Medido acima do contratado", valor: c.medidoAcima }] : []),
  ];

  const exportar = (): AbaExcel[] => {
    const tabela: (string | number | null)[][] = [["Ano de origem", "Contrato", "CCU", "Assinatura", "Fonte do ano", "Prazo no cadastro", ...doAno.map((m) => `Faturamento ${mesCurto(m)}`), `Faturamento ${periodo}`, "% do total", "Medição por mês", "Saldo a medir", "Mede até", "Situação"]];
    for (const g of grupos) {
      for (const l of g.linhas) {
        tabela.push([
          g.rotulo, l.nome, l.codccu, l.origem.data ? dataBr(l.origem.data) : null, l.origem.fonte === "cadastro" ? "Cadastro do Comercial" : l.origem.fonte === "senior" ? "Início no Senior" : "Sem data",
          l.origem.prazo ? dataBr(l.origem.prazo) : null, ...l.faturamento.map((v, i) => (safra.temDado[i] ? v : null)), l.noAno, total.noAno > 0 ? l.noAno / total.noAno : null, l.ritmo, l.saldo,
          l.alemDoHorizonte ? "mais de 10 anos" : l.fim ? mesCurto(l.fim) : null, SITUACAO[l.situacao],
        ]);
      }
    }
    tabela.push(["Total", "", "", "", "", "", ...total.faturamento.map((v, i) => (safra.temDado[i] ? v : null)), total.noAno, total.noAno > 0 ? 1 : null, total.ritmo, total.saldo, "", ""]);
    return [abaDeLinhas("Origem dos contratos", tabela, `Faturamento ${regime} por ano de origem do contrato · ${periodo} · carteira do Senior (Receita e Medição)${finalizado ? ` de ${dataHoraCurta(finalizado)}` : ""}`, true, { "% do total": "percentual" })];
  };

  return (
    <div className="space-y-5">
      {cabecalho}
      {recorte && <Aviso tom="info">Esta visão é da empresa inteira: os filtros de área e de cliente do Resultado não se aplicam aqui.</Aviso>}

      <section aria-label="Resumo da origem dos contratos" className="grid grid-cols-1 gap-3 min-[700px]:grid-cols-2 min-[1200px]:grid-cols-4">
        <Kpi rotulo="Faturamento no período" valor={moedaCompacta(total.noAno)} detalhe={`${periodo} · ${plural(total.contratos, "contrato", "contratos")}`} />
        <Kpi
          rotulo={`Contratos de antes de ${ano}`} valor={moedaCompacta(total.deAnosAnteriores.valor)} destaque
          detalhe={total.deAnosAnteriores.participacao === null ? "sem faturamento no período" : `${percentual(total.deAnosAnteriores.participacao, 1)} do faturamento · ${plural(antigos, "contrato", "contratos")}`}
        />
        <Kpi
          rotulo="Saldo a medir" valor={moedaCompacta(total.saldo)}
          detalhe={total.cobertura === null ? "sem medição recente para estimar o prazo" : `dá para ${total.cobertura.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} meses no ritmo dos últimos 3 meses medidos`}
        />
        <Kpi
          rotulo="Saldo sem medição recente" valor={moedaCompacta(total.saldoSemMedicao)}
          detalhe={parados === 0 ? "todo contrato com saldo está medindo" : `${plural(parados, "contrato", "contratos")}${total.saldoVencido > 0.005 ? ` · ${moedaCompacta(total.saldoVencido)} com prazo vencido` : ""}`}
        />
      </section>

      <Cartao
        titulo="Faturamento mês a mês, por ano de origem"
        subtitulo={`Faturamento ${regime} de cada mês de ${ano}, dividido pelo ano em que o contrato foi assinado. Quanto mais escuro, mais antigo o contrato. Passe o mouse para ver cada parte`}
      >
        <ColunasEmpilhadas
          meses={doAno} series={series} temDado={safra.temDado} mesRef={safra.mesRef} parcial={mesParcial}
          rotulo="Faturamento por mês, dividido pelo ano de origem do contrato" rotuloTotal="Faturamento do mês"
        />
      </Cartao>

      <Cartao
        titulo="Ano de origem dos contratos"
        subtitulo={`Faturamento de ${periodo}, saldo a medir e até quando ele sustenta a medição, por ano de assinatura. Clique no ano para ver os contratos`}
        acao={
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => setAbertos(todosAbertos ? new Set() : new Set(grupos.map(chaveDe)))} className="text-[13px] font-medium text-brand hover:underline">{todosAbertos ? "Fechar todos os anos" : "Abrir todos os anos"}</button>
            <BotaoExcel arquivo={`rito-origem-dos-contratos-${ano}`} gerar={exportar} />
          </div>
        }
      >
        {grupos.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-200 px-5 py-10 text-center text-sm text-gray-500">Nenhum contrato com faturamento ou saldo a medir neste período.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1020px] border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-gray-200 text-[11.5px] uppercase tracking-wide text-gray-500">
                  <th className="px-2.5 py-2 text-left font-semibold">Ano de origem</th>
                  <th className="px-2.5 py-2 text-right font-semibold" title={`Faturamento ${regime} de ${periodo}, o do Resultado geral`}>Faturamento</th>
                  <th className="px-2.5 py-2 text-left font-semibold">% do total</th>
                  <th className="px-2.5 py-2 text-right font-semibold" title={`Média dos 3 últimos meses medidos, até ${mesCurto(doAno[safra.mesRef])}`}>Medição por mês</th>
                  <th className="px-2.5 py-2 text-right font-semibold" title="Contratado menos medido, da Receita e Medição">Saldo a medir</th>
                  <th className="px-2.5 py-2 text-left font-semibold" title="Último mês em que o saldo ainda sustenta medição, no ritmo atual e sem passar do prazo do contrato">Mede até</th>
                  <th className="px-2.5 py-2 text-left font-semibold" title="Vigência mais distante do contrato no cadastro do Comercial, aditivos incluídos">Prazo do contrato</th>
                </tr>
              </thead>
              <tbody>
                {grupos.map((g) => {
                  const chave = chaveDe(g);
                  const aberto = abertos.has(chave);
                  const cor = corDaOrigem(g.ano, ano);
                  return (
                    <Fragment key={chave}>
                      <tr className="border-b border-gray-100 bg-gray-50/70 hover:bg-gray-100/70">
                        <Celula>
                          <button type="button" aria-expanded={aberto} aria-label={`${g.rotulo}: ${aberto ? "fechar" : "abrir"} os contratos`} onClick={() => alternar(chave)} className="flex items-center gap-2 text-left font-semibold text-gray-900">
                            <span aria-hidden className="inline-block w-4 shrink-0 text-center text-[10px] text-gray-400">{aberto ? SETA_ABERTA : SETA_FECHADA}</span>
                            <i aria-hidden className="inline-block h-3 w-3 shrink-0 rounded-[3px]" style={{ background: cor }} />
                            <span>{g.rotulo}</span>
                            <span className="font-normal text-gray-500">{plural(g.contratos, "contrato", "contratos")}</span>
                          </button>
                        </Celula>
                        <Celula className="text-right font-semibold tabular-nums text-gray-900"><span title={moeda(g.noAno)}>{moedaCompacta(g.noAno)}</span></Celula>
                        <Celula>
                          <span className="flex items-center gap-2">
                            <span className="h-2 w-16 shrink-0 overflow-hidden rounded-full bg-gray-100" aria-hidden><span className="block h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, (g.participacao ?? 0) * 100))}%`, background: cor }} /></span>
                            <span className="tabular-nums text-gray-700">{g.participacao === null ? "–" : percentual(g.participacao, 1)}</span>
                          </span>
                        </Celula>
                        <Celula className="text-right tabular-nums text-gray-700"><span title={moeda(g.ritmo)}>{g.ritmo > 0.004 ? moedaCompacta(g.ritmo) : <span className="text-gray-300">–</span>}</span></Celula>
                        <Celula className="text-right tabular-nums">
                          <span className={g.saldo < 0 ? "text-red-600" : "text-gray-900"} title={moeda(g.saldo)}>{moedaCompacta(g.saldo)}</span>
                          {g.saldoSemMedicao > 0.005 && <span className="block text-[11.5px] text-amber-700">{moedaCompacta(g.saldoSemMedicao)} sem medição recente</span>}
                        </Celula>
                        <Celula><AteQuando fim={g.fim} alemDoHorizonte={g.alemDoHorizonte} saldo={g.saldo} mesAtual={mesAtual} /></Celula>
                        <Celula><PrazoDoContrato prazo={g.prazo} saldoVencido={g.saldoVencido} alemDoPrazo={g.alemDoPrazo} /></Celula>
                      </tr>
                      {aberto && g.linhas.map((l) => (
                        <tr key={l.chave} className="border-b border-gray-50 hover:bg-gray-50/70">
                          <Celula className="pl-9">
                            <NomeAbre nome={l.nome} codccu={l.codccu ?? ""} onAbrir={l.codccu && podeAbrir?.(l.codccu) ? onAbrir : undefined} className="block max-w-[300px] truncate font-medium text-gray-800" />
                            <span className="block max-w-[340px] truncate text-[11.5px] text-gray-400" title={l.origem.casados.length ? `No cadastro do Comercial: ${l.origem.casados.join("; ")}` : undefined}>
                              {l.codccu ? `CCU ${l.codccu}` : "sem CCU"}{l.contratosSenior.length ? ` · contrato ${l.contratosSenior.join(", ")}` : ""}
                            </span>
                            <span className="block text-[11.5px] text-gray-500">
                              {l.origem.data ? `Assinado em ${dataBr(l.origem.data)}` : "Sem data de início"}
                              {l.origem.fonte === "senior" && <span className="text-amber-700"> · pelo início no Senior (fora do cadastro do Comercial)</span>}
                              {l.origem.fonte === "cadastro" && <span> · cadastro do Comercial</span>}
                            </span>
                          </Celula>
                          <Celula className="text-right tabular-nums text-gray-900"><span title={moeda(l.noAno)}>{l.noAno !== 0 ? moedaCompacta(l.noAno) : <span className="text-gray-300">–</span>}</span></Celula>
                          <Celula className="tabular-nums text-gray-600">{total.noAno > 0 && l.noAno !== 0 ? percentual(l.noAno / total.noAno, 1) : <span className="text-gray-300">–</span>}</Celula>
                          <Celula className="text-right tabular-nums text-gray-600"><span title={moeda(l.ritmo)}>{l.ritmo > 0.004 ? moedaCompacta(l.ritmo) : <span className="text-gray-300">–</span>}</span></Celula>
                          <Celula className="text-right tabular-nums">
                            {l.contratosSenior.length === 0 ? <span className="text-gray-300" title="Sem contrato de venda no Senior">–</span> : <span className={l.saldo < 0 ? "text-red-600" : "text-gray-900"} title={moeda(l.saldo)}>{moedaCompacta(l.saldo)}</span>}
                            {l.saldoSemMedicao > 0.005 && <span className="block text-[11.5px] text-amber-700">sem medição recente</span>}
                            {l.saldo < -0.005 && <span className="block text-[11.5px] text-red-600">medido acima do contratado</span>}
                          </Celula>
                          <Celula><AteQuando fim={l.fim} alemDoHorizonte={l.alemDoHorizonte} saldo={l.saldo} mesAtual={mesAtual} /></Celula>
                          <Celula><PrazoDoContrato prazo={l.origem.prazo} saldoVencido={l.saldoVencido} alemDoPrazo={l.alemDoPrazo} /></Celula>
                        </tr>
                      ))}
                    </Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-gray-50 font-semibold text-gray-900">
                  <td className="border-t-2 border-gray-200 px-2.5 py-2 text-left">Total ({total.contratos})</td>
                  <td className="border-t-2 border-gray-200 px-2.5 py-2 text-right tabular-nums" title={moeda(total.noAno)}>{moedaCompacta(total.noAno)}</td>
                  <td className="border-t-2 border-gray-200 px-2.5 py-2 text-left tabular-nums">{total.noAno > 0 ? "100%" : "–"}</td>
                  <td className="border-t-2 border-gray-200 px-2.5 py-2 text-right tabular-nums" title={total.ritmo === null ? undefined : moeda(total.ritmo)}>{total.ritmo !== null && total.ritmo > 0.004 ? moedaCompacta(total.ritmo) : "–"}</td>
                  <td className="border-t-2 border-gray-200 px-2.5 py-2 text-right tabular-nums" title={moeda(total.saldo)}>{moedaCompacta(total.saldo)}</td>
                  <td className="border-t-2 border-gray-200 px-2.5 py-2" />
                  <td className="border-t-2 border-gray-200 px-2.5 py-2" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-gray-500">
          {`Ano de origem: assinatura do contrato inicial no cadastro do Comercial (${plural(safra.fontes.cadastro, "contrato", "contratos")}); onde o contrato não está no cadastro, o início dele no Senior (${safra.fontes.senior})${safra.fontes.semData > 0 ? `; ${safra.fontes.semData} sem data` : ""}. `}
          {`Faturamento do Resultado geral; saldo e medição da aba Carteira${finalizado ? ` (Senior, ${dataHoraCurta(finalizado)})` : ""}.`}
          {conferencia && (conferencia.fecha
            ? <span className="text-emerald-700"> A soma dos anos fecha com o faturamento do Resultado geral, ao centavo.</span>
            : <span className="text-amber-700"> Atenção: a soma dos anos difere do faturamento do Resultado geral em {moeda(Math.abs(conferencia.diferenca))}.</span>)}
        </p>
      </Cartao>

      <Cartao
        titulo="Até quando ainda vem medição"
        subtitulo="O saldo a medir de cada contrato, distribuído no ritmo dos últimos 3 meses medidos e sem passar do prazo do contrato. Estimativa simples: não inclui novos contratos nem aditivos"
      >
        {projecao.colunas.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-200 px-5 py-10 text-center text-sm text-gray-500">Nenhum contrato com saldo a medir e medição recente.</p>
        ) : (
          <ColunasEmpilhadas
            meses={projecao.colunas.map((x) => x.chave)} series={projecao.series} temDado={projecao.colunas.map(() => true)} mesRef={-1} altura={290}
            rotulo="Medição prevista por ano, dividida pelo ano de origem do contrato" rotuloTotal="Medição prevista"
            rotuloDoPonto={(k) => porChaveDaProjecao.get(k)?.rotulo ?? k} rotuloLongo={(k) => porChaveDaProjecao.get(k)?.rotuloLongo ?? k}
          />
        )}
        <p aria-label="De que é feito o saldo a medir" className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 rounded-xl bg-gray-50 px-3 py-2 text-[12.5px] text-gray-600">
          {partesDoSaldo.map((p, i) => (
            <span key={p.rotulo} className="whitespace-nowrap">
              {i > 0 && <span className="mr-1.5 text-gray-400">{p.valor < 0 ? "−" : "+"}</span>}
              {p.rotulo} <b className="font-semibold tabular-nums text-gray-900" title={moeda(p.valor)}>{moedaCompacta(Math.abs(p.valor))}</b>
            </span>
          ))}
          <span className="whitespace-nowrap"><span className="mr-1.5 text-gray-400">=</span>Saldo a medir <b className="font-semibold tabular-nums text-gray-900" title={moeda(total.saldo)}>{moedaCompacta(total.saldo)}</b></span>
        </p>
      </Cartao>
    </div>
  );
}
