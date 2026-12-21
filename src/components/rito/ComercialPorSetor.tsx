"use client";

// Rito de Gestao, aba "Comercial": as paginas "Comercial - Proposta" do relatorio antigo (Ambiental e Civil), refeitas: as propostas do ano por status (valor e quantidade), o valor fechado em
// cada ano (ganhas e aditivos), as propostas em andamento de todos os anos (da mais antiga para a mais nova) e a lista do ano. Os dados e as regras sao os do modulo Comercial
// (/api/comercial, indicador FOR 7.0.28): nada e' digitado nem recalculado por fora. "Licitacao" nao esta no modulo Comercial, por isso nao aparece aqui.

import { useMemo, useState } from "react";
import { COR_STATUS } from "@/components/comercial/Graficos";
import { ChipStatus } from "@/components/comercial/ui";
import { Cartao, Kpi } from "@/components/custos/ui";
import { anosDisponiveis } from "@/lib/comercial/indicadores";
import { ROTULO_SETOR, ROTULO_STATUS, STATUS_DO_INDICADOR } from "@/lib/comercial/regras";
import type { PropostaLeve } from "@/lib/comercial/tipos";
import { moeda, moedaCompacta, percentual } from "@/lib/custos/formato";
import { fechadoPorAno, propostasDoAno, propostasDoSetor, propostasEmAndamento, statusDasPropostas, type SetorDoComercial } from "@/lib/rito/comercial";
import { abreviar } from "@/lib/rito/curva";
import { ColunasEmpilhadas } from "./graficos";
import { Segmentado } from "./ui";

const LINHAS = 10;
const dataBR = (iso: string | null): string => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "–");
const cabecalho = "border-b border-gray-200 px-2.5 py-2 font-semibold";

