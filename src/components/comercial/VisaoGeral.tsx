"use client";

import { useMemo, useState } from "react";
import { Cartao, Kpi } from "@/components/custos/ui";
import { formatData, moeda, moedaCompacta, percentual } from "@/lib/custos/formato";
import { anosDisponiveis, indicadoresContratos, indicadoresDoAno } from "@/lib/comercial/indicadores";
import { ROTULO_SETOR, ROTULO_STATUS, STATUS_DO_INDICADOR, dataIso, hojeBr } from "@/lib/comercial/regras";
import type { ContratoTela, PropostaLeve } from "@/lib/comercial/tipos";
import { BarraH, BarrasMes, COR_STATUS, Legenda, Medidor, Rosca } from "./Graficos";
import { ChipStatus, Chip, diasDesde } from "./ui";

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

const SERIES_VALOR = [
  { chave: "ganhas", rotulo: "Ganhamos", cor: "#0f9d6b" },
  { chave: "naoGanhas", rotulo: "Não ganhamos / cancelado", cor: "#d6455d" },
  { chave: "abertas", rotulo: "Em andamento / suspenso", cor: "#2f6fed" },
];
const SERIES_QTD = [...SERIES_VALOR, { chave: "naoEnviadas", rotulo: "Não enviadas", cor: "#b8c0cc" }];

