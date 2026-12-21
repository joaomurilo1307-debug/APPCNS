"use client";

// Rito de Gestao, aba "Resultado geral": a leitura executiva do mes. As perguntas que a diretoria costuma fazer diante dos numeros (como foi o mes, por que o lucro mudou, o que encareceu, quem
// sustenta o resultado, algum contrato preocupa, o ADM esta pesando), cada uma respondida em uma frase calculada dos numeros da propria tela. Toda resposta abre a conta que a sustenta: a gaveta
// "de onde vem este numero" (lucro, resultado, custo, ADM) ou, nas respostas sobre contratos, a tabela dos contratos que a frase cita, somando ao numero do cartao. Nada e' digitado nem opinado.

import { Fragment, useState, type ReactNode } from "react";
import { Cartao } from "@/components/custos/ui";
import { mesLongo, moeda, percentual } from "@/lib/custos/formato";
import type { ContaDaLeitura, Leitura } from "@/lib/rito/leitura";
import type { AbrirDetalhe } from "./variacoes-ui";
import { NomeAbre } from "./ui";

// valores e percentuais da frase: em destaque para ler na diagonal (o texto continua o mesmo, so' o peso muda)
const NUMERO = /([+\-−]?R\$\s?\d(?:[\d.,]*\d)?(?:\s(?:mil|mi)\b)?|[+\-−]?\d+(?:,\d+)?%)/;

export function comNumerosEmDestaque(texto: string): ReactNode[] {
  return texto.split(NUMERO).map((parte, i) => (i % 2 === 1 ? <strong key={i} className="font-semibold tabular-nums text-gray-900">{parte}</strong> : <Fragment key={i}>{parte}</Fragment>));
}

const cor = (v: number): string => (v < 0 ? "text-red-600" : "");
const pct = (v: number | null, casas = 1): string => (v === null ? "–" : percentual(v, casas));

