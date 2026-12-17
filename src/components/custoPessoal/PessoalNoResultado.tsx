"use client";

// Como o custo de pessoal DESTE centro chega ao Resultado Operacional: as pessoas lancadas aqui (folha CLT e PJ da sede), mais ou menos o timesheet (horas em outros contratos) e o rateio ADM
// (custo dos nucleos ADM dividido entre os contratos). Os numeros vem de /api/resultado-operacional, a mesma fonte da tela de Resultado, entao o total da ultima linha e' o que o resultado usa.
// Sem acesso ao resultado ou ao custo de pessoal (403) ou sem nada a mostrar no periodo, o quadro nao aparece.

import Link from "next/link";
import { useEffect, useState } from "react";
import { Cartao } from "@/components/custos/ui";
import { mesCurto, moeda, moedaCompacta } from "@/lib/custos/formato";

type CentroDoResultado = { codccu: string; pessoal: number[] | null; timesheet?: number[] | null; rateioAdm?: number[] | null };
type RespostaResultado = { meses: string[]; centros: CentroDoResultado[] };
type Estado = { tipo: "carregando" } | { tipo: "oculto" } | { tipo: "ok"; dados: RespostaResultado };

const arred = (v: number) => Math.round(v * 100) / 100 || 0;
const curto = (v: number) => (Math.abs(v) < 0.005 ? "–" : moedaCompacta(v).replace("R$ ", ""));

export default function PessoalNoResultado({ ccu, meses }: { ccu: string; meses: string[] }) {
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

  if (estado.tipo === "carregando") return <div className="h-24 animate-pulse rounded-2xl bg-gray-200/70" aria-busy aria-label="Carregando o custo de pessoal no resultado" />;
  if (estado.tipo === "oculto") return null;
  const { dados } = estado;
  const centro = dados.centros.find((c) => c.codccu === ccu);
  if (!centro || !centro.pessoal || meses.length === 0) return null;

  const pos = meses.map((m) => dados.meses.indexOf(m));
  const serie = (s: number[] | null | undefined) => pos.map((i) => (i >= 0 ? s?.[i] ?? 0 : 0));
  const noResultado = serie(centro.pessoal);
  const timesheet = serie(centro.timesheet);
  const rateioAdm = serie(centro.rateioAdm);
  const doCentro = noResultado.map((v, i) => arred(v - rateioAdm[i]));
  const lancadas = doCentro.map((v, i) => arred(v - timesheet[i]));
  if (![...noResultado, ...timesheet, ...rateioAdm].some((v) => Math.abs(v) >= 0.005)) return null;

  const total = (xs: number[]) => arred(xs.reduce((s, v) => s + v, 0));
  const linhas: { id: string; rotulo: string; detalhe: string; valores: number[]; estilo: "normal" | "ajuste" | "subtotal" | "total" }[] = [
    { id: "lancadas", rotulo: "Pessoas lançadas neste centro", detalhe: "folha CLT e PJ da sede, antes de dividir por timesheet", valores: lancadas, estilo: "normal" },
    { id: "timesheet", rotulo: "Timesheet", detalhe: "custo que saiu para outros contratos (−) ou veio de outras equipes (+), pelas horas aprovadas", valores: timesheet, estilo: "ajuste" },
    { id: "centro", rotulo: "= Custo de pessoal do centro", detalhe: "é a folha e os PJ mostrados nesta tela, já com o timesheet", valores: doCentro, estilo: "subtotal" },
    { id: "rateio", rotulo: "Rateio ADM", detalhe: "custo dos núcleos ADM dividido entre os contratos: recebido (+) ou enviado (−)", valores: rateioAdm, estilo: "ajuste" },
    { id: "resultado", rotulo: "= Custo de pessoal no Resultado", detalhe: "o que entra no Resultado Operacional deste centro", valores: noResultado, estilo: "total" },
  ];
  const estiloLinha = (e: (typeof linhas)[number]["estilo"]) => (e === "total" ? "border-t-2 border-gray-300 bg-gray-900 font-semibold text-white" : e === "subtotal" ? "border-t border-gray-200 bg-gray-50 font-semibold text-gray-900" : "border-t border-gray-100 text-gray-800");

  return (
    <Cartao titulo="Do custo de pessoal ao Resultado" subtitulo="Como o custo de pessoal deste centro vira o Pessoal do Resultado Operacional: timesheet e rateio ADM entram aqui · a soma da empresa não muda">
      <div className="overflow-x-auto rounded-xl border border-gray-100">
        <table className="w-full text-[13px] tabular-nums" style={{ minWidth: 300 + meses.length * 76 }}>
          <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
            <tr>
              <th className="sticky left-0 z-10 bg-gray-50 px-3 py-2 text-left">Linha</th>
              {meses.map((m) => <th key={m} className="px-2.5 py-2 text-right">{mesCurto(m)}</th>)}
              <th className="border-l border-gray-200 px-3 py-2 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              const escuro = l.estilo === "total";
              const fundo = escuro ? "bg-gray-900" : l.estilo === "subtotal" ? "bg-gray-50" : "bg-white";
              return (
                <tr key={l.id} className={estiloLinha(l.estilo)}>
                  <td className={`sticky left-0 z-10 max-w-[360px] px-3 py-1.5 ${fundo}`}>
                    <span className="block">{l.rotulo}</span>
                    <span className={`block text-[11px] font-normal leading-snug ${escuro ? "text-gray-300" : "text-gray-400"}`}>{l.detalhe}</span>
                  </td>
                  {l.valores.map((v, i) => <td key={meses[i]} className="px-2.5 py-1.5 text-right" title={moeda(v)}>{curto(v)}</td>)}
                  <td className="border-l border-gray-200 px-3 py-1.5 text-right font-medium" title={moeda(total(l.valores))}>{curto(total(l.valores)) === "–" ? "–" : moedaCompacta(total(l.valores))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] font-medium">
        <Link href="/custo-pessoal?aba=rateio-timesheet" className="text-brand hover:text-brand-dark">Conferir o rateio do timesheet →</Link>
        <Link href="/custo-pessoal?aba=rateio-adm" className="text-brand hover:text-brand-dark">Conferir o rateio ADM →</Link>
        <Link href={`/contratos/${ccu}?aba=resultado`} className="text-brand hover:text-brand-dark">Resultado deste contrato →</Link>
      </div>
    </Cartao>
  );
}
