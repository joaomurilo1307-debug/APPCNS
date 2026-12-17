"use client";

// Tela da empresa de Custo de pessoal: o pessoal de CADA centro como entra no Resultado Operacional.
//   Pessoas lancadas + Timesheet = Custo do centro (a folha CLT e os PJ das tabelas desta tela) + Rateio ADM = Pessoal no Resultado.
// Os numeros vem de /api/resultado-operacional (a mesma fonte da tela de Resultado), somados nos meses escolhidos. O botao "Com rateio ADM | Sem rateio ADM" (URL `rad`) e' o mesmo do
// Resultado: sem rateio, a coluna do rateio some e o pessoal de cada centro e' o custo dele mesmo. Somando todos os centros, timesheet e rateio ADM dao zero: a soma da empresa nao muda.
// Sem acesso ao resultado ou ao custo de pessoal (403) o quadro nao aparece.

import Link from "next/link";
import { useEffect, useState } from "react";
import { Cartao } from "@/components/custos/ui";
import { moeda } from "@/lib/custos/formato";
import { pessoalDoCentro, somarPessoal, temPessoal, type SeriesDePessoal } from "@/lib/custoPessoal/noResultado";

type CentroDoResultado = SeriesDePessoal & { codccu: string; nome: string; tipo: "CONTRATO" | "ADMINISTRATIVO" };
type RespostaResultado = { meses: string[]; centros: CentroDoResultado[] };
type Estado = { tipo: "carregando" } | { tipo: "oculto" } | { tipo: "ok"; dados: RespostaResultado };

const valor = (v: number) => (Math.abs(v) < 0.005 ? "–" : moeda(v));

