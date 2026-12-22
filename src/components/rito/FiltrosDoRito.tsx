"use client";

// Rito de Gestao: a barra de filtros, no MESMO desenho da do Resultado Operacional (cartao "Filtros" com o selo "N filtros alterados" e "Restaurar padrao", periodo e escopo em cima, criterios de
// calculo em grade embaixo, um controle segmentado por criterio) e com os mesmos nomes na URL (vis, cli, rec, tipo, base, pes, imp, rad, junto), entao o mesmo endereco vale nas duas telas.
// O periodo e' do Rito: ano e mes de referencia (o acumulado vai de janeiro ate ele). O criterio "Custo por" (data de pagamento ou competencia) vem primeiro e em destaque.

import type { ReactNode } from "react";
import FiltroContratos from "@/components/FiltroContratos";
import { mesLongo } from "@/lib/custos/formato";
import { PARAMETROS_DE_CALCULO, type AreaDoFiltro, type FiltrosDoRito } from "@/lib/rito/filtros";

type Opcao = { id: string; rotulo: string; dica?: string; ativo: boolean; desabilitado?: boolean; aoEscolher: () => void };
type Atalho = { id: string; rotulo: string; dica: string; ano: number; mes: number };

export type PropsFiltrosDoRito = {
  /** "completo" = visao, contratos e cliente (resultado geral e por contrato); "contratos" = so' o filtro de contratos (custo ADM e carteira). */
  escopo: "completo" | "contratos";
  /** Mostra os criterios de calculo (as abas financeiras); a carteira so' tem periodo e contratos. */
  criterios: boolean;
  ano: number;
  anos: number[];
  /** Mes de referencia, de 0 (janeiro) a 11. */
  mesRef: number;
  mesesDoAno: string[];
  temDado: boolean[];
  mesParcial: string;
  padraoAno: number;
  padraoMes: number;
  onPeriodo: (ano: number, mes: number) => void;
  area: AreaDoFiltro;
  clientes: string[];
  cliente: string;
  filtros: FiltrosDoRito;
  temCompetencia: boolean;
  podePessoal: boolean;
  mostrarImpostos: boolean;
  mostrarRateioAdm: boolean;
  mostrarJuntar: boolean;
  alterados: string[];
  mudarUrl: (parcial: Record<string, string | null>) => void;
  /** Os filtros vieram da ultima visita (o Rito guarda os filtros enquanto a aba do navegador esta aberta). */
  restaurados?: boolean;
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

function Campo({ rotulo, children, className = "" }: { rotulo: string; children: ReactNode; className?: string }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <span className={ROTULO_CAMPO}>{rotulo}</span>
      {children}
    </div>
  );
}

