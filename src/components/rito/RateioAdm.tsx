"use client";

// Rito de Gestao: o botao "Com rateio ADM | Sem rateio ADM" em destaque, junto do conteudo que ele muda (resultado dos contratos, custo ADM, pessoal de cada centro). E' o MESMO botao do
// Resultado Operacional (endereco `rad`): so' muda o lugar onde o pessoal dos nucleos ADM aparece; o lucro da empresa e o total de pessoal nao mudam.

import { Segmentado } from "./ui";

type Escolha = "com" | "sem";

export default function FaixaRateioAdm({ ligado, pesoPessoas, onMudar }: { ligado: boolean; pesoPessoas: number; onMudar: (ligar: boolean) => void }) {
  const pct = Math.round(pesoPessoas * 100);
  return (
    <section aria-label="Rateio ADM" className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl border border-violet-100 bg-violet-50/60 px-4 py-3">
      <Segmentado<Escolha>
        rotulo="Rateio ADM nos contratos" valor={ligado ? "com" : "sem"} onMudar={(v) => onMudar(v === "com")}
        opcoes={[
          { id: "com", rotulo: "Com rateio ADM", ajuda: "O pessoal dos núcleos ADM é dividido entre os contratos, como no Resultado Operacional" },
          { id: "sem", rotulo: "Sem rateio ADM", ajuda: "O pessoal dos núcleos ADM fica nos próprios núcleos" },
        ]}
      />
      <p className="min-w-[260px] flex-1 text-[13px] leading-relaxed text-gray-700">
        {ligado ? (
          <>O pessoal dos núcleos ADM está <b>dividido entre os contratos</b> ({pct}% pelas pessoas e {100 - pct}% pelo faturamento), como no Resultado Operacional: o resultado de cada contrato já carrega a parte dele e o custo ADM mostra o que sobrou nos núcleos. O lucro da empresa não muda.</>
        ) : (
          <>Sem o rateio, o pessoal dos núcleos ADM fica <b>nos próprios núcleos</b>, onde as pessoas estão lançadas: o custo ADM aparece inteiro e o resultado dos contratos não carrega essa parte. O lucro da empresa não muda.</>
        )}
      </p>
    </section>
  );
}