export default function PessoalPorContrato({ meses, comRateioAdm, noEscopo, rotuloEscopo, todos, onCentro }: {
  meses: string[];
  comRateioAdm: boolean;
  /** O centro entra no recorte escolhido na tela (grupo de centros). */
  noEscopo: (codccu: string) => boolean;
  rotuloEscopo: string;
  /** Nenhum grupo escolhido: o quadro mostra a empresa toda e pode conferir que timesheet e rateio ADM somam zero. */
  todos: boolean;
  /** Abre a folha do centro (centros administrativos). */
  onCentro: (codccu: string) => void;
}) {
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });

  useEffect(() => {
    const controle = new AbortController();
    fetch("/api/resultado-operacional", { cache: "no-store", signal: controle.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        return (await r.json()) as RespostaResultado;
      })
      .then((dados) => setEstado({ tipo: "ok", dados }))
      .catch(() => { if (!controle.signal.aborted) setEstado({ tipo: "oculto" }); });
    return () => controle.abort();
  }, []);

  if (estado.tipo === "carregando") return <div className="h-40 animate-pulse rounded-2xl bg-gray-200/70" aria-busy aria-label="Carregando o pessoal de cada centro no resultado" />;
  if (estado.tipo === "oculto" || meses.length === 0) return null;
  const { dados } = estado;
  const pos = meses.map((m) => dados.meses.indexOf(m));

  const linhas = dados.centros
    .filter((c) => c.pessoal && noEscopo(c.codccu))
    .map((c) => ({ c, p: pessoalDoCentro(c, pos, comRateioAdm), comRateio: pessoalDoCentro(c, pos, true) }))
    .filter((x) => temPessoal(x.comRateio))
    .sort((a, b) => b.p.noResultado - a.p.noResultado || a.c.nome.localeCompare(b.c.nome, "pt-BR"));
  if (linhas.length === 0) return null;
  const soma = somarPessoal(linhas.map((x) => x.p));
  const fecha = Math.abs(soma.noResultado - soma.lancadas) < 0.005;

  return (
    <Cartao titulo="Do custo de pessoal ao Resultado, por centro" subtitulo="Cada centro de custo, somando os meses escolhidos · timesheet e rateio ADM entram aqui · a soma da empresa não muda">
      <div className="overflow-x-auto rounded-xl border border-gray-100">
        <table className={`w-full ${comRateioAdm ? "min-w-[900px]" : "min-w-[760px]"} text-[13px] tabular-nums`}>
          <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
            <tr>
              <th className="sticky left-0 z-10 bg-gray-50 px-3 py-2 text-left">Centro de custo</th>
              <th className="px-3 py-2 text-right" title="Folha CLT e PJ da sede lançados neste centro, antes de dividir por timesheet">Pessoas lançadas</th>
              <th className="px-3 py-2 text-right" title="Custo que saiu para outros contratos (−) ou veio de outras equipes (+), pelas horas aprovadas no timesheet">Timesheet</th>
              <th className="px-3 py-2 text-right" title="Pessoas lançadas + timesheet: a folha e os PJ que as tabelas desta tela mostram">Custo do centro</th>
              {comRateioAdm && <th className="px-3 py-2 text-right" title="Custo dos núcleos ADM dividido entre os contratos: recebido (+) ou enviado (−)">Rateio ADM</th>}
              <th className="border-l border-gray-200 px-3 py-2 text-right" title={comRateioAdm ? "Custo do centro + rateio ADM: o Pessoal que o Resultado Operacional usa" : "Sem rateio ADM: é o custo do próprio centro, o Pessoal que o Resultado Operacional usa"}>Pessoal no Resultado</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map(({ c, p }) => (
              <tr key={c.codccu} className="border-t border-gray-100">
                <td className="sticky left-0 z-10 bg-white px-3 py-1.5">
                  {c.tipo === "CONTRATO" ? (
                    <Link href={`/contratos/${c.codccu}?aba=pessoal${comRateioAdm ? "" : "&rad=0"}`} className="font-medium text-gray-900 hover:text-brand">{c.nome}</Link>
                  ) : (
                    <button type="button" onClick={() => onCentro(c.codccu)} className="text-left font-medium text-gray-900 hover:text-brand">{c.nome}</button>
                  )}
                  <span className="ml-2 text-[11px] text-gray-400">CCU {c.codccu}</span>
                  {c.tipo === "ADMINISTRATIVO" && <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-500">administrativo</span>}
                </td>
                <td className="px-3 py-1.5 text-right">{valor(p.lancadas)}</td>
                <td className="px-3 py-1.5 text-right text-gray-600">{valor(p.timesheet)}</td>
                <td className="px-3 py-1.5 text-right">{valor(p.doCentro)}</td>
                {comRateioAdm && <td className="px-3 py-1.5 text-right text-gray-600">{valor(p.rateioAdm)}</td>}
                <td className="border-l border-gray-100 px-3 py-1.5 text-right font-semibold text-gray-900">{valor(p.noResultado)}</td>
              </tr>
            ))}
            <tr className="border-t-2 border-gray-200 bg-gray-50/80 font-semibold text-gray-900">
              <td className="sticky left-0 z-10 bg-gray-50 px-3 py-2">Total · {rotuloEscopo}</td>
              <td className="px-3 py-2 text-right">{moeda(soma.lancadas)}</td>
              <td className="px-3 py-2 text-right">{moeda(soma.timesheet)}</td>
              <td className="px-3 py-2 text-right">{moeda(soma.doCentro)}</td>
              {comRateioAdm && <td className="px-3 py-2 text-right">{moeda(soma.rateioAdm)}</td>}
              <td className="border-l border-gray-200 px-3 py-2 text-right">{moeda(soma.noResultado)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="mt-3 space-y-1.5 text-[12.5px] leading-snug text-gray-600">
        <p>
          <b>Pessoas lançadas + Timesheet = Custo do centro</b> (a folha CLT e os PJ das tabelas desta tela).{" "}
          {comRateioAdm ? <><b>+ Rateio ADM = Pessoal no Resultado:</b> o custo dos núcleos ADM é dividido entre os contratos (60% pelas pessoas, 40% pelo faturamento).</> : <>Sem rateio ADM, o Pessoal no Resultado é o custo do próprio centro.</>}
        </p>
        <p>O botão <b>Rateio ADM</b> (no alto) muda este quadro, o quadro de cada contrato e o Resultado Operacional. A tabela “Por centro de custo” continua mostrando o custo no centro onde a pessoa está lançada.</p>
        {todos && (fecha
          ? <p className="text-emerald-800"><b>Confere:</b> na empresa toda o timesheet soma {moeda(soma.timesheet)} e o rateio ADM soma {moeda(soma.rateioAdm)}: o que sai de um centro entra em outro. O Pessoal no Resultado ({moeda(soma.noResultado)}) é igual ao total lançado ({moeda(soma.lancadas)}).</p>
          : <p className="text-amber-800">Há um filtro de contratos ativo no topo da página: só aparecem os centros escolhidos, por isso o timesheet e o rateio ADM não somam zero aqui.</p>)}
      </div>
    </Cartao>
  );
}
