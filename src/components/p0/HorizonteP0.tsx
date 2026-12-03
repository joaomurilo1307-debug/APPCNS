"use client";

// Corpo do comparativo de varios meses (janela de 3 meses que termina no mes escolhido): o previsto no P0 contra o realizado do Senior, conta a conta,
// mes a mes, com o total da janela. Os numeros vem de compararHorizonte (src/lib/p0/horizonte.ts); aqui so' se apresenta. Nada e' estimado.

import { Fragment, useState } from "react";
import { mesCurto, mesLongo, moeda, moedaCompacta } from "@/lib/custos/formato";
import type { ComparacaoDoHorizonte } from "@/lib/p0/horizonte";
import { SeloReembolsavel } from "@/components/custos/ui";
import TabelaFixa from "@/components/custos/tabelaFixa";
import { SELO, corDelta, dinheiroComSinal, pctSinal } from "./comparativoComum";

const vc = (v: number) => moedaCompacta(v).replace("R$ ", "");
const LARGURA_VALOR_MES = 96; // cada coluna de valor dentro de um mes (P0 ou Real)
const LARGURAS_TOTAL = [128, 128, 140, 76]; // P0, Real, diferenca, % da janela

export default function HorizonteP0({ h, mesCorrente, periodo }: { h: ComparacaoDoHorizonte; mesCorrente: string; periodo: { mesIni: string; mesFim: string } }) {
  const [fechados, setFechados] = useState<Set<string>>(new Set());
  const alternar = (g: string) =>
    setFechados((a) => {
      const n = new Set(a);
      if (n.has(g)) n.delete(g);
      else n.add(g);
      return n;
    });

  const n = h.meses.length;
  const algumP0 = h.temP0.some(Boolean);
  const foraDoP0 = h.meses.filter((_, i) => !h.temP0[i]);
  const emAndamento = h.meses.includes(mesCorrente);
  const todasLinhas = h.grupos.flatMap((g) => g.linhas);
  const temReembolsavel = todasLinhas.some((l) => l.reembolsavel);
  const semPrevisaoValor = todasLinhas.filter((l) => l.status === "sem_previsao").reduce((s, l) => s + l.realizado, 0);
  const semPrevisaoQtd = todasLinhas.filter((l) => l.status === "sem_previsao").length;
  // o total da janela vem logo depois da conta (e' o resultado: fica visivel sem rolar); os meses ficam a direita
  const larguras = [320, ...LARGURAS_TOTAL, ...h.meses.flatMap(() => [LARGURA_VALOR_MES, LARGURA_VALOR_MES])];

  if (!algumP0) {
    return (
      <p className="rounded-xl bg-gray-50 px-4 py-6 text-center text-sm text-gray-600">
        O P0 deste contrato cobre de <b>{mesLongo(periodo.mesIni)}</b> a <b>{mesLongo(periodo.mesFim)}</b>. De {mesLongo(h.meses[0])} a {mesLongo(h.meses[n - 1])} não há previsão para comparar; o realizado do Senior nesses meses foi de <b>{moeda(h.realizado)}</b>.
      </p>
    );
  }

  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-2 text-[13px] sm:grid-cols-4">
        <div className="rounded-xl bg-gray-50 px-3 py-2">
          <p className="text-gray-600">Previsto no P0 · {n} meses</p>
          <p className="text-lg font-semibold tabular-nums text-gray-900">{moedaCompacta(h.previsto)}</p>
        </div>
        <div className="rounded-xl bg-gray-50 px-3 py-2">
          <p className="text-gray-600">Realizado no Senior{emAndamento ? " (parcial)" : ""}</p>
          <p className="text-lg font-semibold tabular-nums text-gray-900">{moedaCompacta(h.realizado)}</p>
        </div>
        <div className={`rounded-xl px-3 py-2 ${h.delta > 0.005 ? "bg-red-50" : h.delta < -0.005 ? "bg-emerald-50" : "bg-gray-50"}`}>
          <p className={corDelta(h.delta)}>{h.delta > 0.005 ? "Acima do P0" : h.delta < -0.005 ? "Abaixo do P0" : "Igual ao P0"}</p>
          <p className={`text-lg font-semibold tabular-nums ${corDelta(h.delta)}`}>
            {h.delta > 0.005 ? "+" : h.delta < -0.005 ? "−" : ""}
            {moedaCompacta(Math.abs(h.delta))} <span className="text-xs font-normal">{pctSinal(h.pct) === "—" ? "" : `(${pctSinal(h.pct)})`}</span>
          </p>
        </div>
        <div className="rounded-xl bg-violet-50 px-3 py-2">
          <p className="text-violet-800">Fora do P0</p>
          <p className="text-lg font-semibold tabular-nums text-violet-800">
            {moedaCompacta(semPrevisaoValor)} <span className="text-xs font-normal">{semPrevisaoQtd} {semPrevisaoQtd === 1 ? "conta" : "contas"}</span>
          </p>
        </div>
      </div>

      {(foraDoP0.length > 0 || emAndamento || temReembolsavel) && (
        <div className="mb-3 space-y-2">
          {foraDoP0.length > 0 && (
            <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[13px] text-amber-950">
              O P0 cobre de <b>{mesCurto(periodo.mesIni)}</b> a <b>{mesCurto(periodo.mesFim)}</b>: em <b>{foraDoP0.map(mesCurto).join(", ")}</b> não há previsão, então o realizado desse período entra como “sem previsão”.
            </p>
          )}
          {emAndamento && (
            <p className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-[13px] text-gray-700">
              <b>{mesCurto(mesCorrente)}*</b> está em andamento: o realizado é só o que já foi pago, então a diferença da janela tende a fechar maior no fim do mês.
            </p>
          )}
          {temReembolsavel && (
            <p className="rounded-xl border border-sky-100 bg-sky-50/70 px-3 py-2 text-[13px] text-sky-900">
              <b>Reembolsáveis:</b> cada mês usa o critério do comparativo mensal — {h.meses.map((m, i) => `${mesCurto(m)}: ${h.modosReembolsavel[i] === "agregado" ? "conta única (contas R do P0 somadas)" : "contas R, linha a linha"}`).join(" · ")}.
            </p>
          )}
        </div>
      )}

      {todasLinhas.length === 0 ? (
        <p className="py-6 text-center text-sm text-gray-500">Sem previsão nem realizado nestes meses com os filtros escolhidos.</p>
      ) : (
        <TabelaFixa larguras={larguras} rotulo={`Comparativo com o P0 nos ${n} meses, conta a conta`} className="rounded-xl border border-gray-100">
          <thead>
            <tr>
              <th rowSpan={2} className="tm-fixa">Tipo de custo / conta</th>
              <th colSpan={4} className="border-l border-gray-200 text-center">Total de {n} meses</th>
              {h.meses.map((m, i) => (
                <th key={m} colSpan={2} className="border-l border-gray-200 text-center" title={!h.temP0[i] ? `O P0 não cobre ${mesLongo(m)}` : m === mesCorrente ? "Mês em andamento: só o já pago" : undefined}>
                  {mesCurto(m)}
                  {m === mesCorrente ? "*" : ""}
                  {!h.temP0[i] ? " · fora do P0" : ""}
                </th>
              ))}
            </tr>
            <tr>
              <th className="tm-n border-l border-gray-200">P0</th>
              <th className="tm-n">Real</th>
              <th className="tm-n">Diferença</th>
              <th className="tm-n">%</th>
              {h.meses.map((m) => (
                <Fragment key={m}>
                  <th className="tm-n border-l border-gray-200">P0</th>
                  <th className="tm-n">Real</th>
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {h.grupos.map((g) => {
              const fechado = fechados.has(g.grupoCodigo);
              return (
                <Fragment key={g.grupoCodigo}>
                  <tr className="tm-grupo cursor-pointer" onClick={() => alternar(g.grupoCodigo)}>
                    <td className="tm-fixa">
                      <span className="flex items-center gap-2 text-gray-800">
                        <span className="w-3 shrink-0 text-xs font-normal text-gray-400">{fechado ? "▶" : "▼"}</span>
                        <span className="truncate">{g.grupoNome}</span>
                        <span className="shrink-0 text-xs font-normal text-gray-400">
                          {g.linhas.length} {g.linhas.length === 1 ? "conta" : "contas"}
                        </span>
                      </span>
                    </td>
                    <td className="tm-n border-l border-gray-100 text-gray-700">{g.previsto ? moeda(g.previsto) : "–"}</td>
                    <td className="tm-n text-gray-900">{g.realizado ? moeda(g.realizado) : "–"}</td>
                    <td className={`tm-n ${corDelta(g.delta)}`}>{dinheiroComSinal(g.delta)}</td>
                    <td className={`tm-n ${corDelta(g.delta)}`}>{pctSinal(g.pct)}</td>
                    {g.previstoMes.map((p, i) => (
                      <Fragment key={h.meses[i]}>
                        <td className="tm-n border-l border-gray-100 text-gray-700">{p ? vc(p) : "–"}</td>
                        <td className="tm-n text-gray-900">{g.realizadoMes[i] ? vc(g.realizadoMes[i]) : "–"}</td>
                      </Fragment>
                    ))}
                  </tr>
                  {!fechado &&
                    g.linhas.map((l) => (
                      <tr key={l.chave} className="hover:bg-gray-50/70">
                        <td className="tm-fixa pl-9" title={l.nota ? `${l.nome} — ${l.nota}` : l.nome}>
                          <span className="flex items-center gap-1.5 text-gray-800">
                            <span className="line-clamp-2 whitespace-normal font-medium leading-[1.2]">{l.nome}</span>
                            {l.reembolsavel && !g.grupoCodigo.startsWith("reemb") && <SeloReembolsavel curto />}
                            {(l.status === "sem_previsao" || l.status === "nao_realizado") && (
                              <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${SELO[l.status].c}`}>{SELO[l.status].t}</span>
                            )}
                          </span>
                        </td>
                        <td className="tm-n border-l border-gray-100 text-gray-600">{l.previsto ? moeda(l.previsto) : "–"}</td>
                        <td className="tm-n text-gray-800">{l.realizado ? moeda(l.realizado) : "–"}</td>
                        <td className={`tm-n font-semibold ${corDelta(l.delta)}`}>{dinheiroComSinal(l.delta)}</td>
                        <td className={`tm-n ${corDelta(l.delta)}`}>{pctSinal(l.pct)}</td>
                        {l.previstoMes.map((p, i) => (
                          <Fragment key={h.meses[i]}>
                            <td className="tm-n border-l border-gray-100 text-gray-600" title={`${l.nome} · ${mesCurto(h.meses[i])}: previsto ${moeda(p)}`}>
                              {p ? vc(p) : "–"}
                            </td>
                            <td className="tm-n text-gray-800" title={`${l.nome} · ${mesCurto(h.meses[i])}: realizado ${moeda(l.realizadoMes[i])}`}>
                              {l.realizadoMes[i] ? vc(l.realizadoMes[i]) : "–"}
                            </td>
                          </Fragment>
                        ))}
                      </tr>
                    ))}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="tm-total">
              <td className="tm-fixa">Total de {n} meses</td>
              <td className="tm-n border-l border-gray-200 text-gray-700">{moeda(h.previsto)}</td>
              <td className="tm-n text-gray-900">{moeda(h.realizado)}</td>
              <td className={`tm-n ${corDelta(h.delta)}`}>{dinheiroComSinal(h.delta)}</td>
              <td className={`tm-n ${corDelta(h.delta)}`}>{pctSinal(h.pct)}</td>
              {h.previstoMes.map((p, i) => (
                <Fragment key={h.meses[i]}>
                  <td className="tm-n border-l border-gray-200 text-gray-700">{p ? vc(p) : "–"}</td>
                  <td className="tm-n text-gray-900">{h.realizadoMes[i] ? vc(h.realizadoMes[i]) : "–"}</td>
                </Fragment>
              ))}
            </tr>
          </tfoot>
        </TabelaFixa>
      )}
      {todasLinhas.length > 0 && (
        <p className="mt-2 text-xs text-gray-500">
          Cada mês usa o mesmo critério do comparativo mensal (reembolsáveis, filtros e busca). Diferença = realizado − previsto: vermelho = gastou mais que o P0, verde = gastou menos. Passe o mouse numa célula para ver o valor exato.
        </p>
      )}
    </>
  );
}
