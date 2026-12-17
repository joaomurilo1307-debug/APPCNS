"use client";

// Barra de filtros do Resultado Operacional (tela da empresa e aba "Resultado" do contrato). So' o LAYOUT mudou: cada filtro grava na URL o mesmo parametro de antes
// (de, ate, vis, cli, rec, tipo, base, pes, imp, rad, junto) e quem le a URL continua sendo a tela. Periodo e escopo em cima; criterios de calculo embaixo, em grade,
// um controle segmentado por criterio (todas as opcoes visiveis de uma vez). "Restaurar padrao" so' aparece quando algum filtro foge do padrao.

import { useMemo } from "react";
import FiltroContratos from "@/components/FiltroContratos";
import type { BaseMes, TipoCusto } from "@/lib/custos/agregacao";
import { mesLongo } from "@/lib/custos/formato";

type Opcao = { id: string; rotulo: string; dica?: string; ativo: boolean; aoEscolher: () => void };
type Atalho = { id: string; rotulo: string; dica: string; de: string; ate: string };

export type PropsFiltrosResultado = {
  emContrato: boolean; // aba do contrato: sem Visao, Contratos e Cliente
  meses: string[];
  mesParcial: string;
  ultimoFechado: string;
  padraoAte: string;
  de: string;
  ate: string;
  onPeriodo: (de: string, ate: string) => void;
  visao: string;
  visoes: ReadonlyArray<{ id: string; rotulo: string; ajuda: string }>;
  clientes: string[];
  cliente: string;
  liquida: boolean;
  tipo: TipoCusto;
  base: BaseMes;
  temCompetencia: boolean;
  podePessoal: boolean;
  comPessoal: boolean;
  mostrarImpostos: boolean;
  impNosContratos: boolean;
  mostrarRateioAdm: boolean;
  rateioAdmNos: boolean;
  mostrarJuntar: boolean;
  juntar: boolean;
  mudarUrl: (parcial: Record<string, string | null>) => void;
};

const ROTULO_CAMPO = "mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-gray-500";
const SELECT = "h-[38px] w-full cursor-pointer appearance-none rounded-lg border border-gray-200 bg-white pl-3 pr-8 text-[13.5px] text-gray-800 transition hover:border-gray-300 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20";

