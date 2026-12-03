"use client";

// Aba P0 > Receita: o previsto de faturamento do contrato, item a item (cada linha da planilha de medicoes), mes a mes, comparado com o
// realizado da aba Receita e Medicao (NF + ND + medido ainda sem nota) no TOTAL do mes e, mais abaixo, LINHA A LINHA: cada item do P0
// (Coordenador, Biologo, ...) contra a mesma linha do contrato no Senior (o medido nos pedidos, por linha E160CVS), pareadas pelo nome
// (ReceitaPorLinhaP0 / src/lib/p0/casarReceita.ts). Clicar numa celula do previsto abre as linhas do P0 por tras daquele valor; clicar no grafico
// destaca o mes na tabela. Dois graficos, mesma logica do P0 de custos: "Previsto x realizado" (mensal/acumulado) e "Acompanhamento mensal"
// (linha/acumulado, so' aparece quando ja' ha' realizado no periodo). Abaixo do total previsto e do realizado, a tabela mostra o DESVIO de cada
// mes fechado (realizado - previsto, em R$ e em % do previsto); o mes em andamento mostra o realizado mas so' entra no desvio quando fechar.

import { useMemo, useState } from "react";
import { serieDaConta, soma } from "@/lib/custos/agregacao";
import { mesCurto, moeda, moedaCompacta, percentual } from "@/lib/custos/formato";
import { compararReceitaMensal } from "@/lib/p0/horizonte";
import { mesesEntre, type P0Custos } from "@/lib/p0/montar";
import { Cartao, Kpi } from "@/components/custos/ui";
import { Sparkline, estiloCelulaCalor } from "@/components/custos/graficos";
import TabelaFixa, { LARGURA_TABELA, largurasMeses } from "@/components/custos/tabelaFixa";
import GraficoPrevistoRealizado, { LegendaPrevistoRealizado } from "./GraficoPrevistoRealizado";
import PeriodoP0 from "./PeriodoP0";
import DetalheP0, { type AlvoP0 } from "./DetalheP0";
import ReceitaPorLinhaP0 from "./ReceitaPorLinhaP0";
import { useP0Custos } from "./useP0Custos";
import { useRealizadoReceitaDoContrato } from "./useRealizadoReceitaDoContrato";
import { corDeltaReceita, pctSinal } from "./comparativoComum";

const vc = (v: number) => moedaCompacta(v).replace("R$ ", "");
/** Valor compacto com sinal: "+12,3 mil" / "−4 mil" / "0". */
const vcSinal = (d: number) => `${d > 0.005 ? "+" : d < -0.005 ? "−" : ""}${vc(Math.abs(d))}`;

export default function P0ReceitaContrato({ codccu }: { codccu: string }) {
  const estado = useP0Custos(codccu, "receita");
  if (estado.estado === "carregando") return <div className="h-72 animate-pulse rounded-2xl bg-gray-200/70" aria-busy />;
  if (estado.estado === "erro") return <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800">{estado.mensagem}</div>;
  if (estado.estado === "sem") {
    return (
      <Cartao titulo="P0 de receita" subtitulo="O que o contrato prevê faturar, item a item, mês a mês, pela planilha de medições">
        <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50/60 px-5 py-9 text-center">
          <p className="text-base font-medium text-gray-700">Este contrato não tem receita no P0.</p>
          <p className="mx-auto mt-1 max-w-2xl text-sm text-gray-500">Quando o P0 do contrato tiver a previsão de faturamento cadastrada, ela aparece aqui, item a item, mês a mês. Nada é estimado nem preenchido automaticamente.</p>
        </div>
      </Cartao>
    );
  }
  return <VisaoReceita codccu={codccu} p0={estado.p0} />;
}