/** A conta que sustenta a frase: contrato a contrato (resultado, faturamento e margem do acumulado), o total e a prova de que fecha com o numero do cartao. */
function ContaDaResposta({ id, conta, onAbrirContrato }: { id: string; conta: ContaDaLeitura; onAbrirContrato?: (codccu: string) => void }) {
  const { fecha, total } = conta;
  return (
    <div id={`conta-${id}`} data-conta={id} className="mt-3 border-t border-gray-200 pt-3">
      <p className="text-[12.5px] font-semibold text-gray-800">{conta.titulo}</p>
      <div className="mt-2 overflow-x-auto rounded-xl border border-gray-100">
        <table className={`w-full ${conta.abc ? "min-w-[760px]" : "min-w-[560px]"} text-[13px] tabular-nums`} aria-label={conta.titulo}>
          <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-3 py-2 text-left">Contrato</th>
              <th className="px-3 py-2 text-right" title="Resultado operacional do contrato de janeiro até o mês de referência">Resultado</th>
              <th className="px-3 py-2 text-right" title="Faturamento do contrato no mesmo período (a base da margem)">Faturamento</th>
              <th className="px-3 py-2 text-right" title="Resultado dividido pelo faturamento">Margem</th>
              {conta.abc && <th className="px-3 py-2 text-right" title="A parte do contrato no resultado dos contratos com resultado positivo">% do positivo</th>}
              {conta.abc && <th className="px-3 py-2 text-right" title="Quanto do resultado positivo já foi somado até este contrato, do maior para o menor">% acumulada</th>}
            </tr>
          </thead>
          <tbody>
            {conta.linhas.map((l) => (
              <tr key={l.id} data-linha={l.id} className={`border-t border-gray-100 ${l.destaque === "subtotal" ? "bg-gray-50 font-semibold text-gray-900" : "hover:bg-gray-50/70"}`}>
                <td className="px-3 py-1.5">
                  {l.codccu ? (
                    <>
                      <NomeAbre nome={l.rotulo} codccu={l.codccu} onAbrir={onAbrirContrato} className="inline-block max-w-[300px] truncate align-bottom font-medium text-gray-900" />
                      {l.sub && <span className="ml-2 text-[11px] font-normal text-gray-400">{l.sub}</span>}
                    </>
                  ) : <span>{l.rotulo}</span>}
                </td>
                <td className={`px-3 py-1.5 text-right ${cor(l.resultado)}`} title={moeda(l.resultado)}>{moeda(l.resultado)}</td>
                <td className="px-3 py-1.5 text-right" title={moeda(l.faturamento)}>{moeda(l.faturamento)}</td>
                <td className={`px-3 py-1.5 text-right ${l.margem !== null ? cor(l.margem) : ""}`}>{pct(l.margem)}</td>
                {conta.abc && <td className="px-3 py-1.5 text-right">{pct(l.parte, 1)}</td>}
                {conta.abc && <td className="px-3 py-1.5 text-right">{pct(l.acumulada, 1)}</td>}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr data-linha="total" className="border-t-2 border-gray-200 bg-gray-50 font-semibold text-gray-900">
              <td className="px-3 py-2 text-left">{total.rotulo}</td>
              <td className={`px-3 py-2 text-right ${cor(total.resultado)}`} title={moeda(total.resultado)}>{moeda(total.resultado)}</td>
              <td className="px-3 py-2 text-right" title={moeda(total.faturamento)}>{moeda(total.faturamento)}</td>
              <td className={`px-3 py-2 text-right ${total.margem !== null ? cor(total.margem) : ""}`}>{pct(total.margem)}</td>
              {conta.abc && <td className="px-3 py-2 text-right">{pct(total.parte, 1)}</td>}
              {conta.abc && <td className="px-3 py-2" />}
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="mt-2 space-y-1 text-[12.5px] leading-snug text-gray-600">
        {fecha && (fecha.confere ? (
          <p className="text-emerald-800" role="status" data-fecha="ok">
            <b>✓ Fecha com o cartão:</b> {fecha.partes.map((p) => `${p.rotulo} ${moeda(p.valor)}`).join(" + ")} = {moeda(fecha.obtido)}, o resultado operacional acumulado, ao centavo.
          </p>
        ) : (
          <p className="text-amber-800" role="alert" data-fecha="erro">
            <b>Não fecha:</b> {fecha.partes.map((p) => `${p.rotulo} ${moeda(p.valor)}`).join(" + ")} = {moeda(fecha.obtido)}, mas o resultado operacional acumulado do cartão é {moeda(fecha.esperado)}.
          </p>
        ))}
        {conta.nota && <p>{conta.nota}</p>}
      </div>
    </div>
  );
}

export default function LeituraExecutiva({ leituras, mesChave, onAbrir, onIrParaAba, onAbrirContrato }: {
  leituras: ReadonlyArray<Leitura>;
  mesChave: string;
  onAbrir: AbrirDetalhe;
  onIrParaAba: (aba: "contratos") => void;
  /** Abre a gaveta do contrato (a linha da conta); sem ela os nomes ficam so' para leitura. */
  onAbrirContrato?: (codccu: string) => void;
}) {
  const [abertas, setAbertas] = useState<ReadonlySet<string>>(() => new Set());
  if (leituras.length === 0) return null;
  const alternar = (id: string) => setAbertas((atual) => {
    const proximo = new Set(atual);
    if (proximo.has(id)) proximo.delete(id); else proximo.add(id);
    return proximo;
  });
  return (
    <Cartao titulo={`Leitura executiva · ${mesLongo(mesChave)}`} subtitulo="Cada resposta abre a conta que a sustenta.">
      <ul className="grid grid-cols-1 gap-3 min-[900px]:grid-cols-2" data-bloco="leitura">
        {leituras.map((l) => {
          const destino = l.destino;
          const conta = l.conta ?? null;
          const aberta = !!conta && abertas.has(l.id);
          return (
            <li key={l.id} data-leitura={l.id} data-tom={l.tom} className={`flex flex-col rounded-xl border p-4 ${aberta ? "min-[900px]:col-span-2" : ""} ${l.tom === "atencao" ? "border-amber-300 bg-amber-50/50" : "border-gray-200 bg-white"}`}>
              <h4 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] font-semibold uppercase tracking-wide text-gray-500">
                <span>{l.pergunta}</span>
                {l.tom === "atencao" && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-semibold normal-case tracking-normal text-amber-800"><span aria-hidden>⚠ </span>Atenção</span>}
              </h4>
              <p className="mt-1.5 flex-1 text-[14px] leading-relaxed text-gray-700" data-resposta>{comNumerosEmDestaque(l.resposta)}</p>
              {(conta || (destino && l.rotuloDoDestino)) && (
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
                  {conta && (
                    <button
                      type="button"
                      data-conta-botao={l.id}
                      aria-expanded={aberta}
                      aria-controls={`conta-${l.id}`}
                      onClick={() => alternar(l.id)}
                      className="rounded-md px-1 py-0.5 text-[12.5px] font-semibold text-brand-dark transition hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                    >
                      {aberta ? "Esconder a conta" : "Ver a conta"} <span aria-hidden>{aberta ? "‹" : "›"}</span>
                    </button>
                  )}
                  {destino && l.rotuloDoDestino && (
                    <button
                      type="button"
                      data-destino={destino.tipo === "gaveta" ? destino.metrica : destino.aba}
                      onClick={() => (destino.tipo === "gaveta" ? onAbrir(destino.metrica, null, destino.acumulado) : onIrParaAba(destino.aba))}
                      className="rounded-md px-1 py-0.5 text-[12.5px] font-semibold text-brand-dark transition hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                    >
                      {l.rotuloDoDestino} ›
                    </button>
                  )}
                </div>
              )}
              {aberta && conta && <ContaDaResposta id={l.id} conta={conta} onAbrirContrato={onAbrirContrato} />}
            </li>
          );
        })}
      </ul>
    </Cartao>
  );
}
