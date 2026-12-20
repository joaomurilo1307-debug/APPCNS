"use client";

// Rito de Gestao, aba "Carteira": o que esta contratado, o que ja foi medido e o saldo a medir de cada contrato, e a medicao mes a mes (tela Receita e Medicao: pedidos de venda do Senior).
// E' o quadro de faturamento por contrato e mes da Plataforma de Gestao, montado so' com o que o Senior ja trouxe: nao ha previsao digitada. A cobertura em meses e' uma conta simples
// (saldo a medir dividido pela media dos ultimos meses medidos) e a tela diz isso.

import { useEffect, useMemo, useState } from "react";
import BotaoExcel from "@/components/BotaoExcel";
import { Cartao, Kpi } from "@/components/custos/ui";
import { COR, corDoResultado } from "@/components/resultado/graficos";
import { dataHoraCurta, mesCurto, moeda, moedaCompacta, percentual } from "@/lib/custos/formato";
import { abaDeLinhas, type AbaExcel } from "@/lib/exportarExcel";
import { mesesDoAno, resumirNumero, somar } from "@/lib/rito/calculos";
import { coberturaEmMeses, mediaUltimosMeses, medidoPorMes, resumirCarteira, type ContratoMedicao } from "@/lib/rito/carteira";
import { GraficoSerie, SERIE } from "./graficos";
import { Aviso, abrevDoMes, compacto } from "./ui";

type RespostaMedicao = { mesAtual: string; contratos: ContratoMedicao[]; atualizacao?: { ultimaOk?: { finalizadoEm?: string | null } | null } | null };
type Carga = { estado: "carregando" } | { estado: "erro"; mensagem: string } | { estado: "ok"; dados: RespostaMedicao };

const nomeDe = (c: ContratoMedicao): string => c.ccuNome ?? `Contrato ${c.numCtr}`;

