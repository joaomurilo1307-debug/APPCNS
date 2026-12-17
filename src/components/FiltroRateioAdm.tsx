"use client";

// Botao "Com rateio ADM | Sem rateio ADM": o mesmo nas telas que mostram o custo de pessoal por contrato (Resultado Operacional e Custo de pessoal, na tela da empresa e na aba do contrato).
// Fica na URL como `rad=0` (sem o parametro = com rateio ADM), e por isso acompanha o usuario de uma aba para outra do mesmo contrato.
//   Com rateio ADM: o custo de pessoal dos nucleos ADM e' dividido entre os contratos (60% pelas pessoas, 40% pelo faturamento).
//   Sem rateio ADM: o custo fica nos nucleos ADM, onde as pessoas estao lancadas (como era antes).
// A soma da empresa e' a mesma nos dois casos.

/** `rad=0` na URL = sem rateio ADM; qualquer outro valor (ou nenhum) = com rateio ADM. */
export const comRateioAdmNaUrl = (params: { get(nome: string): string | null }): boolean => params.get("rad") !== "0";

export default function FiltroRateioAdm({ com, onMudar }: { com: boolean; onMudar: (com: boolean) => void }) {
  const chip = (ativo: boolean, rotulo: string, titulo: string, valor: boolean) => (
    <button type="button" title={titulo} aria-pressed={ativo} onClick={() => onMudar(valor)} className={`rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition ${ativo ? "border-brand bg-brand text-white" : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"}`}>
      {rotulo}
    </button>
  );
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-[11.5px] font-semibold uppercase tracking-wide text-gray-500">Rateio ADM</span>
      {chip(com, "Com rateio ADM", "O custo de pessoal dos núcleos ADM é dividido entre os contratos (60% pelas pessoas, 40% pelo faturamento)", true)}
      {chip(!com, "Sem rateio ADM", "O custo de pessoal fica nos núcleos ADM, onde as pessoas estão lançadas", false)}
    </div>
  );
}