export default function VisaoGeral({ propostas, contratos, onAbrir }: { propostas: PropostaLeve[]; contratos: ContratoTela[]; onAbrir: (id: string) => void }) {
  const anos = useMemo(() => anosDisponiveis(propostas), [propostas]);
  const [escolhido, setEscolhido] = useState<number | null>(null);
  const ano = escolhido ?? anos[0] ?? new Date().getFullYear();
  const ind = useMemo(() => indicadoresDoAno(propostas, ano), [propostas, ano]);
  const hoje = useMemo(() => hojeBr(), []);
  const hojeIso = dataIso(hoje);
  const ctr = useMemo(() => indicadoresContratos(contratos, hoje), [contratos, hoje]);

  const fatias = ind.porStatus
    .filter((s) => STATUS_DO_INDICADOR.includes(s.status) && s.valor > 0)
    .map((s) => ({ chave: s.status, rotulo: ROTULO_STATUS[s.status] ?? s.status, valor: s.valor, cor: COR_STATUS[s.status] ?? "#9aa5b1", detalhe: `${moeda(s.valor)} · ${s.quantidade} proposta(s)` }));
  const mesesValor = ind.porMes.map((m) => ({ rotulo: MESES[m.mes - 1], valores: m.valor as Record<string, number> }));
  const mesesQtd = ind.porMes.map((m) => ({ rotulo: MESES[m.mes - 1], valores: m.quantidade }));
  const maxSetor = Math.max(0, ...ind.porSetor.map((b) => b.apresentado));
  const maxResp = Math.max(0, ...ind.porResponsavel.slice(0, 8).map((b) => b.apresentado));
  const maxMotivo = Math.max(0, ...ind.motivos.slice(0, 6).map((m) => m.quantidade));
  const maxArea = Math.max(0, ...ctr.porArea.map((a) => a.vigentes));
  const taxa = ind.taxaValor === null ? "—" : percentual(ind.taxaValor, 1);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Propostas de {ano}</h2>
          <p className="text-[13px] text-gray-500">Mesma regra do indicador FOR 7.0.28: valor ganho ÷ valor apresentado (ganhamos, não ganhamos, em andamento, cancelado e suspenso).</p>
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-600">
          Ano
          <select value={ano} onChange={(e) => setEscolhido(Number(e.target.value))} className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-brand">
            {(anos.length ? anos : [ano]).map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>
      </div>

      {propostas.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-200 bg-white/70 px-6 py-12 text-center">
          <p className="text-sm font-medium text-gray-700">Ainda não há propostas neste módulo.</p>
          <p className="mt-1 text-xs text-gray-400">O administrador faz a carga inicial da planilha na aba Importar; depois a equipe atualiza por aqui.</p>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi rotulo="Propostas no ano" valor={ind.total.toLocaleString("pt-BR")} detalhe={`${ind.apresentadas.quantidade.toLocaleString("pt-BR")} entram no indicador`} />
            <Kpi rotulo="Valor apresentado" valor={moedaCompacta(ind.apresentadas.valor)} detalhe={moeda(ind.apresentadas.valor)} />
            <Kpi rotulo="Ganhamos" valor={moedaCompacta(ind.fechadas.valor)} detalhe={`${ind.fechadas.quantidade} proposta(s) fechada(s)`} />
            <Kpi
              rotulo="Taxa de fechamento"
              valor={taxa}
              destaque
              detalhe={ind.metaAtingida === null ? "sem valor apresentado" : ind.metaAtingida ? `meta de ${percentual(ind.meta)} atingida` : `abaixo da meta de ${percentual(ind.meta)}`}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Cartao titulo="Resultado das propostas" subtitulo="Valor por status, como na aba Total Anual da planilha">
              <div className="flex flex-wrap items-center gap-6">
                {fatias.length ? <Rosca fatias={fatias} centro={taxa} legenda="fechamento" /> : <p className="text-sm text-gray-500">Sem valores neste ano.</p>}
                <table className="min-w-[280px] flex-1 text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-gray-500">
                      <th className="pb-2 font-medium">Status</th>
                      <th className="pb-2 text-right font-medium">Qtd.</th>
                      <th className="pb-2 text-right font-medium">Valor</th>
                      <th className="pb-2 text-right font-medium">% valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ind.porStatus.map((s) => (
                      <tr key={s.status} className="border-t border-gray-100">
                        <td className="py-1.5">
                          <span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: COR_STATUS[s.status] ?? "#9aa5b1" }} />
                          {ROTULO_STATUS[s.status] ?? s.status}
                        </td>
                        <td className="py-1.5 text-right tabular-nums">{s.quantidade}</td>
                        <td className="py-1.5 text-right tabular-nums">{s.valor > 0 ? moedaCompacta(s.valor) : "—"}</td>
                        <td className="py-1.5 text-right tabular-nums text-gray-500">{STATUS_DO_INDICADOR.includes(s.status) && ind.apresentadas.valor > 0 ? percentual(s.valor / ind.apresentadas.valor, 1) : "fora"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Cartao>

            <Cartao titulo="Taxa de fechamento × meta" subtitulo="Valor ganho ÷ valor apresentado, por ano">
              <p className="text-[34px] font-semibold leading-none tabular-nums text-gray-900">{taxa}</p>
              <p className="mb-4 mt-1 text-[13px] text-gray-500">{ind.taxaQuantidade === null ? "—" : `${percentual(ind.taxaQuantidade, 1)} pela quantidade de propostas`}</p>
              <Medidor valor={ind.taxaValor} meta={ind.meta} />
              <p className="mt-4 text-[13px] text-gray-600">
                {ind.metaAtingida === null
                  ? "Sem valor apresentado para calcular."
                  : ind.metaAtingida
                    ? `Meta atendida: ${moedaCompacta(ind.fechadas.valor)} ganhos de ${moedaCompacta(ind.apresentadas.valor)} apresentados.`
                    : `Meta não atendida: faltam ${moedaCompacta(ind.meta * ind.apresentadas.valor - ind.fechadas.valor)} ganhos para chegar a ${percentual(ind.meta)}.`}
              </p>
            </Cartao>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Cartao titulo="Valor por mês de solicitação" subtitulo="Só os status do indicador">
              <BarrasMes meses={mesesValor} series={SERIES_VALOR} formatar={moedaCompacta} descricao="Valor das propostas por mês de solicitação" />
              <div className="mt-2">
                <Legenda itens={SERIES_VALOR} />
              </div>
            </Cartao>
            <Cartao titulo="Propostas por mês" subtitulo={ind.semData ? `${ind.semData} proposta(s) sem data de solicitação ficam de fora` : "Quantidade, todos os status"}>
              <BarrasMes meses={mesesQtd} series={SERIES_QTD} formatar={(v) => String(Math.round(v))} descricao="Quantidade de propostas por mês de solicitação" />
              <div className="mt-2">
                <Legenda itens={SERIES_QTD} />
              </div>
            </Cartao>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Cartao titulo="Por setor" subtitulo="Faixa clara = apresentado · escura = ganho">
              <div className="space-y-3">
                {ind.porSetor.map((b) => (
                  <BarraH key={b.rotulo} rotulo={ROTULO_SETOR[b.rotulo] ?? b.rotulo} total={b.apresentado} parte={b.fechado} max={maxSetor} texto={`${moedaCompacta(b.fechado)} de ${moedaCompacta(b.apresentado)}`} />
                ))}
                {!ind.porSetor.length && <p className="text-sm text-gray-500">Sem dados.</p>}
              </div>
            </Cartao>
            <Cartao titulo="Por responsável" subtitulo="Os 8 com mais valor apresentado">
              <div className="space-y-3">
                {ind.porResponsavel.slice(0, 8).map((b) => (
                  <BarraH key={b.rotulo} rotulo={b.rotulo} total={b.apresentado} parte={b.fechado} max={maxResp} texto={`${moedaCompacta(b.fechado)} de ${moedaCompacta(b.apresentado)}`} cor="#2f6fed" />
                ))}
                {!ind.porResponsavel.length && <p className="text-sm text-gray-500">Sem dados.</p>}
              </div>
            </Cartao>
            <Cartao titulo="Por que não fechou" subtitulo="Motivos informados (não ganhamos, cancelado e suspenso)">
              <div className="space-y-3">
                {ind.motivos.slice(0, 6).map((m) => (
                  <BarraH key={m.motivo} rotulo={m.motivo} total={m.quantidade} max={maxMotivo} texto={`${m.quantidade}×`} cor="#d6455d" />
                ))}
                {!ind.motivos.length && <p className="text-sm text-gray-500">Nenhum motivo registrado neste ano.</p>}
              </div>
            </Cartao>
          </div>

          <Cartao titulo="Em aberto" subtitulo="Em andamento e cotação, das mais antigas para as mais novas (clique para abrir)">
            {ind.abertas.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-gray-500">
                      <th className="pb-2 font-medium">Proposta</th>
                      <th className="pb-2 font-medium">Cliente</th>
                      <th className="pb-2 font-medium">Resp.</th>
                      <th className="pb-2 text-right font-medium">Valor</th>
                      <th className="pb-2 font-medium">Status</th>
                      <th className="pb-2 text-right font-medium">Dias em aberto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ind.abertas.slice(0, 10).map((p) => {
                      const dias = diasDesde(p.dataSolicitacao, hojeIso);
                      return (
                        <tr key={p.id} onClick={() => onAbrir(p.id)} className="cursor-pointer border-t border-gray-100 hover:bg-brand-light/40">
                          <td className="whitespace-nowrap py-1.5 font-medium text-gray-900">{p.numero}</td>
                          <td className="max-w-[260px] truncate py-1.5 text-gray-700">{p.cliente ?? "—"}</td>
                          <td className="py-1.5 text-gray-600">{p.responsavel ?? "—"}</td>
                          <td className="py-1.5 text-right tabular-nums">{p.valor ? moedaCompacta(p.valor) : "—"}</td>
                          <td className="py-1.5">
                            <ChipStatus status={p.status} />
                          </td>
                          <td className="py-1.5 text-right tabular-nums">{dias === null ? "—" : dias}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {ind.abertas.length > 10 && <p className="mt-2 text-xs text-gray-400">+ {ind.abertas.length - 10} em aberto: veja todas na aba Propostas (status Em andamento).</p>}
              </div>
            ) : (
              <p className="text-sm text-gray-500">Nenhuma proposta em aberto neste ano.</p>
            )}
          </Cartao>
        </>
      )}

      <div>
        <h2 className="text-lg font-semibold text-gray-900">Contratos e documentos externos</h2>
        <p className="text-[13px] text-gray-500">Um contrato está vigente se algum dos documentos dele (inicial ou aditivo) ainda está dentro da vigência, calculado hoje ({formatData(hojeIso)}).</p>
      </div>
      {contratos.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-gray-200 bg-white/70 px-6 py-8 text-center text-sm text-gray-500">Nenhum documento de contrato carregado ainda.</p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi rotulo="Contratos vigentes" valor={String(ctr.vigentes)} detalhe={`de ${ctr.contratos} contratos na lista`} />
            <Kpi rotulo="Vencem em até 30 dias" valor={String(ctr.vencemEm30)} detalhe={ctr.vencemEm30 ? "ver abaixo" : "nenhum no momento"} destaque={ctr.vencemEm30 > 0} />
            <Kpi rotulo="Documentos" valor={String(ctr.documentos)} detalhe={`${ctr.documentosVigentes} dentro da vigência`} />
            <Kpi rotulo="Finalizados" valor={String(ctr.finalizados)} detalhe={ctr.semVigencia ? `${ctr.semVigencia} sem data de vigência` : "vigência já vencida"} />
          </div>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Cartao titulo="Próximos vencimentos" subtitulo="Contratos vigentes, do que vence primeiro ao que vence por último">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-gray-500">
                      <th className="pb-2 font-medium">Contrato</th>
                      <th className="pb-2 font-medium">Cliente</th>
                      <th className="pb-2 font-medium">Fim da vigência</th>
                      <th className="pb-2 text-right font-medium">Dias</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ctr.proximos.slice(0, 8).map((c) => (
                      <tr key={c.id} className="border-t border-gray-100">
                        <td className="max-w-[240px] truncate py-1.5 font-medium text-gray-900">{c.identificacao}</td>
                        <td className="max-w-[200px] truncate py-1.5 text-gray-600">{c.cliente ?? "—"}</td>
                        <td className="whitespace-nowrap py-1.5 text-gray-700">{formatData(c.vigenciaFim)}</td>
                        <td className="py-1.5 text-right">{c.alerta ? <Chip tom="ambar">{c.dias} dias</Chip> : <span className="tabular-nums text-gray-700">{c.dias}</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!ctr.proximos.length && <p className="text-sm text-gray-500">Nenhum contrato vigente.</p>}
              </div>
            </Cartao>
            <Cartao titulo="Vigentes por área">
              <div className="space-y-3">
                {ctr.porArea.map((a) => (
                  <BarraH key={a.area} rotulo={ROTULO_SETOR[a.area] ?? a.area} total={a.vigentes} max={maxArea} texto={String(a.vigentes)} cor="#0f9d6b" />
                ))}
                {!ctr.porArea.length && <p className="text-sm text-gray-500">Sem contratos vigentes.</p>}
              </div>
            </Cartao>
          </div>
        </>
      )}
    </div>
  );
}
