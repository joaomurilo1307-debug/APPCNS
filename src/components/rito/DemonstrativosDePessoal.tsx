"use client";

// Rito de Gestao: o demonstrativo de como o custo de pessoal foi dividido entre os contratos, mes a mes. Sao as MESMAS telas do modulo Custo de pessoal (nada e' recalculado aqui):
//   - Timesheet: quem teve o custo dividido pelas horas aprovadas, por pessoa e por contrato (o que cada centro enviou e recebeu, e se o total fecha ao centavo);
//   - Rateio ADM: o custo de pessoal dos nucleos ADM dividido entre os contratos (de onde vem, para onde vai e o mes a mes).
// So' abre para quem tem o acesso ao custo de pessoal; a lista pessoa a pessoa e' dado de remuneracao e cada abertura fica na auditoria (as rotas ja cuidam disso). Nada carrega antes de abrir.

import { useState } from "react";
import RateioAdmView from "@/components/custoPessoal/RateioAdmView";
import RateioTimesheetView from "@/components/custoPessoal/RateioTimesheetView";
import { Segmentado } from "./ui";

type Parte = "timesheet" | "rateio";

export default function DemonstrativosDePessoal({ mesChave, inicial, rateioAdmAtivo }: {
  /** O mes de referencia do Rito (aaaa-mm): os demonstrativos abrem nele. */
  mesChave: string;
  /** Qual demonstrativo abre primeiro: o do timesheet (nos contratos) ou o do rateio ADM (no custo ADM). */
  inicial: Parte;
  /** A empresa tem rateio ADM (sem ele so' ha o timesheet). */
  rateioAdmAtivo: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [parte, setParte] = useState<Parte>(inicial === "rateio" && !rateioAdmAtivo ? "timesheet" : inicial);
  const opcoes = [{ id: "timesheet" as const, rotulo: "Timesheet" }, ...(rateioAdmAtivo ? [{ id: "rateio" as const, rotulo: "Rateio ADM" }] : [])];
  return (
    <div className="space-y-4" data-demonstrativo={aberto ? "aberto" : "fechado"}>
      <section aria-label="Demonstrativo do custo de pessoal" className="rounded-2xl border border-gray-100 bg-white p-5 shadow-soft">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-gray-900">Como o custo de pessoal foi dividido entre os contratos</h2>
            <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-gray-600">
              O <b>timesheet</b> leva o custo de cada pessoa para os contratos em que as horas foram aprovadas{rateioAdmAtivo ? <>; o <b>rateio ADM</b> divide o pessoal dos núcleos administrativos entre os contratos</> : null}. O demonstrativo mostra, mês a mês, de onde cada valor saiu, para onde foi e se o total fecha ao centavo. São os mesmos números do módulo Custo de pessoal, e já estão no Pessoal dos contratos.
            </p>
          </div>
          <button type="button" onClick={() => setAberto((a) => !a)} aria-expanded={aberto} className="shrink-0 rounded-lg border border-gray-200 bg-white px-3.5 py-2 text-[13px] font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
            {aberto ? "Fechar o demonstrativo" : "Abrir o demonstrativo"}
          </button>
        </div>
      </section>
      {aberto && (
        <>
          {opcoes.length > 1 && <Segmentado<Parte> rotulo="Demonstrativo" valor={parte} onMudar={setParte} opcoes={opcoes} />}
          {parte === "timesheet" || !rateioAdmAtivo ? <RateioTimesheetView embutido mesInicial={mesChave} /> : <RateioAdmView embutido mesInicial={mesChave} />}
        </>
      )}
    </div>
  );
}