function Seta() {
  return (
    <svg className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function Campo({ rotulo, children, className = "" }: { rotulo: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <span className={ROTULO_CAMPO}>{rotulo}</span>
      {children}
    </div>
  );
}

// Controle segmentado: todas as opcoes lado a lado numa pista cinza, a escolhida em destaque (altura total de 38 px, igual aos campos)
function Segmentado({ rotulo, opcoes }: { rotulo: string; opcoes: Opcao[] }) {
  return (
    <div role="group" aria-label={rotulo} className="flex w-full flex-wrap gap-0.5 rounded-[10px] bg-gray-100 p-[3px]">
      {opcoes.map((o) => (
        <button
          key={o.id}
          type="button"
          title={o.dica}
          aria-pressed={o.ativo}
          onClick={o.aoEscolher}
          className={`h-8 flex-auto whitespace-nowrap rounded-[7px] px-2.5 text-center text-[13px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${o.ativo ? "bg-brand text-white shadow-sm" : "text-gray-600 hover:bg-white hover:text-gray-900"}`}
        >
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}

// o mes final ganha um pouco mais de espaco: e' nele que aparece "(em andamento)", que e' o texto mais comprido da lista
function SeletorMes({ valor, meses, mesParcial, rotulo, peso, onMudar }: { valor: string; meses: string[]; mesParcial: string; rotulo: string; peso: string; onMudar: (m: string) => void }) {
  return (
    <div className={`relative min-w-0 ${peso}`}>
      <select value={valor} onChange={(e) => onMudar(e.target.value)} aria-label={rotulo} className="h-9 w-full cursor-pointer appearance-none truncate bg-transparent pl-2 pr-5 text-[13.5px] font-medium text-gray-800 focus:outline-none">
        {meses.map((m) => (
          <option key={m} value={m}>
            {mesLongo(m).replace(" de ", " ")}
            {m === mesParcial ? " (em andamento)" : ""}
          </option>
        ))}
      </select>
      <Seta />
    </div>
  );
}

export default function FiltrosDoResultado(p: PropsFiltrosResultado) {
  const { emContrato, meses, mesParcial, ultimoFechado, padraoAte, de, ate, mudarUrl } = p;

  const atalhos = useMemo<Atalho[]>(() => {
    const n = meses.length;
    if (!n) return [];
    const lista: Atalho[] = [{ id: "ultimo", rotulo: "Último mês", dica: `Último mês fechado: ${mesLongo(ultimoFechado)}`, de: ultimoFechado, ate: ultimoFechado }];
    if (n >= 4) lista.push({ id: "tres", rotulo: "Últimos 3 meses", dica: "Os 3 últimos meses fechados", de: meses[Math.max(0, meses.indexOf(ultimoFechado) - 2)], ate: ultimoFechado });
    lista.push({ id: "ano", rotulo: `Ano ${meses[0].slice(0, 4)}`, dica: `De ${mesLongo(meses[0])} até o último mês fechado`, de: meses[0], ate: ultimoFechado });
    lista.push({ id: "tudo", rotulo: "Tudo", dica: "Todos os meses, com o mês em andamento", de: meses[0], ate: meses[n - 1] });
    return lista;
  }, [meses, ultimoFechado]);

  // o que foge do padrao (mesmo padrao de quando a URL vem sem parametros)
  const alterados: string[] = [];
  if (meses.length && (de !== meses[0] || ate !== padraoAte)) alterados.push("Período");
  if (!emContrato && p.visao !== "empresa") alterados.push("Visão");
  if (!emContrato && p.cliente) alterados.push("Cliente");
  if (!p.liquida) alterados.push("Receita bruta");
  if (p.tipo !== "todos") alterados.push(p.tipo === "proprio" ? "Custos próprios" : "Custos reembolsáveis");
  if (p.temCompetencia && p.base === "competencia") alterados.push("Custo por competência");
  if (p.podePessoal && !p.comPessoal) alterados.push("Antes do pessoal");
  if (p.mostrarImpostos && !p.impNosContratos) alterados.push("Impostos onde foram lançados");
  if (p.mostrarRateioAdm && !p.rateioAdmNos) alterados.push("Sem rateio ADM");
  if (p.mostrarJuntar && !p.juntar) alterados.push("210 e 230 separados");

  const restaurar = () => mudarUrl({ de: null, ate: null, vis: null, cli: null, rec: null, tipo: null, base: null, pes: null, imp: null, rad: null, junto: null });

  return (
    <section aria-label="Filtros do resultado" className="rounded-2xl border border-gray-100 bg-white shadow-soft">
      <header className="flex min-h-[44px] flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-t-2xl border-b border-gray-100 bg-gray-50/70 px-5 py-2">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-gray-800">
          <svg className="text-gray-500" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z" />
          </svg>
          Filtros
          {alterados.length > 0 && (
            <span title={alterados.join(" · ")} className="rounded-full bg-brand/10 px-2 py-0.5 text-[11.5px] font-semibold text-brand-dark">
              {alterados.length} {alterados.length === 1 ? "filtro alterado" : "filtros alterados"}
            </span>
          )}
        </div>
        {alterados.length > 0 && (
          <button type="button" onClick={restaurar} className="rounded-md px-2 py-1 text-[12.5px] font-medium text-brand-dark transition hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
            Restaurar padrão
          </button>
        )}
      </header>

      {/* periodo e escopo: 1 coluna no estreito; 2 (periodo | visao + contratos) e 3 (periodo | visao | contratos) conforme a largura da tela */}
      <div className="grid grid-cols-1 gap-x-8 gap-y-5 px-5 py-4 min-[1150px]:grid-cols-2 min-[1560px]:grid-cols-3">
        <Campo rotulo="Período" className={emContrato ? "col-span-full" : ""}>
          <div className={emContrato ? "flex flex-wrap items-center gap-3" : ""}>
            <div className={emContrato ? "w-[24rem] max-w-full" : ""}>
              <div className="flex h-[38px] items-center rounded-lg border border-gray-200 bg-white pl-3 transition focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20 hover:border-gray-300">
                <svg className="shrink-0 text-gray-400" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <rect x="3" y="4" width="18" height="18" rx="2" />
                  <path d="M16 2v4M8 2v4M3 10h18" />
                </svg>
                <SeletorMes valor={de} meses={meses} mesParcial={mesParcial} rotulo="Mês inicial" peso="flex-[8]" onMudar={(m) => p.onPeriodo(m, ate < m ? m : ate)} />
                <span aria-hidden className="shrink-0 px-1 text-[12px] text-gray-400">
                  até
                </span>
                <SeletorMes valor={ate} meses={meses} mesParcial={mesParcial} rotulo="Mês final" peso="flex-[13]" onMudar={(m) => p.onPeriodo(de > m ? m : de, m)} />
              </div>
            </div>
            <div className={emContrato ? "w-[24rem] max-w-full" : "mt-2"}>
              <Segmentado rotulo="Atalhos de período" opcoes={atalhos.map((a) => ({ id: a.id, rotulo: a.rotulo, dica: a.dica, ativo: a.de === de && a.ate === ate, aoEscolher: () => p.onPeriodo(a.de, a.ate) }))} />
            </div>
          </div>
        </Campo>

        {!emContrato && (
          <div className="flex min-w-0 flex-col gap-5 min-[1560px]:contents">
            <Campo rotulo="Visão">
              <Segmentado rotulo="Visão" opcoes={p.visoes.map((v) => ({ id: v.id, rotulo: v.rotulo, dica: v.ajuda, ativo: p.visao === v.id, aoEscolher: () => mudarUrl({ vis: v.id === "empresa" ? null : v.id }) }))} />
            </Campo>
            <div className="flex min-w-0 gap-3">
              <Campo rotulo="Contratos" className="flex-1">
                <FiltroContratos className="w-full [&>button]:w-full [&>button]:justify-between" />
              </Campo>
              {p.clientes.length > 1 && (
                <Campo rotulo="Cliente" className="flex-1">
                  <div className="relative">
                    <select value={p.cliente} onChange={(e) => mudarUrl({ cli: e.target.value || null })} aria-label="Filtrar por cliente" className={SELECT}>
                      <option value="">Todos os clientes</option>
                      {p.clientes.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <Seta />
                  </div>
                </Campo>
              )}
            </div>
          </div>
        )}
      </div>

      {/* criterios de calculo */}
      <div className="border-t border-gray-100 px-5 pb-5 pt-4">
        <p className="mb-3 text-[12.5px] font-semibold text-gray-800">Critérios de cálculo</p>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-x-6 gap-y-4">
          <Campo rotulo="Receita">
            <Segmentado
              rotulo="Receita"
              opcoes={[
                { id: "liquida", rotulo: "Líquida (após retenções)", dica: "Resultado sobre a receita depois das retenções (como o Rito de Gestão)", ativo: p.liquida, aoEscolher: () => mudarUrl({ rec: null }) },
                { id: "bruta", rotulo: "Bruta", dica: "Resultado sobre a receita bruta, sem tirar as retenções", ativo: !p.liquida, aoEscolher: () => mudarUrl({ rec: "bruta" }) },
              ]}
            />
          </Campo>

          <Campo rotulo="Custos">
            <Segmentado
              rotulo="Custos"
              opcoes={[
                { id: "todos", rotulo: "Todos", ativo: p.tipo === "todos", aoEscolher: () => mudarUrl({ tipo: null }) },
                { id: "proprio", rotulo: "Próprios", ativo: p.tipo === "proprio", aoEscolher: () => mudarUrl({ tipo: "proprio" }) },
                { id: "reembolsavel", rotulo: "Reembolsáveis", dica: "Contas de reembolsável: o cliente repõe por nota de débito", ativo: p.tipo === "reembolsavel", aoEscolher: () => mudarUrl({ tipo: "reembolsavel" }) },
              ]}
            />
          </Campo>

          {p.temCompetencia && (
            <Campo rotulo="Custo por">
              <Segmentado
                rotulo="Custo por"
                opcoes={[
                  { id: "pagamento", rotulo: "Data de pagamento", ativo: p.base === "pagamento", aoEscolher: () => mudarUrl({ base: null }) },
                  { id: "competencia", rotulo: "Competência", ativo: p.base === "competencia", aoEscolher: () => mudarUrl({ base: "competencia" }) },
                ]}
              />
            </Campo>
          )}

          {p.podePessoal && (
            <Campo rotulo="Pessoal">
              <Segmentado
                rotulo="Pessoal"
                opcoes={[
                  { id: "incluir", rotulo: "Incluir", ativo: p.comPessoal, aoEscolher: () => mudarUrl({ pes: null }) },
                  { id: "antes", rotulo: "Antes do pessoal", ativo: !p.comPessoal, aoEscolher: () => mudarUrl({ pes: "0" }) },
                ]}
              />
            </Campo>
          )}

          {p.mostrarImpostos && (
            <Campo rotulo="Impostos da empresa">
              <Segmentado
                rotulo="Impostos da empresa"
                opcoes={[
                  { id: "contratos", rotulo: "Nos contratos", dica: "PIS e COFINS divididos entre os contratos pela receita bruta de cada mês; os demais impostos vão para o ADM Financeiro", ativo: p.impNosContratos, aoEscolher: () => mudarUrl({ imp: null }) },
                  { id: "lancados", rotulo: "Onde foram lançados", dica: "Cada imposto fica no centro de custo em que foi lançado no Senior", ativo: !p.impNosContratos, aoEscolher: () => mudarUrl({ imp: "0" }) },
                ]}
              />
            </Campo>
          )}

          {p.mostrarRateioAdm && (
            <Campo rotulo="Rateio ADM">
              <Segmentado
                rotulo="Rateio ADM"
                opcoes={[
                  { id: "com", rotulo: "Com rateio ADM", dica: "O custo de pessoal dos núcleos ADM é dividido entre os contratos (60% pelas pessoas, 40% pelo faturamento)", ativo: p.rateioAdmNos, aoEscolher: () => mudarUrl({ rad: null }) },
                  { id: "sem", rotulo: "Sem rateio ADM", dica: "O custo de pessoal fica nos núcleos ADM, onde as pessoas estão lançadas", ativo: !p.rateioAdmNos, aoEscolher: () => mudarUrl({ rad: "0" }) },
                ]}
              />
            </Campo>
          )}

          {p.mostrarJuntar && (
            <Campo rotulo="210 + 230">
              <Segmentado
                rotulo="210 + 230"
                opcoes={[
                  { id: "juntos", rotulo: "Juntos", dica: "O custo do 3687 está no 210 e a receita do 3687 está no 230: juntos mostram o resultado real", ativo: p.juntar, aoEscolher: () => mudarUrl({ junto: null }) },
                  { id: "separados", rotulo: "Separados", ativo: !p.juntar, aoEscolher: () => mudarUrl({ junto: "0" }) },
                ]}
              />
            </Campo>
          )}
        </div>
      </div>
    </section>
  );
}