export default function Carteira({ ano, mesRef, mesParcial, onAbrir, podeAbrir }: {
  ano: number; mesRef: number; mesParcial: string;
  /** Abre a gaveta do contrato (ficha e resultado mes a mes) pelo CCU; so' nos contratos que `podeAbrir` aceita (os que tem linha de resultado). */
  onAbrir?: (ccu: string) => void; podeAbrir?: (ccu: string | null) => boolean;
}) {
  const [carga, setCarga] = useState<Carga>({ estado: "carregando" });
  const [busca, setBusca] = useState("");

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

  const contratos = useMemo(() => (carga.estado === "ok" ? carga.dados.contratos : []), [carga]);
  const meses = useMemo(() => mesesDoAno(ano), [ano]);
  const ate = Math.min(Math.max(mesRef, 0), 11);
  const mesAtual = carga.estado === "ok" ? carga.dados.mesAtual : mesParcial;
  const temDado = useMemo(() => meses.map((m) => m <= mesAtual), [meses, mesAtual]);
  const ordenados = useMemo(() => [...contratos].sort((a, b) => b.saldo - a.saldo), [contratos]);
  const linhas = useMemo(() => ordenados.map((c) => {
    const porMesDoContrato = new Map(c.serie.map((p) => [p.mes, p.valor] as const));
    return { c, v: meses.map((m) => porMesDoContrato.get(m) ?? 0) };
  }), [ordenados, meses]);
  const resumo = useMemo(() => resumirCarteira(contratos), [contratos]);
  const porMes = useMemo(() => medidoPorMes(contratos, ano), [contratos, ano]);
  const numeros = resumirNumero(porMes, temDado, ate);
  const mediaRecente = mediaUltimosMeses(porMes, temDado, ate, 3);
  const cobertura = coberturaEmMeses(resumo.saldo, mediaRecente);
  const noAno = somar(porMes);
  const maxMes = Math.max(1, ...linhas.flatMap((l) => l.v.map((x) => Math.abs(x))));
  const filtro = busca.trim().toLowerCase();
  const visiveis = linhas.filter(({ c }) => !filtro || nomeDe(c).toLowerCase().includes(filtro) || c.numCtr.toLowerCase().includes(filtro) || (c.codccu ?? "").includes(filtro));
  const medicaoPorMes: (number | null)[] = meses.map((_, i) => (temDado[i] ? porMes[i] : null));

  if (carga.estado === "carregando") {
    return (
      <div className="space-y-4" aria-busy aria-label="Carregando a carteira">
        <div className="h-28 animate-pulse rounded-2xl bg-gray-200/70" />
        <div className="h-72 animate-pulse rounded-2xl bg-gray-200/70" />
      </div>
    );
  }
  if (carga.estado === "erro") return <Aviso tom="erro">{carga.mensagem}</Aviso>;

  const finalizado = carga.dados.atualizacao?.ultimaOk?.finalizadoEm;
  if (!contratos.length) {
    return <Cartao titulo="Carteira"><p className="rounded-xl border border-dashed border-gray-200 px-5 py-10 text-center text-sm text-gray-500">Nenhum contrato com medição no Senior para os seus acessos.</p></Cartao>;
  }

  const exportar = (): AbaExcel[] => {
    const tabela: (string | number | null)[][] = [["Contrato", "Nº do contrato", "CCU", ...meses.map((m) => mesCurto(m)), "Medido no ano", "Contratado", "Medido (total)", "Saldo a medir", "% medido"]];
    for (const { c, v } of linhas) tabela.push([nomeDe(c), c.numCtr, c.codccu, ...v.map((x, i) => (temDado[i] ? x : null)), somar(v), c.valorContratado, c.valorMedido, c.saldo, c.valorContratado > 0 ? c.valorMedido / c.valorContratado : null]);
    tabela.push(["Total", "", "", ...porMes.map((x, i) => (temDado[i] ? x : null)), noAno, resumo.contratado, resumo.medido, resumo.saldo, resumo.pctMedido]);
    return [abaDeLinhas("Carteira", tabela, `Carteira ${ano} · medição do Senior (Receita e Medição)${finalizado ? ` · atualizada em ${dataHoraCurta(finalizado)}` : ""}`, true, { "% medido": "percentual" })];
  };

  return (
    <div className="space-y-5">
      {resumo.acimaDoContratado > 0 && (
        <Aviso tom="info">{resumo.acimaDoContratado} {resumo.acimaDoContratado === 1 ? "contrato aparece medido" : "contratos aparecem medidos"} acima do valor contratado: o saldo {resumo.acimaDoContratado === 1 ? "dele é negativo" : "deles é negativo"} e reduz o saldo total.</Aviso>
      )}

      <section aria-label="Resumo da carteira" className="grid grid-cols-1 gap-3 min-[700px]:grid-cols-2 min-[1200px]:grid-cols-4">
        <Kpi rotulo="Contratado" valor={moedaCompacta(resumo.contratado)} detalhe={`${resumo.contratos} ${resumo.contratos === 1 ? "contrato" : "contratos"} com medição`} />
        <Kpi rotulo="Medido até hoje" valor={moedaCompacta(resumo.medido)} detalhe={resumo.pctMedido === null ? "sem valor contratado" : `${percentual(resumo.pctMedido, 1)} do contratado`} />
        <Kpi rotulo="Saldo a medir" valor={moedaCompacta(resumo.saldo)} detalhe={cobertura === null ? "sem medição recente para estimar o prazo" : `dá para ${cobertura.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} meses no ritmo dos últimos 3 meses medidos`} destaque />
        <Kpi rotulo={`Medido em ${ano}`} valor={moedaCompacta(noAno)} detalhe={numeros.media === null ? "sem medição no ano" : `${moedaCompacta(numeros.media)} por mês, em média`} />
      </section>

      <Cartao titulo="Carteira contratada" subtitulo="Quanto do valor contratado já foi medido e quanto ainda falta medir (Receita e Medição, pedidos de venda do Senior)">
        <div className="flex h-4 w-full overflow-hidden rounded-full bg-gray-100" role="img" aria-label={resumo.pctMedido === null ? "Sem valor contratado" : `${percentual(resumo.pctMedido, 0)} do contratado já foi medido`}>
          <span className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, (resumo.pctMedido ?? 0) * 100))}%`, background: SERIE.medicao }} />
        </div>
        <p className="mt-2 flex flex-wrap justify-between gap-x-6 gap-y-1 text-[13px] text-gray-600">
          <span><b className="font-semibold text-gray-900">{moedaCompacta(resumo.medido)}</b> medidos{resumo.pctMedido === null ? "" : ` (${percentual(resumo.pctMedido, 0)} do contratado)`}</span>
          <span><b className="font-semibold text-gray-900">{moedaCompacta(resumo.saldo)}</b> a medir de {moedaCompacta(resumo.contratado)} contratados</span>
        </p>
      </Cartao>

      <Cartao titulo="Medição mês a mês" subtitulo={`Valor medido em cada mês de ${ano}, somando todos os contratos. A linha tracejada é a média mensal do ano até ${abrevDoMes(meses[ate])}. Passe o mouse para ver cada mês`}>
        <GraficoSerie
          meses={meses} series={[{ id: "medicao", rotulo: "Medição", cor: SERIE.medicao, valores: medicaoPorMes, area: true }]} mesRef={ate} parcial={mesParcial}
          referencia={numeros.media !== null ? { rotulo: "Média mensal", valor: numeros.media } : null} rotulo="Medição mês a mês"
        />
      </Cartao>

      <Cartao
        titulo="Contrato por mês"
        subtitulo={`Medição de cada contrato em cada mês de ${ano}, com o contratado, o medido total e o saldo a medir. Quanto mais forte o verde, maior a medição${finalizado ? `. Medição do Senior de ${dataHoraCurta(finalizado)}` : ""}`}
        acao={
          <div className="flex flex-wrap items-center gap-3">
            <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar contrato ou CCU" aria-label="Buscar contrato" className="w-56 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[13px] focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand" />
            <BotaoExcel arquivo={`rito-carteira-${ano}`} gerar={exportar} />
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px] border-separate border-spacing-0 whitespace-nowrap text-[12px]">
            <thead>
              <tr className="text-[11.5px] uppercase tracking-wide text-gray-500">
                <th className="sticky left-0 z-[1] min-w-[150px] border-b border-gray-200 bg-white px-2.5 py-2 text-left font-semibold">Contrato</th>
                {meses.map((m, i) => <th key={m} className={`border-b border-gray-200 px-1 py-2 text-right font-semibold ${i === ate ? "bg-sky-50 text-sky-800" : ""}`}>{abrevDoMes(m)}{m === mesParcial ? "*" : ""}</th>)}
                <th className="border-b border-l border-gray-200 px-1.5 py-2 text-right font-semibold">No ano</th>
                <th className="border-b border-gray-200 px-1.5 py-2 text-right font-semibold">Contratado</th>
                <th className="border-b border-gray-200 px-1.5 py-2 text-right font-semibold">Medido</th>
                <th className="border-b border-gray-200 px-1.5 py-2 text-right font-semibold">Saldo</th>
                <th className="border-b border-gray-200 px-1.5 py-2 text-left font-semibold">% medido</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map(({ c, v }) => {
                const pct = c.valorContratado > 0 ? c.valorMedido / c.valorContratado : null;
                return (
                  <tr key={c.numCtr} className="hover:bg-gray-50/70">
                    <td className="sticky left-0 z-[1] border-b border-gray-50 bg-white px-2.5 py-1.5 text-left">
                      {onAbrir && c.codccu && podeAbrir?.(c.codccu)
                        ? <button type="button" onClick={() => onAbrir(c.codccu!)} title={`${nomeDe(c)} · abrir o contrato`} className="block max-w-[150px] truncate text-left font-medium text-gray-800 hover:text-brand">{nomeDe(c)}</button>
                        : <span className="block max-w-[150px] truncate font-medium text-gray-800" title={nomeDe(c)}>{nomeDe(c)}</span>}
                      <span className="block max-w-[150px] truncate text-[11.5px] text-gray-400">{`Contrato ${c.numCtr}`}{c.codccu ? ` · CCU ${c.codccu}` : ""}{c.maisDeUmCcu ? " · vários CCU" : ""}</span>
                    </td>
                    {v.map((x, i) => (
                      <td key={meses[i]} style={temDado[i] && x !== 0 ? corDoResultado(x, maxMes) : {}} title={temDado[i] ? moeda(x) : undefined} className={`border-b border-white px-1 py-1.5 text-right tabular-nums ${meses[i] === mesParcial ? "italic" : ""}`}>
                        {temDado[i] && x !== 0 ? compacto(x) : <span className="text-gray-300">–</span>}
                      </td>
                    ))}
                    <td className="border-b border-l border-gray-100 px-1.5 py-1.5 text-right font-medium tabular-nums text-gray-900" title={moeda(somar(v))}>{compacto(somar(v))}</td>
                    <td className="border-b border-gray-50 px-1.5 py-1.5 text-right tabular-nums text-gray-700" title={moeda(c.valorContratado)}>{compacto(c.valorContratado)}</td>
                    <td className="border-b border-gray-50 px-1.5 py-1.5 text-right tabular-nums text-gray-700" title={moeda(c.valorMedido)}>{compacto(c.valorMedido)}</td>
                    <td className={`border-b border-gray-50 px-1.5 py-1.5 text-right font-medium tabular-nums ${c.saldo < 0 ? "text-red-600" : "text-gray-900"}`} title={moeda(c.saldo)}>{compacto(c.saldo)}</td>
                    <td className="border-b border-gray-50 px-1.5 py-1.5">
                      <span className="flex items-center gap-2">
                        <span className="h-2 w-8 shrink-0 overflow-hidden rounded-full bg-gray-100" aria-hidden><span className="block h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, (pct ?? 0) * 100))}%`, background: pct !== null && pct > 1 ? COR.retencao : COR.receita }} /></span>
                        <span className={`tabular-nums ${pct !== null && pct > 1 ? "font-medium text-amber-700" : "text-gray-600"}`}>{pct === null ? "–" : percentual(pct, 0)}</span>
                      </span>
                    </td>
                  </tr>
                );
              })}
              {!visiveis.length && <tr><td colSpan={meses.length + 6} className="px-3 py-8 text-center text-sm text-gray-500">Nenhum contrato encontrado para a busca.</td></tr>}
            </tbody>
            <tfoot>
              <tr className="bg-gray-50 font-semibold text-gray-900">
                <td className="sticky left-0 z-[1] border-t-2 border-gray-200 bg-gray-50 px-2.5 py-2 text-left">Total ({resumo.contratos})</td>
                {porMes.map((x, i) => <td key={meses[i]} title={temDado[i] ? moeda(x) : undefined} className={`border-t-2 border-gray-200 px-1 py-2 text-right tabular-nums ${i === ate ? "bg-sky-50" : ""}`}>{temDado[i] ? compacto(x) : <span className="text-gray-300">–</span>}</td>)}
                <td className="border-l border-t-2 border-gray-200 px-1.5 py-2 text-right tabular-nums" title={moeda(noAno)}>{compacto(noAno)}</td>
                <td className="border-t-2 border-gray-200 px-1.5 py-2 text-right tabular-nums" title={moeda(resumo.contratado)}>{compacto(resumo.contratado)}</td>
                <td className="border-t-2 border-gray-200 px-1.5 py-2 text-right tabular-nums" title={moeda(resumo.medido)}>{compacto(resumo.medido)}</td>
                <td className="border-t-2 border-gray-200 px-1.5 py-2 text-right tabular-nums" title={moeda(resumo.saldo)}>{compacto(resumo.saldo)}</td>
                <td className="border-t-2 border-gray-200 px-1.5 py-2 text-left tabular-nums">{resumo.pctMedido === null ? "–" : percentual(resumo.pctMedido, 0)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="mt-2 text-xs text-gray-500">
          {"Contratado, medido e saldo são os da tela Receita e Medição (pedidos de venda do Senior); a coluna No ano soma a medição dos meses de " + ano + ". A cobertura do saldo é uma conta simples: saldo a medir dividido pela média dos últimos 3 meses medidos, e não um prazo contratual."}
          {meses.includes(mesParcial) ? " * Mês em andamento." : ""}
        </p>
      </Cartao>
    </div>
  );
}
