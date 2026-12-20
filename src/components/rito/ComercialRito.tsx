"use client";

// Rito de Gestao, aba "Comercial": o painel do modulo Comercial (propostas, taxa de fechamento contra a meta, contratos vigentes e vencimentos) e, acima dele, o comparativo por ano
// que a Plataforma de Gestao mostrava. Os dados e as regras sao os do modulo Comercial (/api/comercial, indicador FOR 7.0.28): nada e' digitado nem recalculado aqui.

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BarrasMes, Legenda, type SerieBarra } from "@/components/comercial/Graficos";
import VisaoGeral from "@/components/comercial/VisaoGeral";
import { Cartao } from "@/components/custos/ui";
import type { ContratoTela, PropostaLeve } from "@/lib/comercial/tipos";
import { moedaCompacta, percentual } from "@/lib/custos/formato";
import { comparativoPorAno } from "@/lib/rito/comercial";
import { Aviso } from "./ui";

type Dados = { propostas: PropostaLeve[]; contratos: ContratoTela[] };
type Carga = { estado: "carregando" } | { estado: "erro"; mensagem: string } | { estado: "ok"; dados: Dados };

const SERIES: SerieBarra[] = [
  { chave: "ganho", rotulo: "Ganhamos", cor: "#0f9d6b" },
  { chave: "naoGanho", rotulo: "Demais propostas apresentadas", cor: "#b8c0cc" },
];

// O eixo do BarrasMes reserva 52 unidades para os valores; os de centenas de milhoes ("R$ 166,55 mi") pedem mais, senao saem cortados.
const MARGEM_EIXO = 72;

export default function ComercialRito() {
  const router = useRouter();
  const [carga, setCarga] = useState<Carga>({ estado: "carregando" });

  useEffect(() => {
    const c = new AbortController();
    fetch("/api/comercial", { cache: "no-store", signal: c.signal })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(r.status === 403 ? "Você não tem acesso ao módulo Comercial. Peça ao administrador a liberação." : j.error || "Não foi possível carregar o Comercial.");
        setCarga({ estado: "ok", dados: { propostas: Array.isArray(j.propostas) ? j.propostas : [], contratos: Array.isArray(j.contratos) ? j.contratos : [] } });
      })
      .catch((e: Error) => { if (!c.signal.aborted) setCarga({ estado: "erro", mensagem: e.message }); });
    return () => c.abort();
  }, []);

  const anos = useMemo(() => (carga.estado === "ok" ? comparativoPorAno(carga.dados.propostas) : []), [carga]);

  if (carga.estado === "carregando") {
    return (
      <div className="space-y-4" aria-busy aria-label="Carregando o Comercial">
        <div className="h-64 animate-pulse rounded-2xl bg-gray-200/70" />
        <div className="h-80 animate-pulse rounded-2xl bg-gray-200/70" />
      </div>
    );
  }
  if (carga.estado === "erro") return <Aviso tom="erro">{carga.mensagem}</Aviso>;

  return (
    <div className="space-y-5">
      {anos.length > 0 && (
        <Cartao titulo="Comparativo por ano" subtitulo="Valor das propostas apresentadas em cada ano, separado entre o que fechamos e o restante. A taxa de fechamento é o valor ganho dividido pelo valor apresentado">
          <BarrasMes
            meses={anos.map((a) => ({ rotulo: String(a.ano), valores: { ganho: a.ganho, naoGanho: a.naoGanho } }))}
            series={SERIES}
            formatar={moedaCompacta}
            descricao="Valor apresentado por ano, dividido entre o que foi ganho e as demais propostas"
            margemEsq={MARGEM_EIXO}
          />
          <div className="mt-2"><Legenda itens={SERIES.map((s) => ({ rotulo: s.rotulo, cor: s.cor }))} /></div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-gray-200 text-[11.5px] uppercase tracking-wide text-gray-500">
                  <th className="px-2.5 py-2 text-left font-semibold">Ano</th>
                  <th className="px-2.5 py-2 text-right font-semibold">Propostas</th>
                  <th className="px-2.5 py-2 text-right font-semibold">Apresentado</th>
                  <th className="px-2.5 py-2 text-right font-semibold">Ganhamos</th>
                  <th className="px-2.5 py-2 text-right font-semibold" title="Valor ganho dividido pelo valor apresentado">Taxa de fechamento</th>
                  <th className="px-2.5 py-2 text-right font-semibold" title="Aditivos ficam fora do valor apresentado">Aditivos</th>
                </tr>
              </thead>
              <tbody>
                {[...anos].reverse().map((a) => (
                  <tr key={a.ano} className="border-b border-gray-50 hover:bg-gray-50/70">
                    <td className="px-2.5 py-1.5 text-left font-medium text-gray-800">{a.ano}</td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums text-gray-700">{a.propostas}</td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums text-gray-700">{moedaCompacta(a.apresentado)}</td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums text-gray-900">{moedaCompacta(a.ganho)}<span className="text-gray-400"> ({a.ganhas})</span></td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums">
                      {a.taxa === null ? <span className="text-gray-300">–</span> : <span className={a.metaAtingida ? "font-medium text-emerald-700" : "font-medium text-amber-700"} title={`Meta de fechamento do módulo: ${percentual(a.meta, 0)}`}>{percentual(a.taxa, 1)}</span>}
                    </td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums text-gray-700">{a.aditivos.quantidade === 0 ? <span className="text-gray-300">–</span> : `${a.aditivos.quantidade} · ${moedaCompacta(a.aditivos.valor)}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Cartao>
      )}
      <VisaoGeral propostas={carga.dados.propostas} contratos={carga.dados.contratos} onAbrir={() => router.push("/comercial")} />
    </div>
  );
}