export default function ComercialPorSetor({ propostas, hoje, setorInicial = "todos" }: { propostas: PropostaLeve[]; hoje: string; setorInicial?: SetorDoComercial }) {
  const [setor, setSetor] = useState<SetorDoComercial>(setorInicial);
  const [anoEscolhido, setAnoEscolhido] = useState<number | null>(null);
  const [todasEmAndamento, setTodasEmAndamento] = useState(false);
  const [todasDoAno, setTodasDoAno] = useState(false);

  const doSetor = useMemo(() => propostasDoSetor(propostas, setor), [propostas, setor]);
  const anos = useMemo(() => anosDisponiveis(doSetor), [doSetor]);
  const ano = anoEscolhido !== null && anos.includes(anoEscolhido) ? anoEscolhido : anos[0];
  const status = useMemo(() => (ano === undefined ? null : statusDasPropostas(doSetor, ano)), [doSetor, ano]);
  const fechado = useMemo(() => fechadoPorAno(doSetor), [doSetor]);
  const andamento = useMemo(() => propostasEmAndamento(doSetor, hoje), [doSetor, hoje]);
  const doAno = useMemo(() => (ano === undefined ? [] : propostasDoAno(doSetor, ano)), [doSetor, ano]);
  const nomeDoSetor = setor === "todos" ? "todos os setores" : `o setor ${ROTULO_SETOR[setor] ?? setor}`;

  const seletores = (
    <div className="flex flex-wrap items-center gap-3">
      <Segmentado<SetorDoComercial> rotulo="Setor" valor={setor} onMudar={(v) => { setSetor(v); setAnoEscolhido(null); }} opcoes={[{ id: "todos", rotulo: "Todos" }, { id: "AMB", rotulo: ROTULO_SETOR.AMB ?? "Ambiental" }, { id: "CIV", rotulo: ROTULO_SETOR.CIV ?? "Civil" }]} />
      {anos.length > 0 && (
        <label className="flex items-center gap-2 text-[13px] text-gray-600">
          <span className="text-[11.5px] font-semibold uppercase tracking-wide text-gray-500">Ano</span>
          <select aria-label="Ano das propostas" value={ano} onChange={(e) => setAnoEscolhido(Number(e.target.value))} className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[13px] focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand">
            {anos.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
      )}
    </div>
  );

  if (!status || ano === undefined) {
    return (
      <Cartao titulo="Propostas por setor" subtitulo="Status das propostas do ano, valor fechado por ano, propostas em andamento e a lista do ano" acao={seletores}>
        <p className="rounded-xl border border-dashed border-gray-200 px-5 py-8 text-center text-sm text-gray-500">Nenhuma proposta para {nomeDoSetor}.</p>
      </Cartao>
    );
  }

  const comValor = status.itens.filter((s) => s.valor > 0);
  const idxAno = fechado.anos.findIndex((a) => a.ano === ano);
  const emAndamentoVisiveis = todasEmAndamento ? andamento.itens : andamento.itens.slice(0, LINHAS);
  const doAnoVisiveis = todasDoAno ? doAno : doAno.slice(0, LINHAS);

  return (
    <div className="space-y-5">
      <Cartao titulo="Propostas por setor" subtitulo={`As propostas iniciadas em ${ano} para ${nomeDoSetor}, pelas regras do indicador do módulo Comercial (taxa de fechamento = valor ganho ÷ valor apresentado)`} acao={seletores}>
        <section aria-label={`Resumo das propostas de ${ano}`} className="grid grid-cols-1 gap-3 min-[700px]:grid-cols-2 min-[1200px]:grid-cols-4">
          <Kpi rotulo={`Propostas iniciadas em ${ano}`} valor={String(status.quantidade)} detalhe={`${moedaCompacta(status.valor)} em valor, somando todos os status`} />
          <Kpi rotulo="Apresentado" valor={moedaCompacta(status.apresentado.valor)} detalhe={`${status.apresentado.quantidade} ${status.apresentado.quantidade === 1 ? "proposta" : "propostas"} no indicador`} />
          <Kpi rotulo="Ganhamos" valor={moedaCompacta(status.ganho.valor)} detalhe={`${status.ganho.quantidade} ${status.ganho.quantidade === 1 ? "proposta" : "propostas"}`} destaque />
          <Kpi
            rotulo="Taxa de fechamento" valor={status.taxa === null ? "–" : percentual(status.taxa, 1)}
            detalhe={status.taxa === null ? "sem proposta apresentada" : <span className={status.metaAtingida ? "font-medium text-emerald-700" : "font-medium text-amber-700"}>{status.metaAtingida ? "na meta" : "abaixo da meta"} de {percentual(status.meta, 0)}</span>}
          />
        </section>

        <div className="mt-5">
          <h4 className="mb-2 text-[13px] font-semibold text-gray-800">Valor das propostas de {ano} por status</h4>
          {comValor.length > 0 ? (
            <div className="flex h-5 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={`Valor das propostas de ${ano} por status: ${comValor.map((s) => `${ROTULO_STATUS[s.status] ?? s.status} ${moeda(s.valor)}`).join("; ")}`}>
              {comValor.map((s) => <span key={s.status} title={`${ROTULO_STATUS[s.status] ?? s.status}: ${moeda(s.valor)}`} className="block h-full min-w-[3px] first:rounded-l-full last:rounded-r-full" style={{ width: `${((s.parte ?? 0) * 100).toFixed(3)}%`, background: COR_STATUS[s.status] ?? "#d5dae1" }} />)}
            </div>
          ) : <p className="text-[13px] text-gray-500">As propostas de {ano} ainda não têm valor informado.</p>}
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse text-[13px]" aria-label={`Propostas de ${ano} por status`}>
              <thead>
                <tr className="text-[11.5px] uppercase tracking-wide text-gray-500">
                  <th className={`${cabecalho} text-left`}>Status</th>
                  <th className={`${cabecalho} text-right`}>Propostas</th>
                  <th className={`${cabecalho} text-right`}>Valor</th>
                  <th className={`${cabecalho} text-right`}>Parte do valor</th>
                  <th className={`${cabecalho} text-left`} title="Entram na taxa de fechamento: ganhamos, não ganhamos, em andamento, cancelado e suspenso">No indicador</th>
                </tr>
              </thead>
              <tbody>
                {status.itens.map((s) => (
                  <tr key={s.status} data-status={s.status} className="border-b border-gray-50 hover:bg-gray-50/70">
                    <td className="px-2.5 py-1.5 text-left"><span className="flex items-center gap-2"><i className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: COR_STATUS[s.status] ?? "#d5dae1" }} aria-hidden /><ChipStatus status={s.status} /></span></td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums text-gray-700">{s.quantidade}</td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums text-gray-900" title={moeda(s.valor)}>{moedaCompacta(s.valor)}</td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums text-gray-600">{s.parte === null ? "–" : percentual(s.parte, 1)}</td>
                    <td className="px-2.5 py-1.5 text-left text-[12px] text-gray-500">{STATUS_DO_INDICADOR.includes(s.status) ? "sim" : "não"}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-gray-200 bg-gray-50 font-semibold text-gray-900">
                  <td className="px-2.5 py-2 text-left">Total</td>
                  <td className="px-2.5 py-2 text-right tabular-nums">{status.quantidade}</td>
                  <td className="px-2.5 py-2 text-right tabular-nums" title={moeda(status.valor)}>{moedaCompacta(status.valor)}</td>
                  <td className="px-2.5 py-2" /><td className="px-2.5 py-2" />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </Cartao>

      <Cartao titulo="Fechado por ano" subtitulo={`Valor das propostas ganhas e dos aditivos de ${nomeDoSetor}, no ano da data do status (o retorno do cliente). O ano escolhido fica destacado`}>
        {fechado.anos.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-200 px-5 py-8 text-center text-sm text-gray-500">Nenhuma proposta ganha ou aditivo registrado.</p>
        ) : (
          <>
            <ColunasEmpilhadas
              meses={fechado.anos.map((a) => String(a.ano))} temDado={fechado.anos.map(() => true)} mesRef={idxAno} rotulo={`Valor fechado por ano, ${nomeDoSetor}`} altura={280}
              series={[
                { id: "ganhas", rotulo: "Ganhamos", cor: COR_STATUS.SIM, valores: fechado.anos.map((a) => a.ganhas.valor) },
                { id: "aditivos", rotulo: "Aditivos", cor: COR_STATUS.ADITIVO, valores: fechado.anos.map((a) => a.aditivos.valor) },
              ]}
              rotuloDoPonto={(c) => c} rotuloLongo={(c) => `Ano ${c}`} formatoValor={moeda} formatoEixo={abreviar} rotuloTotal="Total fechado"
            />
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-[13px]" aria-label="Valor fechado por ano">
                <thead>
                  <tr className="text-[11.5px] uppercase tracking-wide text-gray-500">
                    <th className={`${cabecalho} text-left`}>Ano</th>
                    <th className={`${cabecalho} text-right`}>Ganhamos</th>
                    <th className={`${cabecalho} text-right`}>Aditivos</th>
                    <th className={`${cabecalho} text-right`}>Total fechado</th>
                  </tr>
                </thead>
                <tbody>
                  {[...fechado.anos].reverse().map((a) => (
                    <tr key={a.ano} data-ano={a.ano} className={`border-b border-gray-50 hover:bg-gray-50/70 ${a.ano === ano ? "bg-sky-50/70 font-medium" : ""}`}>
                      <td className="px-2.5 py-1.5 text-left text-gray-800">{a.ano}</td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums text-gray-700" title={moeda(a.ganhas.valor)}>{a.ganhas.quantidade === 0 ? <span className="text-gray-300">–</span> : <>{moedaCompacta(a.ganhas.valor)}<span className="text-gray-400"> ({a.ganhas.quantidade})</span></>}</td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums text-gray-700" title={moeda(a.aditivos.valor)}>{a.aditivos.quantidade === 0 ? <span className="text-gray-300">–</span> : <>{moedaCompacta(a.aditivos.valor)}<span className="text-gray-400"> ({a.aditivos.quantidade})</span></>}</td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums text-gray-900" title={moeda(a.valor)}>{a.valor === 0 ? <span className="text-gray-300">–</span> : moedaCompacta(a.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-gray-500">{fechado.semDataDoStatus > 0 ? `${fechado.semDataDoStatus} ${fechado.semDataDoStatus === 1 ? "proposta sem data do status entrou" : "propostas sem data do status entraram"} no ano em que ${fechado.semDataDoStatus === 1 ? "foi iniciada" : "foram iniciadas"}. ` : ""}Este quadro é por ano do status, então pode diferir do “ganho” da tabela de comparativo por ano, que conta cada proposta no ano em que ela foi iniciada.</p>
          </>
        )}
      </Cartao>

      <Cartao titulo="Em andamento" subtitulo={`Propostas ainda sem resposta de ${nomeDoSetor}, de todos os anos, da mais antiga para a mais nova`}>
        {andamento.quantidade === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-200 px-5 py-8 text-center text-sm text-gray-500">Nenhuma proposta em andamento.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-[13px]" aria-label="Propostas em andamento">
                <thead>
                  <tr className="text-[11.5px] uppercase tracking-wide text-gray-500">
                    <th className={`${cabecalho} text-left`}>Proposta</th>
                    <th className={`${cabecalho} text-left`}>Cliente</th>
                    <th className={`${cabecalho} text-left`}>Objeto</th>
                    <th className={`${cabecalho} text-right`}>Solicitada em</th>
                    <th className={`${cabecalho} text-right`} title="Dias desde a solicitação até hoje">Dias em aberto</th>
                    <th className={`${cabecalho} text-right`}>Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {emAndamentoVisiveis.map((p) => (
                    <tr key={p.id} data-proposta={p.id} className="border-b border-gray-50 hover:bg-gray-50/70">
                      <td className="whitespace-nowrap px-2.5 py-1.5 text-left font-medium text-gray-800">{p.numero}</td>
                      <td className="px-2.5 py-1.5 text-left text-gray-700"><span className="block max-w-[200px] truncate" title={p.cliente ?? undefined}>{p.cliente ?? "–"}</span></td>
                      <td className="px-2.5 py-1.5 text-left text-gray-600"><span className="block max-w-[280px] truncate" title={p.objeto ?? undefined}>{p.objeto ?? "–"}</span></td>
                      <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums text-gray-600">{dataBR(p.dataSolicitacao)}</td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums text-gray-700">{p.dias === null ? <span className="text-gray-300">–</span> : p.dias.toLocaleString("pt-BR")}</td>
                      <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums text-gray-900" title={p.valor === null ? undefined : moeda(p.valor)}>{p.valor === null ? <span className="text-gray-300">–</span> : moedaCompacta(p.valor)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-gray-200 bg-gray-50 font-semibold text-gray-900">
                    <td className="px-2.5 py-2 text-left" colSpan={4}>Total em andamento ({andamento.quantidade})</td>
                    <td className="px-2.5 py-2" />
                    <td className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums" title={moeda(andamento.valor)}>{moedaCompacta(andamento.valor)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            {andamento.itens.length > LINHAS && <button type="button" className="mt-3 text-[13px] font-semibold text-brand underline" onClick={() => setTodasEmAndamento((v) => !v)}>{todasEmAndamento ? `Mostrar só as ${LINHAS} mais antigas` : `Ver as ${andamento.itens.length} propostas`}</button>}
            {andamento.semValor > 0 && <p className="mt-2 text-xs text-gray-500">{andamento.semValor} {andamento.semValor === 1 ? "proposta está" : "propostas estão"} sem valor informado e não entra{andamento.semValor === 1 ? "" : "m"} no total.</p>}
          </>
        )}
      </Cartao>

      <Cartao titulo={`Propostas de ${ano}`} subtitulo={`Todas as propostas iniciadas em ${ano} para ${nomeDoSetor}, das mais novas para as mais antigas`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-[13px]" aria-label={`Propostas de ${ano}`}>
            <thead>
              <tr className="text-[11.5px] uppercase tracking-wide text-gray-500">
                <th className={`${cabecalho} text-left`}>Proposta</th>
                <th className={`${cabecalho} text-left`}>Cliente</th>
                <th className={`${cabecalho} text-left`}>Objeto</th>
                <th className={`${cabecalho} text-left`}>Status</th>
                <th className={`${cabecalho} text-right`}>Solicitada em</th>
                <th className={`${cabecalho} text-right`}>Valor</th>
              </tr>
            </thead>
            <tbody>
              {doAnoVisiveis.map((p) => (
                <tr key={p.id} data-proposta={p.id} className="border-b border-gray-50 hover:bg-gray-50/70">
                  <td className="whitespace-nowrap px-2.5 py-1.5 text-left font-medium text-gray-800">{p.numero}</td>
                  <td className="px-2.5 py-1.5 text-left text-gray-700"><span className="block max-w-[200px] truncate" title={p.cliente ?? undefined}>{p.cliente ?? "–"}</span></td>
                  <td className="px-2.5 py-1.5 text-left text-gray-600"><span className="block max-w-[280px] truncate" title={p.objeto ?? undefined}>{p.objeto ?? "–"}</span></td>
                  <td className="px-2.5 py-1.5 text-left"><ChipStatus status={p.status} /></td>
                  <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums text-gray-600">{dataBR(p.dataSolicitacao)}</td>
                  <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums text-gray-900" title={p.valor === null ? undefined : moeda(p.valor)}>{p.valor === null ? <span className="text-gray-300">–</span> : moedaCompacta(p.valor)}</td>
                </tr>
              ))}
              {doAno.length === 0 && <tr><td colSpan={6} className="px-3 py-8 text-center text-sm text-gray-500">Nenhuma proposta em {ano}.</td></tr>}
            </tbody>
          </table>
        </div>
        {doAno.length > LINHAS && <button type="button" className="mt-3 text-[13px] font-semibold text-brand underline" onClick={() => setTodasDoAno((v) => !v)}>{todasDoAno ? `Mostrar só as ${LINHAS} mais novas` : `Ver as ${doAno.length} propostas`}</button>}
      </Cartao>
    </div>
  );
}
