"use client";

// Aba "Controle" de Despesas recorrentes: cadastro (a partir das sugestoes do Senior ou do zero) e os meses de cada
// despesa com a PRV do fluxo de caixa e o documento do mes (clique no mes). Gerar previsoes ESCREVE no Senior (rota [id]/previsoes).

import { useCallback, useEffect, useState } from "react";
import MesRecorrente, { type CicloMes } from "./MesRecorrente";

type Rateio = { codCcu: string; ctaFin: string; numPrj: string; codFpj: string; perc: number };
type Ciclo = CicloMes;
type Despesa = {
  id: string; descricao: string; codFil: string; codFor: string; fornecedorNome: string | null; cnpj: string | null; serie: string; serieSenior: string | null;
  valorEstimado: number; regraTipo: "DIA" | "UTIL"; regraNum: number; periodicidade: number; mesInicio: string; diasAvisoNf: number;
  responsavelEmail: string | null; rateio: Rateio[]; ativa: boolean; ciclos: Ciclo[];
  codSer: string | null; tnsSer: string | null; uniMed: string | null; codCpg: string | null; codFpg: string | null;
};
type Sugestao = Omit<Despesa, "id" | "descricao" | "ativa" | "ciclos" | "diasAvisoNf" | "responsavelEmail" | "codSer" | "tnsSer" | "uniMed" | "codCpg" | "codFpg"> & { qtdPrv: number; variosNoMes: boolean };
type Form = Omit<Despesa, "id" | "ativa" | "ciclos"> & { id?: string };

const moeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const data = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const nomeMes = (m: string) => `${m.slice(5)}/${m.slice(2, 4)}`;
const regraTxt = (d: { regraTipo: string; regraNum: number }) => (d.regraTipo === "DIA" ? `dia ${d.regraNum}` : `${d.regraNum}º dia útil`);
const PERIODOS: Record<number, string> = { 1: "Mensal", 2: "Bimestral", 3: "Trimestral", 6: "Semestral", 12: "Anual" };
const somaMeses = (mes: string, n: number) => {
  const d = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
const vazio = (mes: string): Form => ({
  descricao: "", codFil: "1", codFor: "", fornecedorNome: "", cnpj: "", serie: "", serieSenior: null, valorEstimado: 0,
  regraTipo: "DIA", regraNum: 10, periodicidade: 1, mesInicio: mes, diasAvisoNf: 5, responsavelEmail: "", rateio: [{ codCcu: "", ctaFin: "", numPrj: "1", codFpj: "1", perc: 100 }],
  codSer: null, tnsSer: null, uniMed: "UN", codCpg: null, codFpg: null,
});

async function chamar(url: string, init?: RequestInit) {
  const r = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Erro ${r.status}`);
  return d;
}

export default function ControleRecorrentes() {
  const [despesas, setDespesas] = useState<Despesa[]>([]);
  const [hoje, setHoje] = useState("");
  const [podeEditar, setPodeEditar] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [sugestoes, setSugestoes] = useState<Sugestao[] | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [aberto, setAberto] = useState<{ despesaId: string; cicloId: string } | null>(null);

  const carregar = useCallback(() => {
    setCarregando(true);
    chamar("/api/financeiro/despesas-recorrentes/controle")
      .then((d) => { setDespesas(d.despesas); setHoje(d.hoje); setPodeEditar(d.podeEditar); })
      .catch((e) => setErro(e.message))
      .finally(() => setCarregando(false));
  }, []);
  useEffect(carregar, [carregar]);

  const mes = hoje.slice(0, 7);
  const meses = mes ? Array.from({ length: 15 }, (_, i) => somaMeses(mes, i - 3)) : [];

  async function verSugestoes() {
    setOcupado("sugestoes"); setErro(null);
    try { setSugestoes((await chamar("/api/financeiro/despesas-recorrentes/controle/sugestoes")).sugestoes); }
    catch (e) { setErro((e as Error).message); }
    finally { setOcupado(null); }
  }

  async function salvar() {
    if (!form) return;
    setOcupado("salvar"); setErro(null);
    try {
      const { id, ...corpo } = form;
      await chamar(`/api/financeiro/despesas-recorrentes/controle${id ? `/${id}` : ""}`, { method: id ? "PATCH" : "POST", body: JSON.stringify(corpo) });
      if (!id && sugestoes) setSugestoes(sugestoes.filter((s) => !(s.codFor === form.codFor && s.serieSenior === form.serieSenior)));
      setForm(null); setAviso("Cadastro salvo. Nada foi gravado no Senior ainda."); carregar();
    } catch (e) { setErro((e as Error).message); }
    finally { setOcupado(null); }
  }

  async function copiarUltimaOc() {
    if (!form?.codFor) return setErro("Informe o fornecedor antes.");
    setOcupado("modelo"); setErro(null);
    try {
      const m = await chamar(`/api/financeiro/despesas-recorrentes/controle/oc-modelo?codFor=${encodeURIComponent(form.codFor)}`);
      setForm((f) => (f ? { ...f, codSer: m.codSer, tnsSer: m.tnsSer, uniMed: m.uniMed || "UN", codCpg: m.codCpg, codFpg: m.codFpg } : f));
      setAviso(`Copiado da OC ${m.numOcp}: serviço ${m.codSer} (${m.complemento}), transação ${m.tnsSer}, condição ${m.codCpg}, forma ${m.codFpg}.`);
    } catch (e) { setErro((e as Error).message); }
    finally { setOcupado(null); }
  }

  async function ativar(d: Despesa) {
    setOcupado(d.id); setErro(null);
    try { await chamar(`/api/financeiro/despesas-recorrentes/controle/${d.id}`, { method: "PATCH", body: JSON.stringify({ ativa: !d.ativa }) }); carregar(); }
    catch (e) { setErro((e as Error).message); }
    finally { setOcupado(null); }
  }

  async function gerar(d: Despesa) {
    const ate = somaMeses(mes, 11);
    if (!confirm(`Gravar no Senior as previsões (PRV) de "${d.descricao}" de ${nomeMes(mes)} a ${nomeMes(ate)}?\n\nAs PRV que já existem são aproveitadas; só os meses sem previsão ganham título novo de ${moeda(d.valorEstimado)}.`)) return;
    setOcupado(d.id); setErro(null); setAviso(null);
    try {
      const r = await chamar(`/api/financeiro/despesas-recorrentes/controle/${d.id}/previsoes`, { method: "POST", body: JSON.stringify({ ate }) });
      setAviso([`${d.descricao}: ${r.adotadas} PRV aproveitada(s), ${r.criadas.length} criada(s) no Senior.`, ...r.avisos, ...r.erros].join("\n"));
      carregar();
    } catch (e) { setErro((e as Error).message); }
    finally { setOcupado(null); }
  }

  async function buscarDocumentos() {
    setOcupado("documentos"); setErro(null); setAviso(null);
    try {
      const r = await chamar("/api/financeiro/despesas-recorrentes/controle/documentos", { method: "POST" });
      setAviso([
        `Busca de documentos: ${r.verificados} mês(es) conferido(s), ${r.vinculados} vinculado(s) automaticamente, ${r.aEscolher} com documento para escolher, ${r.avisados} aviso(s) enviado(s).`,
        ...(r.semAviso.length ? [`Sem responsável para avisar: ${r.semAviso.join(", ")}.`] : []),
        ...r.avisos,
      ].join("\n"));
      carregar();
    } catch (e) { setErro((e as Error).message); }
    finally { setOcupado(null); }
  }

  const campo = (rotulo: string, el: React.ReactNode, largura = "w-40") => (
    <label className={`flex flex-col gap-0.5 text-[11px] text-gray-500 ${largura}`}>{rotulo}{el}</label>
  );
  const inp = "rounded-lg border border-gray-200 px-2 py-1 text-sm text-gray-800";
  const set = (p: Partial<Form>) => setForm((f) => (f ? { ...f, ...p } : f));
  const somaRateio = form?.rateio.reduce((s, r) => s + Number(r.perc || 0), 0) ?? 0;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-gray-100 bg-white p-3.5 shadow-sm">
        <p className="mr-auto max-w-3xl text-sm text-gray-500">
          Cadastro das despesas recorrentes. A previsão de cada mês vai para o Senior como título <strong>PRV</strong> e alimenta o fluxo de caixa.
          Clique no mês para ver o documento (NF, fatura, boleto) e criar a OC para aprovação.
        </p>
        {podeEditar && (
          <>
            <button onClick={buscarDocumentos} disabled={ocupado !== null} className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm hover:bg-gray-50 disabled:opacity-50">
              {ocupado === "documentos" ? "Buscando…" : "Buscar documentos agora"}
            </button>
            <button onClick={verSugestoes} disabled={ocupado !== null} className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm hover:bg-gray-50 disabled:opacity-50">
              {ocupado === "sugestoes" ? "Lendo o Senior…" : "Sugestões do Senior"}
            </button>
            <button onClick={() => setForm(vazio(mes))} className="rounded-lg bg-brand px-3 py-1.5 text-sm text-white hover:opacity-90">Nova despesa</button>
          </>
        )}
      </div>

      {erro && <p className="mb-3 whitespace-pre-line rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
      {aviso && <p className="mb-3 whitespace-pre-line rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{aviso}</p>}

      {sugestoes && (
        <div className="mb-4 rounded-xl border border-amber-100 bg-amber-50/40 p-3">
          <div className="mb-2 flex items-center text-sm font-medium text-gray-700">
            {sugestoes.length} série(s) de PRV no Senior ainda sem cadastro (PRV de OC ficam de fora)
            <button onClick={() => setSugestoes(null)} className="ml-auto text-xs text-gray-400 hover:text-gray-600">fechar</button>
          </div>
          <table className="w-full text-left text-sm">
            <thead className="text-[11px] uppercase text-gray-400"><tr><th className="py-1">Fornecedor</th><th>Série no Senior</th><th>PRV</th><th>Último valor</th><th>Vencimento</th><th>Periodicidade</th><th /></tr></thead>
            <tbody>
              {sugestoes.map((s) => (
                <tr key={`${s.codFor}|${s.serieSenior}`} className="border-t border-amber-100">
                  <td className="py-1">{s.fornecedorNome || s.codFor} <span className="text-[11px] text-gray-400">{s.codFor}</span></td>
                  <td>{s.serieSenior}{s.variosNoMes && <span className="ml-1 text-[11px] text-amber-700" title="Há mais de uma PRV no mesmo mês: talvez sejam várias despesas com o mesmo nome.">vários no mês</span>}</td>
                  <td>{s.qtdPrv}</td>
                  <td className="tabular-nums">{moeda(s.valorEstimado)}</td>
                  <td>{regraTxt(s)}</td>
                  <td>{PERIODOS[s.periodicidade]}</td>
                  <td className="text-right">
                    <button
                      onClick={() => setForm({ ...vazio(mes), ...s, descricao: s.serieSenior ?? "", fornecedorNome: s.fornecedorNome, rateio: s.rateio.length ? s.rateio : vazio(mes).rateio })}
                      className="rounded-lg border border-gray-200 bg-white px-2 py-0.5 text-xs hover:bg-gray-50"
                    >Revisar e cadastrar</button>
                  </td>
                </tr>
              ))}
              {sugestoes.length === 0 && <tr><td colSpan={7} className="py-3 text-center text-gray-400">Nenhuma série nova.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {form && (
        <div className="mb-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold">{form.id ? "Alterar despesa" : "Nova despesa"}</h2>
          <div className="flex flex-wrap gap-3">
            {campo("Descrição", <input className={inp} value={form.descricao} onChange={(e) => set({ descricao: e.target.value })} />, "w-72")}
            {campo("Filial", <input className={inp} value={form.codFil} onChange={(e) => set({ codFil: e.target.value })} />, "w-16")}
            {campo("Fornecedor (código Senior)", <input className={inp} value={form.codFor} onChange={(e) => set({ codFor: e.target.value })} />, "w-44")}
            {campo("Nome do fornecedor", <input className={inp} value={form.fornecedorNome ?? ""} onChange={(e) => set({ fornecedorNome: e.target.value })} />, "w-64")}
            {campo("CNPJ (busca da NF)", <input className={inp} value={form.cnpj ?? ""} onChange={(e) => set({ cnpj: e.target.value })} />)}
            {campo("Série das PRV novas", <input className={inp} value={form.serie} disabled={!!form.id} maxLength={9} onChange={(e) => set({ serie: e.target.value.toUpperCase() })} title="Até 9 letras/números. O título fica SERIE + AAAAMM. Não muda depois de cadastrada." />, "w-36")}
            {campo("Série antiga no Senior", <input className={inp} value={form.serieSenior ?? ""} onChange={(e) => set({ serieSenior: e.target.value.toUpperCase() || null })} title="Nome-base das PRV que já existem (ex.: CEMIG para CEMIG_01). Elas são aproveitadas, não recriadas." />)}
            {campo("Valor estimado", <input type="number" step="0.01" className={inp} value={form.valorEstimado || ""} onChange={(e) => set({ valorEstimado: Number(e.target.value) })} />, "w-32")}
            {campo("Vencimento", (
              <div className="flex gap-1">
                <select className={inp} value={form.regraTipo} onChange={(e) => set({ regraTipo: e.target.value as Form["regraTipo"] })}>
                  <option value="DIA">Dia do mês</option><option value="UTIL">Dia útil nº</option>
                </select>
                <input type="number" className={`${inp} w-14`} value={form.regraNum} onChange={(e) => set({ regraNum: Number(e.target.value) })} />
              </div>
            ), "w-52")}
            {campo("Periodicidade", (
              <select className={inp} value={form.periodicidade} onChange={(e) => set({ periodicidade: Number(e.target.value) })}>
                {Object.entries(PERIODOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            ), "w-32")}
            {campo("1ª ocorrência", <input type="month" className={inp} value={form.mesInicio} onChange={(e) => set({ mesInicio: e.target.value })} />)}
            {campo("Avisar NF (dias antes)", <input type="number" className={inp} value={form.diasAvisoNf} onChange={(e) => set({ diasAvisoNf: Number(e.target.value) })} />, "w-36")}
            {campo("Responsável (e-mail)", <input type="email" className={inp} value={form.responsavelEmail ?? ""} onChange={(e) => set({ responsavelEmail: e.target.value })} />, "w-64")}
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <div className="w-full text-[11px] text-gray-500">OC do mês (item de serviço; produto o Senior recusa pela porta)</div>
            {campo("Serviço", <input className={inp} value={form.codSer ?? ""} onChange={(e) => set({ codSer: e.target.value })} />, "w-28")}
            {campo("Transação", <input className={inp} value={form.tnsSer ?? ""} onChange={(e) => set({ tnsSer: e.target.value })} />, "w-24")}
            {campo("Unidade", <input className={inp} value={form.uniMed ?? ""} onChange={(e) => set({ uniMed: e.target.value })} />, "w-20")}
            {campo("Cond. pagamento", <input className={inp} value={form.codCpg ?? ""} onChange={(e) => set({ codCpg: e.target.value })} />, "w-32")}
            {campo("Forma pagamento", <input className={inp} value={form.codFpg ?? ""} onChange={(e) => set({ codFpg: e.target.value })} />, "w-32")}
            <button onClick={copiarUltimaOc} disabled={ocupado !== null} className="rounded-lg border border-gray-200 px-2 py-1 text-xs hover:bg-gray-50 disabled:opacity-50">{ocupado === "modelo" ? "Lendo…" : "Copiar da última OC do fornecedor"}</button>
          </div>
          <div className="mt-3">
            <div className="mb-1 text-[11px] text-gray-500">Rateio (obrigatório no Senior) · soma {somaRateio.toLocaleString("pt-BR")}%</div>
            {form.rateio.map((r, i) => (
              <div key={i} className="mb-1 flex gap-1">
                {(["codCcu", "ctaFin", "numPrj", "codFpj"] as const).map((k) => (
                  <input key={k} className={`${inp} w-28`} placeholder={{ codCcu: "Centro de custo", ctaFin: "Conta financeira", numPrj: "Projeto", codFpj: "Fase" }[k]} value={r[k]}
                    onChange={(e) => set({ rateio: form.rateio.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)) })} />
                ))}
                <input type="number" className={`${inp} w-20`} placeholder="%" value={r.perc} onChange={(e) => set({ rateio: form.rateio.map((x, j) => (j === i ? { ...x, perc: Number(e.target.value) } : x)) })} />
                {form.rateio.length > 1 && <button onClick={() => set({ rateio: form.rateio.filter((_, j) => j !== i) })} className="px-2 text-xs text-red-600">remover</button>}
              </div>
            ))}
            <button onClick={() => set({ rateio: [...form.rateio, { codCcu: "", ctaFin: "", numPrj: "1", codFpj: "1", perc: 0 }] })} className="text-xs text-brand">+ linha de rateio</button>
          </div>
          <div className="mt-3 flex gap-2">
            <button onClick={salvar} disabled={ocupado !== null} className="rounded-lg bg-brand px-3 py-1.5 text-sm text-white disabled:opacity-50">{ocupado === "salvar" ? "Salvando…" : "Salvar cadastro"}</button>
            <button onClick={() => setForm(null)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm">Cancelar</button>
          </div>
        </div>
      )}

      {(() => {
        const d = aberto && despesas.find((x) => x.id === aberto.despesaId);
        const c = d && d.ciclos.find((x) => x.id === aberto!.cicloId);
        return d && c ? <MesRecorrente key={c.id} titulo={d.descricao} ciclo={c} podeEditar={podeEditar} aoMudar={carregar} fechar={() => setAberto(null)} /> : null;
      })()}

      {carregando && <p className="py-8 text-center text-sm text-gray-400">Carregando…</p>}
      {!carregando && (
        <div className="overflow-x-auto rounded-xl border border-gray-100 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-400">
              <tr>
                <th className="px-3 py-2">Despesa</th><th className="px-3 py-2">Estimado</th><th className="px-3 py-2">Vencimento</th>
                {meses.map((m) => <th key={m} className={`px-2 py-2 text-right ${m === mes ? "text-brand" : ""}`}>{nomeMes(m)}</th>)}
                {podeEditar && <th className="px-3 py-2" />}
              </tr>
            </thead>
            <tbody>
              {despesas.map((d, i) => {
                const porMes = new Map(d.ciclos.map((c) => [c.competencia, c]));
                return (
                  <tr key={d.id} className={`${i % 2 ? "bg-gray-50/60" : ""} ${d.ativa ? "" : "opacity-50"}`}>
                    <td className="max-w-[240px] px-3 py-1.5">
                      <div className="truncate font-medium text-gray-800" title={d.descricao}>{d.descricao}</div>
                      <div className="truncate text-[11px] text-gray-400">{d.fornecedorNome || d.codFor} · série {d.serie}{d.ativa ? "" : " · desativada"}</div>
                    </td>
                    <td className="px-3 py-1.5 tabular-nums">{moeda(d.valorEstimado)}</td>
                    <td className="px-3 py-1.5 text-gray-600">{regraTxt(d)} · {PERIODOS[d.periodicidade]}</td>
                    {meses.map((m) => {
                      const c = porMes.get(m);
                      const atrasado = !!c && !c.docFonte && !!c.prvVencimento && hoje >= new Date(Date.parse(c.prvVencimento) - d.diasAvisoNf * 86_400_000).toISOString().slice(0, 10);
                      return (
                        <td key={m} className={`px-2 py-1.5 text-right text-[11px] tabular-nums ${m === mes ? "bg-brand/5" : ""}`}
                          title={c ? `${c.prvNumTit} · ${c.prvOrigem === "ADOTADA" ? "PRV que já existia no Senior" : "PRV criada pelo APPCNS"}${c.prvVencimento ? ` · vence ${data(c.prvVencimento)}` : ""}${c.observacao ? `\n${c.observacao}` : ""}` : undefined}>
                          {c ? (
                            <button onClick={() => setAberto({ despesaId: d.id, cicloId: c.id })}
                              className={`rounded px-1 hover:bg-gray-100 ${c.status === "GERANDO" ? "text-amber-700" : c.docFonte ? "text-emerald-700" : c.candidatos.length ? "text-amber-700" : atrasado ? "text-red-700" : c.prvOrigem === "ADOTADA" ? "text-gray-500" : "text-gray-800"}`}>
                              {c.docFonte ? "✓ " : ""}{c.docValor != null ? moeda(c.docValor) : c.prvValor != null ? moeda(c.prvValor) : "—"}{c.status === "GERANDO" && " ?"}
                              {c.status === "OC_CRIADA" && <span className="block text-[10px]">OC {c.ocNumero}</span>}
                              {c.status === "OC_GERANDO" && <span className="block text-[10px] text-amber-700">OC sem confirmação</span>}
                              {!c.docFonte && c.candidatos.length > 0 && <span className="block text-[10px]">escolher NF</span>}
                              {!c.docFonte && !c.candidatos.length && atrasado && <span className="block text-[10px]">sem documento</span>}
                            </button>
                          ) : <span className="text-gray-300">—</span>}
                        </td>
                      );
                    })}
                    {podeEditar && (
                      <td className="whitespace-nowrap px-3 py-1.5 text-right text-xs">
                        {d.ativa && <button onClick={() => gerar(d)} disabled={ocupado !== null} className="mr-2 rounded-lg border border-gray-200 px-2 py-0.5 hover:bg-gray-50 disabled:opacity-50">{ocupado === d.id ? "Gravando…" : "Gerar PRV 12 meses"}</button>}
                        <button onClick={() => setForm({ ...d })} className="mr-2 text-brand">alterar</button>
                        <button onClick={() => ativar(d)} disabled={ocupado !== null} className="text-gray-500">{d.ativa ? "desativar" : "reativar"}</button>
                      </td>
                    )}
                  </tr>
                );
              })}
              {despesas.length === 0 && <tr><td colSpan={meses.length + 4} className="px-3 py-6 text-center text-gray-400">Nenhuma despesa cadastrada. Comece pelas sugestões do Senior.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-[11px] text-gray-400">
        Cinza = PRV que já existia no Senior e foi aproveitada; preto = PRV criada aqui; “?” = gravação sem confirmação (confira no Senior);
        verde ✓ = documento do mês recebido (mostra o valor dele); “OC” = OC criada; laranja = há NF para escolher; vermelho = sem documento perto do vencimento. Clique no mês para ver, escolher ou enviar o documento.
        Dia útil considera sábado e domingo, não feriados.
      </p>
    </div>
  );
}