// Controle segmentado: todas as opcoes lado a lado numa pista cinza, a escolhida em destaque (38 px de altura, igual aos campos)
function Segmentado({ rotulo, opcoes }: { rotulo: string; opcoes: Opcao[] }) {
  return (
    <div role="group" aria-label={rotulo} className="flex w-full flex-wrap gap-0.5 rounded-[10px] bg-gray-100 p-[3px]">
      {opcoes.map((o) => (
        <button
          key={o.id}
          type="button"
          title={o.dica}
          aria-pressed={o.ativo}
          disabled={o.desabilitado}
          onClick={o.aoEscolher}
          className={`h-8 flex-auto whitespace-nowrap rounded-[7px] px-2.5 text-center text-[13px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:cursor-not-allowed disabled:opacity-40 ${o.ativo ? "bg-brand text-white shadow-sm" : "text-gray-600 hover:bg-white hover:text-gray-900 disabled:hover:bg-transparent disabled:hover:text-gray-600"}`}
        >
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}

function Seletor({ valor, rotulo, peso, onMudar, children }: { valor: string; rotulo: string; peso: string; onMudar: (v: string) => void; children: ReactNode }) {
  return (
    <div className={`relative min-w-0 ${peso}`}>
      <select value={valor} onChange={(e) => onMudar(e.target.value)} aria-label={rotulo} className="h-9 w-full cursor-pointer appearance-none truncate bg-transparent pl-2 pr-5 text-[13.5px] font-medium text-gray-800 focus:outline-none">
        {children}
      </select>
      <Seta />
    </div>
  );
}

const nomeDoMes = (chave: string): string => {
  const nome = mesLongo(chave).split(" de ")[0];
  return nome.charAt(0).toUpperCase() + nome.slice(1);
};

export default function FiltrosDoRito(p: PropsFiltrosDoRito) {
  const { ano, mesRef, mesesDoAno, temDado, mesParcial, mudarUrl, filtros } = p;

  const atalhos: Atalho[] = [{ id: "ultimo", rotulo: "Último mês fechado", dica: `${nomeDoMes(`${p.padraoAno}-${String(p.padraoMes + 1).padStart(2, "0")}`)} de ${p.padraoAno}`, ano: p.padraoAno, mes: p.padraoMes }];
  if (mesParcial && /^\d{4}-\d{2}$/.test(mesParcial) && Number(mesParcial.slice(0, 4)) >= p.anos[0]) {
    atalhos.push({ id: "andamento", rotulo: "Em andamento", dica: "O mês de hoje: custos e medição ainda estão sendo lançados", ano: Number(mesParcial.slice(0, 4)), mes: Number(mesParcial.slice(5, 7)) - 1 });
  }
  atalhos.push({ id: "ano", rotulo: "Ano todo", dica: "Acumulado de janeiro a dezembro", ano, mes: 11 });

  const restaurar = () => {
    const limpo: Record<string, string | null> = { ano: null, mes: null };
    for (const k of PARAMETROS_DE_CALCULO) limpo[k] = null;
    mudarUrl(limpo);
  };

  const regime = filtros.base;
  const captionRegime = !p.temCompetencia
    ? "A competência fica disponível quando o Senior trouxer o detalhe dos custos por mês de competência."
    : regime === "competencia"
      ? "A compra inteira entra no mês da nota fiscal (competência). Vale de 2026 em diante."
      : "Cada parcela entra no mês em que foi paga (data de pagamento).";

  return (
    <section aria-label="Filtros do Rito de Gestão" className="rounded-2xl border border-gray-100 bg-white shadow-soft">
      <header className="flex min-h-[44px] flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-t-2xl border-b border-gray-100 bg-gray-50/70 px-5 py-2">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-gray-800">
          <svg className="text-gray-500" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z" />
          </svg>
          Filtros
          {p.alterados.length > 0 && (
            <span title={p.alterados.join(" · ")} className="rounded-full bg-brand/10 px-2 py-0.5 text-[11.5px] font-semibold text-brand-dark">
              {p.alterados.length} {p.alterados.length === 1 ? "filtro alterado" : "filtros alterados"}
            </span>
          )}
          {p.restaurados && p.alterados.length > 0 && <span data-restaurados className="text-[12px] font-normal text-gray-500" title="O Rito guarda os filtros neste navegador enquanto a aba estiver aberta. “Restaurar padrão” apaga o que foi guardado.">da sua última visita</span>}
        </div>
        {p.alterados.length > 0 && (
          <button type="button" onClick={restaurar} className="rounded-md px-2 py-1 text-[12.5px] font-medium text-brand-dark transition hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
            Restaurar padrão
          </button>
        )}
      </header>

      <div className="grid grid-cols-1 gap-x-8 gap-y-5 px-5 py-4 min-[1150px]:grid-cols-2 min-[1560px]:grid-cols-3">
        <Campo rotulo="Período · mês de referência">
          <div className="flex h-[38px] items-center rounded-lg border border-gray-200 bg-white pl-3 transition focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20 hover:border-gray-300">
            <svg className="shrink-0 text-gray-400" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <path d="M16 2v4M8 2v4M3 10h18" />
            </svg>
            <Seletor valor={String(ano)} rotulo="Ano" peso="flex-[6]" onMudar={(v) => p.onPeriodo(Number(v), mesRef)}>
              {p.anos.map((a) => <option key={a} value={a}>{a}</option>)}
            </Seletor>
            <span aria-hidden className="shrink-0 px-1 text-[12px] text-gray-400">até</span>
            <Seletor valor={String(mesRef)} rotulo="Mês de referência" peso="flex-[13]" onMudar={(v) => p.onPeriodo(ano, Number(v))}>
              {mesesDoAno.map((m, i) => <option key={m} value={i}>{nomeDoMes(m)}{m === mesParcial ? " (em andamento)" : temDado[i] ? "" : " (sem dados)"}</option>)}
            </Seletor>
          </div>
          <div className="mt-2">
            <Segmentado rotulo="Atalhos de período" opcoes={atalhos.map((a) => ({ id: a.id, rotulo: a.rotulo, dica: a.dica, ativo: a.ano === ano && a.mes === mesRef, aoEscolher: () => p.onPeriodo(a.ano, a.mes) }))} />
          </div>
        </Campo>

        {p.escopo === "completo" ? (
          <div className="flex min-w-0 flex-col gap-5 min-[1560px]:contents">
            <Campo rotulo="Visão">
              <Segmentado
                rotulo="Visão"
                opcoes={([
                  { id: "todas", rotulo: "Empresa", ajuda: "Contratos e estrutura administrativa: mostra o custo ADM e o lucro" },
                  { id: "ENGENHARIA", rotulo: "Engenharia", ajuda: "Só os contratos da área de Engenharia" },
                  { id: "AMBIENTAL", rotulo: "Ambiental", ajuda: "Só os contratos da área Ambiental" },
                ] as const).map((v) => ({ id: v.id, rotulo: v.rotulo, dica: v.ajuda, ativo: p.area === v.id, aoEscolher: () => mudarUrl({ vis: v.id === "todas" ? null : v.id }) }))}
              />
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
                      {p.clientes.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <Seta />
                  </div>
                </Campo>
              )}
            </div>
          </div>
        ) : (
          <Campo rotulo="Contratos">
            <FiltroContratos className="w-full [&>button]:w-full [&>button]:justify-between" />
          </Campo>
        )}
      </div>

      {p.criterios && (
        <div className="border-t border-gray-100 px-5 pb-5 pt-4">
          <p className="mb-3 text-[12.5px] font-semibold text-gray-800">Critérios de cálculo</p>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-x-6 gap-y-4">
            <div className="min-w-0 rounded-xl border border-brand/25 bg-brand-light/40 p-3" data-criterio="custo-por">
              <span className={ROTULO_CAMPO}>Custo por</span>
              <Segmentado
                rotulo="Custo por"
                opcoes={[
                  { id: "pagamento", rotulo: "Data de pagamento", dica: "Cada parcela no mês em que foi paga (padrão)", ativo: regime === "pagamento", aoEscolher: () => mudarUrl({ base: null }) },
                  { id: "competencia", rotulo: "Competência", dica: p.temCompetencia ? "A compra inteira no mês da nota fiscal" : "Disponível depois da próxima atualização do Senior", ativo: regime === "competencia", desabilitado: !p.temCompetencia, aoEscolher: () => mudarUrl({ base: "competencia" }) },
                ]}
              />
              <p className="mt-1.5 text-[12px] leading-snug text-gray-600">{captionRegime}</p>
            </div>

            <Campo rotulo="Receita">
              <Segmentado
                rotulo="Receita"
                opcoes={[
                  { id: "liquida", rotulo: "Líquida (após retenções)", dica: "O faturamento já sai sem as retenções das notas", ativo: filtros.liquida, aoEscolher: () => mudarUrl({ rec: null }) },
                  { id: "bruta", rotulo: "Bruta", dica: "O faturamento é o total das notas e as retenções entram em Impostos; o resultado é o mesmo", ativo: !filtros.liquida, aoEscolher: () => mudarUrl({ rec: "bruta" }) },
                ]}
              />
              <p className="mt-1.5 text-[12px] leading-snug text-gray-600" data-legenda-receita>
                {filtros.liquida ? "O faturamento já sai sem as retenções das notas." : "O faturamento é o total das notas; as retenções entram em Impostos."} O resultado operacional e o lucro são os mesmos.
              </p>
            </Campo>

            <Campo rotulo="Custos">
              <Segmentado
                rotulo="Custos"
                opcoes={[
                  { id: "todos", rotulo: "Todos", ativo: filtros.tipo === "todos", aoEscolher: () => mudarUrl({ tipo: null }) },
                  { id: "proprio", rotulo: "Próprios", ativo: filtros.tipo === "proprio", aoEscolher: () => mudarUrl({ tipo: "proprio" }) },
                  { id: "reembolsavel", rotulo: "Reembolsáveis", dica: "Contas de reembolsável: o cliente repõe por nota de débito", ativo: filtros.tipo === "reembolsavel", aoEscolher: () => mudarUrl({ tipo: "reembolsavel" }) },
                ]}
              />
            </Campo>

            {p.podePessoal && (
              <Campo rotulo="Pessoal">
                <Segmentado
                  rotulo="Pessoal"
                  opcoes={[
                    { id: "incluir", rotulo: "Incluir", ativo: filtros.comPessoal, aoEscolher: () => mudarUrl({ pes: null }) },
                    { id: "antes", rotulo: "Antes do pessoal", ativo: !filtros.comPessoal, aoEscolher: () => mudarUrl({ pes: "0" }) },
                  ]}
                />
              </Campo>
            )}

            {p.mostrarImpostos && (
              <Campo rotulo="Impostos da empresa">
                <Segmentado
                  rotulo="Impostos da empresa"
                  opcoes={[
                    { id: "contratos", rotulo: "Nos contratos", dica: "PIS e COFINS divididos entre os contratos pela receita bruta de cada mês; os demais impostos vão para o ADM Financeiro", ativo: filtros.impNosContratos, aoEscolher: () => mudarUrl({ imp: null }) },
                    { id: "lancados", rotulo: "Onde foram lançados", dica: "Cada imposto fica no centro de custo em que foi lançado no Senior", ativo: !filtros.impNosContratos, aoEscolher: () => mudarUrl({ imp: "0" }) },
                  ]}
                />
              </Campo>
            )}

            {p.mostrarRateioAdm && (
              <Campo rotulo="Rateio ADM">
                <Segmentado
                  rotulo="Rateio ADM"
                  opcoes={[
                    { id: "com", rotulo: "Com rateio ADM", dica: "O custo de pessoal dos núcleos ADM é dividido entre os contratos (60% pelas pessoas, 40% pelo faturamento)", ativo: filtros.rateioAdmNos, aoEscolher: () => mudarUrl({ rad: null }) },
                    { id: "sem", rotulo: "Sem rateio ADM", dica: "O custo de pessoal fica nos núcleos ADM, onde as pessoas estão lançadas", ativo: !filtros.rateioAdmNos, aoEscolher: () => mudarUrl({ rad: "0" }) },
                  ]}
                />
              </Campo>
            )}

            {p.mostrarJuntar && (
              <Campo rotulo="210 + 230">
                <Segmentado
                  rotulo="210 + 230"
                  opcoes={[
                    { id: "juntos", rotulo: "Juntos", dica: "O custo do 3687 está no 210 e a receita do 3687 está no 230: juntos mostram o resultado real", ativo: filtros.juntar, aoEscolher: () => mudarUrl({ junto: null }) },
                    { id: "separados", rotulo: "Separados", ativo: !filtros.juntar, aoEscolher: () => mudarUrl({ junto: "0" }) },
                  ]}
                />
              </Campo>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