function VisaoReceita({ codccu, p0 }: { codccu: string; p0: P0Custos }) {
  const mesesP = useMemo(() => mesesEntre(p0.mesIni, p0.mesFim), [p0.mesIni, p0.mesFim]);
  const [deEsc, setDeEsc] = useState<string | null>(null);
  const [ateEsc, setAteEsc] = useState<string | null>(null);
  const [modoCol, setModoCol] = useState<"mensal" | "acumulado">("mensal");
  const [modo, setModo] = useState<"linha" | "acumulado">("linha");
  const [mesDestaque, setMesDestaque] = useState<string | null>(null);
  const mesAtual = new Date().toISOString().slice(0, 7);
  const mesCorrente = mesesP.includes(mesAtual) ? mesAtual : "";

  const de = deEsc && mesesP.includes(deEsc) ? deEsc : mesesP[0];
  const ateBruto = ateEsc && mesesP.includes(ateEsc) ? ateEsc : mesesP[mesesP.length - 1];
  const ate = ateBruto < de ? de : ateBruto;
  const mesesJ = useMemo(() => mesesP.slice(mesesP.indexOf(de), mesesP.indexOf(ate) + 1), [mesesP, de, ate]);

  const realizado = useRealizadoReceitaDoContrato(codccu, de, ate);
  const limiteRealizado = realizado.mesAtual || mesAtual;

  const linhas = useMemo(
    () =>
      p0.contas
        .map((conta) => {
          const serie = serieDaConta(conta, mesesJ);
          return { conta, serie, total: soma(serie) };
        })
        .filter((l) => l.serie.some((v) => v !== 0))
        .sort((a, b) => b.total - a.total),
    [p0.contas, mesesJ]
  );
  const previstoJ = useMemo(() => mesesJ.map((_, i) => soma(linhas.map((l) => l.serie[i]))), [mesesJ, linhas]);
  const realizadoJ = useMemo(() => mesesJ.map((m) => (m <= limiteRealizado ? realizado.porMes.get(m) ?? 0 : null)), [mesesJ, realizado, limiteRealizado]);
  // desvio de cada mes FECHADO (realizado - previsto, e em % do previsto). So' existe quando o realizado ja' foi lido e ha' contrato de medicao
  // vinculado: sem isso o realizado e' zero por falta de leitura, e o desvio sairia como "-100%" por engano.
  const desvio = useMemo(
    () =>
      !realizado.carregando && !realizado.erro && realizado.numCtr
        ? compararReceitaMensal({
            meses: mesesJ,
            previsto: new Map(mesesJ.map((m, i) => [m, previstoJ[i]] as [string, number])),
            periodo: { mesIni: p0.mesIni, mesFim: p0.mesFim },
            realizado: realizado.porMes,
            mesAtual: limiteRealizado,
          })
        : null,
    [mesesJ, previstoJ, p0.mesIni, p0.mesFim, realizado, limiteRealizado]
  );
  const totalJ = soma(previstoJ);
  const totalRealizadoJ = soma(realizadoJ.filter((v): v is number => v !== null));
  const maxCelula = Math.max(1, ...linhas.flatMap((l) => l.serie.map((v) => Math.abs(v))));
  const maior = linhas[0] ?? null;
  const temRealizado = !realizado.carregando && realizadoJ.some((v) => v !== null && v > 0.005);
  const fechados = desvio?.fechados ?? null;
  const tituloDesvioTotal = fechados
    ? `Soma dos ${fechados.n} ${fechados.n === 1 ? "mês fechado" : "meses fechados"} (até ${mesCurto(fechados.ate)}): previsto ${moeda(fechados.previsto)} · realizado ${moeda(fechados.realizado)}`
    : "Nenhum mês fechado com previsto e realizado ainda";

  const [alvo, setAlvo] = useState<AlvoP0 | null>(null);

  return (
    <div className="space-y-5">
      <Cartao titulo="P0 de receita" subtitulo={`Faturamento previsto no P0 · ${mesCurto(p0.mesIni)} a ${mesCurto(p0.mesFim)} · ${mesesP.length} meses`}>
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-[13.5px] text-amber-900">
          Aqui aparece o <b className="font-semibold">previsto</b>, item a item, direto da planilha de medições da área, comparado com o{" "}
          <b className="font-semibold">realizado</b> do Senior, mês a mês: no total (NF + ND + medido ainda sem nota) e, mais abaixo, linha a linha —
          cada item do P0 contra a mesma linha do contrato no Senior (Coordenador com Coordenador, Biólogo com Biólogo…), pareadas pelo nome.
        </p>
        {p0.origem && <p className="mt-3 text-[12px] leading-snug text-gray-400">Fonte: {p0.origem}</p>}
        {realizado.numCtr && (
          <a href={`/medicao/${encodeURIComponent(realizado.numCtr)}`} className="mt-3 inline-block text-[13px] font-medium text-brand hover:text-brand-dark">
            Ver a medição realizada linha a linha ↗
          </a>
        )}
        {realizado.erro && <p className="mt-3 text-[12.5px] text-amber-700">Realizado: {realizado.erro}</p>}
        {!realizado.carregando && !realizado.numCtr && !realizado.erro && (
          <p className="mt-3 text-[12.5px] text-gray-400">Ainda não há contrato de medição do Senior vinculado a este centro de custo — o realizado não aparece até esse vínculo existir.</p>
        )}
      </Cartao>

      <PeriodoP0 meses={mesesP} de={de} ate={ate} mesCorrente={mesCorrente} onMudar={(d, a) => { setDeEsc(d); setAteEsc(a); }} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Kpi rotulo={mesesJ.length === mesesP.length ? "Previsto de receita no P0" : "Previsto de receita no período"} valor={moedaCompacta(totalJ)} detalhe={`${linhas.length} ${linhas.length === 1 ? "linha" : "linhas"} · ${mesesJ.length} ${mesesJ.length === 1 ? "mês" : "meses"}`} destaque lateral={<Sparkline valores={previstoJ} largura={132} altura={30} />} />
        <Kpi rotulo="Realizado no período" valor={realizado.carregando ? "…" : moedaCompacta(totalRealizadoJ)} detalhe="NF + ND + medido sem nota, do Senior" />
        <Kpi rotulo="Maior linha prevista" valor={<span className="block truncate text-lg">{maior ? maior.conta.contaFinanceira : "—"}</span>} detalhe={maior && totalJ ? `${moedaCompacta(maior.total)} · ${percentual(maior.total / totalJ, 0)} do previsto` : undefined} />
      </div>

      <Cartao
        titulo="Previsto × realizado, mês a mês"
        subtitulo={modoCol === "acumulado" ? "Quanto o P0 previa acumular e quanto o Senior já reconheceu de receita" : "O que o P0 previa faturar em cada mês contra o que o Senior já reconheceu · os meses por vir mostram só o previsto"}
        acao={
          <div className="inline-flex overflow-hidden rounded-lg border border-gray-200" role="group" aria-label="Tipo de gráfico">
            {(["mensal", "acumulado"] as const).map((k) => (
              <button key={k} type="button" onClick={() => setModoCol(k)} className={`px-3 py-1.5 text-[13px] font-medium ${modoCol === k ? "bg-brand text-white" : "bg-white text-gray-600 hover:bg-gray-50"}`}>
                {k === "mensal" ? "Mensal" : "Acumulado"}
              </button>
            ))}
          </div>
        }
      >
        <div className="mb-3">
          <LegendaPrevistoRealizado modo={modoCol} temRealizado={temRealizado} />
        </div>
        <GraficoPrevistoRealizado meses={mesesJ} previsto={previstoJ} realizado={realizadoJ} mesCorrente={mesCorrente} modo={modoCol} mesDestaque={mesDestaque ?? undefined} onMesClick={setMesDestaque} />
        {!temRealizado && <p className="mt-2 text-[13px] text-gray-500">Ainda não há realizado no período. O previsto continua valendo; o realizado aparece aqui assim que o Senior reconhecer a receita.</p>}
      </Cartao>

      {temRealizado && (
        <Cartao
          titulo="Acompanhamento mensal"
          subtitulo={modo === "acumulado" ? "Quanto o P0 previa acumular e quanto o Senior já reconheceu de receita · * mês em andamento (só o já reconhecido)" : "A linha do realizado contra a linha do previsto no P0, mês a mês · * mês em andamento (só o já reconhecido)"}
          acao={
            <div className="inline-flex overflow-hidden rounded-lg border border-gray-200" role="group" aria-label="Tipo de gráfico">
              {(["linha", "acumulado"] as const).map((k) => (
                <button key={k} type="button" onClick={() => setModo(k)} className={`px-3 py-1.5 text-[13px] font-medium ${modo === k ? "bg-brand text-white" : "bg-white text-gray-600 hover:bg-gray-50"}`}>
                  {k === "linha" ? "Mensal" : "Acumulado"}
                </button>
              ))}
            </div>
          }
        >
          <div className="mb-3">
            <LegendaPrevistoRealizado modo={modo} temRealizado={temRealizado} />
          </div>
          <GraficoPrevistoRealizado meses={mesesJ} previsto={previstoJ} realizado={realizadoJ} mesCorrente={mesCorrente} modo={modo} mesDestaque={mesDestaque ?? undefined} onMesClick={setMesDestaque} />
        </Cartao>
      )}

      <Cartao titulo="Receita prevista × mês, item a item" subtitulo="Clique numa célula para ver as linhas do P0 por trás do valor · abaixo do total: o realizado do Senior e o desvio de cada mês fechado">
        <TabelaFixa larguras={largurasMeses(mesesJ.length, { primeira: 300, antes: [LARGURA_TABELA.total] })} rotulo="Receita prevista por item e por mês" className="rounded-xl border border-gray-100">
          <thead>
            <tr>
              <th className="tm-fixa">Item</th>
              <th className="tm-n">Total</th>
              {mesesJ.map((m) => (
                <th key={m} className={`tm-n ${m === mesDestaque ? "bg-brand-light/70 text-gray-900" : ""}`}>
                  {mesCurto(m)}
                  {m === limiteRealizado ? "*" : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={`${l.conta.codigo ?? "x"}|${l.conta.contaFinanceira}`} className="hover:bg-gray-50/70">
                <td className="tm-fixa font-medium text-gray-800" title={l.conta.contaFinanceira}>
                  {/* nome do item pode ser longo (atividade da planilha de medicao): até 2 linhas na mesma altura de linha, o resto vai no title */}
                  <span className="line-clamp-2 whitespace-normal leading-[1.2]">{l.conta.contaFinanceira}</span>
                </td>
                <td className="tm-n font-semibold text-gray-900" title={moeda(l.total)}>{moedaCompacta(l.total)}</td>
                {l.serie.map((v, i) => (
                  <td key={mesesJ[i]} className={`tm-cel ${mesesJ[i] === mesDestaque ? "bg-brand-light/40" : ""}`} title={`${l.conta.contaFinanceira} · ${mesCurto(mesesJ[i])}: ${moeda(v)} previsto`}>
                    {v ? (
                      <button
                        type="button"
                        onClick={() => setAlvo({ codccu, conta: l.conta.contaFinanceira, mes: mesesJ[i], valor: v, reembolsavel: false, rotulo: "Receita", tipo: "receita" })}
                        className="tm-valor hover:ring-1 hover:ring-brand/40"
                        style={estiloCelulaCalor(v, maxCelula)}
                      >
                        {vc(v)}
                      </button>
                    ) : (
                      <span className="tm-valor tm-vazio">–</span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="tm-total text-gray-900">
              <td className="tm-fixa">Total previsto</td>
              <td className="tm-n" title={moeda(totalJ)}>{moedaCompacta(totalJ)}</td>
              {previstoJ.map((v, i) => (
                <td key={mesesJ[i]} className={`tm-n ${mesesJ[i] === mesDestaque ? "bg-brand-light/40" : ""}`} title={moeda(v)}>{vc(v)}</td>
              ))}
            </tr>
            <tr className="text-gray-600">
              <td className="tm-fixa">Realizado (Senior)</td>
              <td className="tm-n" title={moeda(totalRealizadoJ)}>{realizado.carregando ? "…" : moedaCompacta(totalRealizadoJ)}</td>
              {realizadoJ.map((v, i) => (
                <td key={mesesJ[i]} className={`tm-n ${mesesJ[i] === mesDestaque ? "bg-brand-light/40" : ""}`} title={v === null ? "sem dado" : moeda(v)}>{v === null ? <span className="text-gray-300">–</span> : vc(v)}</td>
              ))}
            </tr>
            {desvio && (
              <>
                <tr>
                  <td className="tm-fixa text-gray-800" title="Realizado − previsto, só nos meses fechados">
                    Desvio (R$) <span className="ml-1 text-[11px] font-normal text-gray-400">realizado − previsto</span>
                  </td>
                  <td className={`tm-n font-semibold ${fechados ? corDeltaReceita(fechados.delta) : "text-gray-300"}`} title={tituloDesvioTotal}>{fechados ? vcSinal(fechados.delta) : "—"}</td>
                  {desvio.meses.map((l) => (
                    <td
                      key={l.mes}
                      className={`tm-n ${l.delta !== null ? `font-medium ${corDeltaReceita(l.delta)}` : "text-gray-300"} ${l.mes === mesDestaque ? "bg-brand-light/40" : ""}`}
                      title={l.delta !== null ? `${mesCurto(l.mes)}: ${moeda(l.realizado ?? 0)} realizado − ${moeda(l.previsto ?? 0)} previsto` : l.parcial ? "Mês em andamento: só entra no desvio quando fechar" : "Sem previsto e realizado para comparar neste mês"}
                    >
                      {l.delta !== null ? vcSinal(l.delta) : l.parcial ? "em curso" : "—"}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="tm-fixa text-gray-800" title="Desvio em % do previsto do mês">
                    Desvio (%) <span className="ml-1 text-[11px] font-normal text-gray-400">do previsto</span>
                  </td>
                  <td className={`tm-n font-semibold ${fechados ? corDeltaReceita(fechados.delta) : "text-gray-300"}`} title={tituloDesvioTotal}>{fechados ? pctSinal(fechados.pct) : "—"}</td>
                  {desvio.meses.map((l) => (
                    <td
                      key={l.mes}
                      className={`tm-n ${l.delta !== null ? `font-medium ${corDeltaReceita(l.delta)}` : "text-gray-300"} ${l.mes === mesDestaque ? "bg-brand-light/40" : ""}`}
                      title={l.delta !== null ? `${mesCurto(l.mes)}: desvio de ${pctSinal(l.pct)} sobre o previsto` : undefined}
                    >
                      {l.delta !== null ? pctSinal(l.pct) : l.parcial ? "em curso" : "—"}
                    </td>
                  ))}
                </tr>
              </>
            )}
          </tbody>
        </TabelaFixa>
        {desvio && (
          <p className="mt-2 text-xs text-gray-500">
            Desvio = realizado − previsto: verde = faturou mais do que o P0 previa, vermelho = faturou menos. Só entram os meses fechados; o mês em andamento (*) mostra o realizado até agora e entra quando fechar. Na coluna Total, o desvio soma só os meses fechados
            {fechados ? ` (${fechados.n} ${fechados.n === 1 ? "mês" : "meses"}, até ${mesCurto(fechados.ate)})` : ""}.
          </p>
        )}
      </Cartao>

      {!realizado.carregando && realizado.contratos.length > 0 && (
        <Cartao titulo="Previsto × realizado, linha a linha" subtitulo="Cada item do P0 contra a mesma linha do contrato no Senior (o medido nos pedidos), mês a mês · pareadas pelo nome">
          <ReceitaPorLinhaP0
            contas={p0.contas}
            numCtrs={realizado.contratos}
            meses={mesesJ}
            periodo={{ mesIni: p0.mesIni, mesFim: p0.mesFim }}
            mesAtual={limiteRealizado}
            receitaBruta={realizado.porMes.size > 0 ? realizado.porMes : null}
          />
        </Cartao>
      )}

      <DetalheP0 alvo={alvo} onFechar={() => setAlvo(null)} />
    </div>
  );
}
