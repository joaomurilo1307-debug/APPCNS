"use client";

// Rito de Gestao, aba "Comercial": o painel do modulo Comercial (propostas, taxa de fechamento contra a meta, contratos vigentes e vencimentos) e, acima dele, o comparativo por ano e as visoes
// por setor (Ambiental e Civil) que a Plataforma de Gestao mostrava. Os dados e as regras sao os do modulo Comercial (/api/comercial, indicador FOR 7.0.28): nada e' digitado nem recalculado aqui.

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { COR_STATUS } from "@/components/comercial/Graficos";
import VisaoGeral from "@/components/comercial/VisaoGeral";
import { Cartao } from "@/components/custos/ui";
import type { ContratoTela, PropostaLeve } from "@/lib/comercial/tipos";
import { moeda, moedaCompacta, percentual } from "@/lib/custos/formato";
import { comparativoPorAno, type SetorDoComercial } from "@/lib/rito/comercial";
import { abreviar } from "@/lib/rito/curva";
import ComercialPorSetor from "./ComercialPorSetor";
import { ColunasEmpilhadas } from "./graficos";
import SafraDoFaturamento, { type PropsDaSafra } from "./SafraDoFaturamento";
import { Aviso } from "./ui";

type Dados = { propostas: PropostaLeve[]; contratos: ContratoTela[] };
type Carga = { estado: "carregando" } | { estado: "erro"; mensagem: string } | { estado: "ok"; dados: Dados };

const COR_DEMAIS = "#b8c0cc";

/** Hoje no calendario local (aaaa-mm-dd), para quando a tela nao recebe a data do servidor. */
const hojeLocal = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export default function ComercialRito({ hoje, setorInicial = "todos", origem }: {
  hoje?: string; setorInicial?: SetorDoComercial;
  /** Os dados do Resultado para o quadro "faturamento por ano de origem do contrato" (o cadastro de contratos vem deste mesmo carregamento). Sem isto o quadro nao aparece. */
  origem?: Omit<PropsDaSafra, "cadastro">;
}) {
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
      {origem && <div className="border-b border-gray-200 pb-6"><SafraDoFaturamento {...origem} cadastro={carga.dados.contratos} /></div>}
      {anos.length > 0 && (
        <Cartao titulo="Comparativo por ano" subtitulo="Valor das propostas apresentadas em cada ano, separado entre o que fechamos e o restante. A taxa de fechamento é o valor ganho dividido pelo valor apresentado">
          <ColunasEmpilhadas
            meses={anos.map((a) => String(a.ano))} temDado={anos.map(() => true)} mesRef={anos.length - 1} rotulo="Valor apresentado por ano, dividido entre o que foi ganho e as demais propostas" altura={280}
            series={[
              { id: "ganho", rotulo: "Ganhamos", cor: COR_STATUS.SIM, valores: anos.map((a) => a.ganho) },
              { id: "naoGanho", rotulo: "Demais propostas apresentadas", cor: COR_DEMAIS, valores: anos.map((a) => a.naoGanho) },
            ]}
            rotuloDoPonto={(c) => c} rotuloLongo={(c) => `Ano ${c}`} formatoValor={moeda} formatoEixo={abreviar} rotuloTotal="Total apresentado"
          />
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
      <ComercialPorSetor propostas={carga.dados.propostas} hoje={hoje ?? hojeLocal()} setorInicial={setorInicial} />
      <VisaoGeral propostas={carga.dados.propostas} contratos={carga.dados.contratos} onAbrir={() => router.push("/comercial")} />
    </div>
  );
}
