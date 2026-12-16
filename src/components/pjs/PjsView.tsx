"use client";

// Aba PJs (so' o DP): os prestadores PJ por mes. Nome da pessoa, fornecedor, valor do mes e centro de custo; o custo cai no centro indicado e aparece em Custo de pessoal.
// O PJ nao vem do Senior (e' dado digitado e muda de mes a mes): aqui o DP inclui, corrige, remove e copia o mes anterior. Nao entra no Ao vivo nem no Custo por Centro de Custo.

import { useCallback, useEffect, useMemo, useState } from "react";
import { Cartao, Kpi } from "@/components/custos/ui";
import BotaoExcel from "@/components/BotaoExcel";
import { abaDeLinhas } from "@/lib/exportarExcel";
import { mesCurto, mesLongo, moeda, moedaSemSimbolo } from "@/lib/custos/formato";
import { lerValorPj, mesAnteriorPj, type LinhaPjTela } from "@/lib/pjs/pjs";
import { chavePessoa, type PessoaPjTela } from "@/lib/pjs/mesclar";

type Centro = { codccu: string; nome: string };
type Dados = { editar: boolean; centros: Centro[]; linhas: LinhaPjTela[]; pessoas?: PessoaPjTela[] };
type Form = { id: string | null; pessoa: string; fornecedor: string; centro: string; valor: string; referencia: string; semNota: boolean };
type FormPessoa = { nome: string; razaoSocial: string; codFors: string; ativo: boolean };
type Aviso = { tipo: "ok" | "erro"; texto: string };

const FORM_VAZIO: Form = { id: null, pessoa: "", fornecedor: "", centro: "", valor: "", referencia: "", semNota: false };
const FORM_PESSOA_VAZIO: FormPessoa = { nome: "", razaoSocial: "", codFors: "", ativo: true };
const mesAtual = () => new Date().toISOString().slice(0, 7);
const campo = "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-[14px] focus:border-brand focus:outline-none";
const rotuloCampo = "mb-1 block text-[11.5px] font-semibold uppercase tracking-wide text-gray-500";
const botaoPrimario = "rounded-lg bg-brand px-4 py-2 text-[13.5px] font-semibold text-white transition hover:opacity-90 disabled:opacity-50";
const botaoSecundario = "rounded-lg border border-gray-200 bg-white px-3.5 py-2 text-[13.5px] font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-50";

async function chamar(url: string, metodo: "POST" | "PATCH" | "DELETE", corpo?: unknown): Promise<{ ok: boolean; j: any }> {
  const r = await fetch(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, j };
}

export default function PjsView() {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [semAcesso, setSemAcesso] = useState(false);
  const [mes, setMes] = useState("");
  const [form, setForm] = useState<Form>(FORM_VAZIO);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [removendo, setRemovendo] = useState<string | null>(null);
  const [formPessoa, setFormPessoa] = useState<FormPessoa>(FORM_PESSOA_VAZIO);

  const carregar = useCallback(async () => {
    try {
      const r = await fetch("/api/pjs", { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (r.status === 403) return setSemAcesso(true);
      if (!r.ok) return setErro(j.error || "Não foi possível carregar os PJs.");
      setDados(j as Dados);
    } catch {
      setErro("Não foi possível carregar os PJs.");
    }
  }, []);
  useEffect(() => {
    carregar();
  }, [carregar]);

  const mesesComLinhas = useMemo(() => Array.from(new Set((dados?.linhas ?? []).map((l) => l.mes))).sort(), [dados]);
  useEffect(() => {
    if (dados && !mes) setMes(mesesComLinhas[mesesComLinhas.length - 1] ?? mesAtual());
  }, [dados, mes, mesesComLinhas]);

  const nomeCentro = useMemo(() => new Map((dados?.centros ?? []).map((c) => [c.codccu, c.nome])), [dados]);
  const nomeDe = useCallback((ccu: string) => nomeCentro.get(ccu) ?? `Centro de custo ${ccu}`, [nomeCentro]);
  // pessoas ligadas a um fornecedor do Senior (e' a ligacao que faz a nota sair de Custos no Resultado Operacional)
  const ligadas = useMemo(() => new Set((dados?.pessoas ?? []).filter((p) => p.ativo && p.codFors.length > 0).map((p) => chavePessoa(p.nome))), [dados]);
  const linhasDoMes = useMemo(
    () => (dados?.linhas ?? []).filter((l) => l.mes === mes).sort((a, b) => nomeDe(a.codccu).localeCompare(nomeDe(b.codccu), "pt-BR") || a.pessoa.localeCompare(b.pessoa, "pt-BR")),
    [dados, mes, nomeDe],
  );
  const porCentro = useMemo(() => {
    const m = new Map<string, { codccu: string; valor: number; pessoas: Set<string> }>();
    for (const l of linhasDoMes) {
      const c = m.get(l.codccu) ?? { codccu: l.codccu, valor: 0, pessoas: new Set<string>() };
      c.valor += l.valor;
      c.pessoas.add(l.pessoa.toLowerCase());
      m.set(l.codccu, c);
    }
    return Array.from(m.values()).sort((a, b) => b.valor - a.valor);
  }, [linhasDoMes]);

  if (semAcesso) return <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800">Você não tem acesso à aba PJs. Ela é liberada só para o DP, pessoa a pessoa.</div>;
  if (erro) return <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800">{erro}</div>;
  if (!dados || !mes) return <div className="space-y-4" aria-busy><div className="h-28 animate-pulse rounded-2xl bg-gray-200/70" /><div className="h-72 animate-pulse rounded-2xl bg-gray-200/70" /></div>;

  const editavel = dados.editar;
  const total = linhasDoMes.reduce((s, l) => s + l.valor, 0);
  const pessoas = new Set(linhasDoMes.map((l) => l.pessoa.toLowerCase())).size;
  const mesAnterior = mesAnteriorPj(mes);
  const podeCopiar = editavel && linhasDoMes.length === 0 && dados.linhas.some((l) => l.mes === mesAnterior);
  const pessoasDef = dados.pessoas ?? [];
  const nomesDasLinhas = Array.from(new Set(dados.linhas.map((l) => l.pessoa))).sort((a, b) => a.localeCompare(b, "pt-BR"));
  // quem tem lancamento neste mes, emite nota (nao e' "sem nota fiscal") e ainda nao esta ligado a um fornecedor do Senior
  const semLigacao = Array.from(new Map(linhasDoMes.filter((l) => !l.semNota && !ligadas.has(chavePessoa(l.pessoa))).map((l) => [chavePessoa(l.pessoa), l.pessoa] as [string, string])).values());

  const trocarMes = (m: string) => {
    setMes(m);
    setForm(FORM_VAZIO);
    setAviso(null);
    setRemovendo(null);
  };
  const corrigir = (l: LinhaPjTela) => {
    setForm({ id: l.id, pessoa: l.pessoa, fornecedor: l.fornecedor ?? "", centro: `${l.codccu} — ${nomeDe(l.codccu)}`, valor: String(l.valor).replace(".", ","), referencia: l.referencia ?? "", semNota: l.semNota });
    setAviso(null);
    setRemovendo(null);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const salvar = async () => {
    const codccu = form.centro.match(/^\s*(\d{1,9})/)?.[1] ?? "";
    const corpo = { mes, pessoa: form.pessoa, fornecedor: form.fornecedor, codccu, valor: lerValorPj(form.valor), referencia: form.referencia, semNota: form.semNota };
    setSalvando(true);
    setAviso(null);
    try {
      const { ok, j } = await chamar(form.id ? `/api/pjs/${form.id}` : "/api/pjs", form.id ? "PATCH" : "POST", corpo);
      if (!ok) return setAviso({ tipo: "erro", texto: j.error || "Não foi possível salvar." });
      setAviso({ tipo: "ok", texto: form.id ? "Lançamento corrigido." : "Lançamento incluído." });
      setForm(FORM_VAZIO);
      await carregar();
    } catch {
      setAviso({ tipo: "erro", texto: "Não foi possível salvar." });
    } finally {
      setSalvando(false);
    }
  };
  const remover = async (id: string) => {
    if (removendo !== id) return setRemovendo(id);
    setSalvando(true);
    setAviso(null);
    try {
      const { ok, j } = await chamar(`/api/pjs/${id}`, "DELETE");
      if (!ok) return setAviso({ tipo: "erro", texto: j.error || "Não foi possível remover." });
      setAviso({ tipo: "ok", texto: "Lançamento removido." });
      setRemovendo(null);
      if (form.id === id) setForm(FORM_VAZIO);
      await carregar();
    } catch {
      setAviso({ tipo: "erro", texto: "Não foi possível remover." });
    } finally {
      setSalvando(false);
    }
  };
  const copiar = async () => {
    setSalvando(true);
    setAviso(null);
    try {
      const { ok, j } = await chamar("/api/pjs/copiar", "POST", { de: mesAnterior, para: mes });
      if (!ok) return setAviso({ tipo: "erro", texto: j.error || "Não foi possível copiar." });
      setAviso({ tipo: "ok", texto: `${j.copiados} lançamentos copiados de ${mesLongo(mesAnterior)}. Confira os valores do mês e corrija o que mudou.` });
      await carregar();
    } catch {
      setAviso({ tipo: "erro", texto: "Não foi possível copiar." });
    } finally {
      setSalvando(false);
    }
  };

  const salvarPessoa = async () => {
    setSalvando(true);
    setAviso(null);
    try {
      const { ok, j } = await chamar("/api/pjs/pessoas", "POST", { nome: formPessoa.nome, razaoSocial: formPessoa.razaoSocial, codFors: formPessoa.codFors, ativo: formPessoa.ativo });
      if (!ok) return setAviso({ tipo: "erro", texto: j.error || "Não foi possível salvar a pessoa." });
      setAviso({ tipo: "ok", texto: "Pessoa salva." });
      setFormPessoa(FORM_PESSOA_VAZIO);
      await carregar();
    } catch {
      setAviso({ tipo: "erro", texto: "Não foi possível salvar a pessoa." });
    } finally {
      setSalvando(false);
    }
  };
  const corrigirPessoa = (p: PessoaPjTela) => {
    setFormPessoa({ nome: p.nome, razaoSocial: p.razaoSocial ?? "", codFors: p.codFors.join(", "), ativo: p.ativo });
    setAviso(null);
  };

  const gerarExcel = () => [
    abaDeLinhas(
      `PJs ${mes}`,
      [
        ["Pessoa", "Fornecedor", "Centro de custo", "CCU", "Referência", "Sem nota fiscal", "Valor"],
        ...linhasDoMes.map((l) => [l.pessoa, l.fornecedor ?? "", nomeDe(l.codccu), l.codccu, l.referencia ?? "", l.semNota ? "sim" : "", l.valor]),
        ["TOTAL", "", "", "", "", "", total],
      ],
      `Prestadores PJ · ${mesLongo(mes)} · cadastro do DP. Dado de remuneração: uso restrito.`,
      true,
    ),
  ];

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-gray-900">PJs · custo de pessoal dos prestadores</h1>
          <p className="mt-1 max-w-3xl text-[14px] text-gray-500">Nome da pessoa, fornecedor, valor do mês e centro de custo. O valor cai no centro de custo indicado e aparece em <b>Custo de pessoal</b>. Não entra no Ao vivo nem no Custo por Centro de Custo. No Resultado Operacional o custo conta uma vez só: aqui, em Pessoal; a nota da pessoa no Senior sai de Custos. Os dados são digitados pelo DP e podem mudar de um mês para o outro.</p>
        </div>
        <BotaoExcel arquivo={`pjs-${mes}`} gerar={gerarExcel} desabilitado={linhasDoMes.length === 0} />
      </header>

      <section className="flex flex-wrap items-end gap-x-6 gap-y-3 rounded-2xl border border-gray-100 bg-white px-5 py-4 shadow-soft" aria-label="Mês">
        <div>
          <label htmlFor="pj-mes" className={rotuloCampo}>Mês</label>
          <input id="pj-mes" type="month" value={mes} onChange={(e) => e.target.value && trocarMes(e.target.value)} className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[13.5px] focus:border-brand focus:outline-none" />
        </div>
        {mesesComLinhas.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {mesesComLinhas.map((m) => (
              <button key={m} type="button" onClick={() => trocarMes(m)} aria-pressed={m === mes} className={`rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition ${m === mes ? "border-brand bg-brand text-white" : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"}`}>{mesCurto(m)}</button>
            ))}
          </div>
        )}
        {podeCopiar && <button type="button" onClick={copiar} disabled={salvando} className={botaoSecundario}>Copiar os lançamentos de {mesLongo(mesAnterior)}</button>}
      </section>

      {aviso && <div role={aviso.tipo === "erro" ? "alert" : "status"} className={`rounded-xl border px-4 py-2.5 text-[13.5px] ${aviso.tipo === "erro" ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>{aviso.texto}</div>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Kpi rotulo={`Total de ${mesCurto(mes)}`} valor={moeda(total)} detalhe={`${linhasDoMes.length} ${linhasDoMes.length === 1 ? "lançamento" : "lançamentos"}`} destaque />
        <Kpi rotulo="Prestadores" valor={String(pessoas)} detalhe="pessoas com valor no mês" />
        <Kpi rotulo="Centros de custo" valor={String(porCentro.length)} detalhe="recebem custo de PJ no mês" />
      </div>

      {editavel && (
        <Cartao titulo={form.id ? "Corrigir lançamento" : `Novo lançamento em ${mesLongo(mes)}`} subtitulo="Pessoa, fornecedor, centro de custo e o valor do mês. O centro de custo escolhido recebe o custo.">
          <form onSubmit={(e) => { e.preventDefault(); salvar(); }} className="grid grid-cols-1 gap-3 md:grid-cols-6">
            <div className="md:col-span-2">
              <label htmlFor="pj-pessoa" className={rotuloCampo}>Pessoa</label>
              <input id="pj-pessoa" className={campo} value={form.pessoa} maxLength={120} onChange={(e) => setForm({ ...form, pessoa: e.target.value })} />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="pj-fornecedor" className={rotuloCampo}>Fornecedor (razão social)</label>
              <input id="pj-fornecedor" className={campo} value={form.fornecedor} maxLength={160} onChange={(e) => setForm({ ...form, fornecedor: e.target.value })} />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="pj-centro" className={rotuloCampo}>Centro de custo</label>
              <input id="pj-centro" className={campo} list="pj-centros" placeholder="código ou nome" value={form.centro} onChange={(e) => setForm({ ...form, centro: e.target.value })} />
              <datalist id="pj-centros">
                {dados.centros.map((c) => <option key={c.codccu} value={`${c.codccu} — ${c.nome}`} />)}
              </datalist>
            </div>
            <div>
              <label htmlFor="pj-valor" className={rotuloCampo}>Valor do mês (R$)</label>
              <input id="pj-valor" className={campo} inputMode="decimal" placeholder="0,00" value={form.valor} onChange={(e) => setForm({ ...form, valor: e.target.value })} />
            </div>
            <div className="md:col-span-3">
              <label htmlFor="pj-ref" className={rotuloCampo}>Referência</label>
              <input id="pj-ref" className={campo} placeholder="Mensalista, reajuste, desconto, distrato..." value={form.referencia} maxLength={200} onChange={(e) => setForm({ ...form, referencia: e.target.value })} />
            </div>
            <label className="flex items-end gap-2 pb-2 text-[13.5px] text-gray-700 md:col-span-2">
              <input type="checkbox" checked={form.semNota} onChange={(e) => setForm({ ...form, semNota: e.target.checked })} />
              Pago sem nota fiscal
            </label>
            <div className="flex items-end justify-end gap-2 md:col-span-6">
              {form.id && <button type="button" onClick={() => { setForm(FORM_VAZIO); setAviso(null); }} className={botaoSecundario}>Cancelar</button>}
              <button type="submit" disabled={salvando} className={botaoPrimario}>{salvando ? "Salvando..." : form.id ? "Salvar correção" : "Incluir lançamento"}</button>
            </div>
          </form>
        </Cartao>
      )}

      <Cartao titulo={`PJs de ${mesLongo(mes)}`} subtitulo="Confira com a planilha do DP: o total do mês é o “TOTAL GERAL DA FOLHA PJ”.">
        <div className="overflow-x-auto rounded-xl border border-gray-100">
          <table className="w-full min-w-[860px] text-[13px] tabular-nums">
            <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-3 py-2 text-left">Pessoa</th>
                <th className="px-3 py-2 text-left">Fornecedor</th>
                <th className="px-3 py-2 text-left">Centro de custo</th>
                <th className="px-3 py-2 text-left">Referência</th>
                <th className="px-3 py-2 text-right">Valor</th>
                {editavel && <th className="px-3 py-2 text-right">Ações</th>}
              </tr>
            </thead>
            <tbody>
              {linhasDoMes.length === 0 && (
                <tr><td colSpan={editavel ? 6 : 5} className="px-3 py-8 text-center text-sm text-gray-500">Nenhum lançamento em {mesLongo(mes)}.{podeCopiar ? " Use “Copiar os lançamentos” acima ou inclua um a um." : editavel ? " Inclua o primeiro no formulário acima." : ""}</td></tr>
              )}
              {linhasDoMes.map((l) => (
                <tr key={l.id} className={`border-t border-gray-100 ${form.id === l.id ? "bg-teal-50/60" : ""}`}>
                  <td className="px-3 py-2 font-medium text-gray-900">
                    {l.pessoa}
                    {!l.semNota && !ligadas.has(chavePessoa(l.pessoa)) && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-normal text-amber-800" title="Sem fornecedor do Senior ligado: a nota desta pessoa pode contar de novo no Resultado Operacional">sem fornecedor ligado</span>}
                  </td>
                  <td className="px-3 py-2 text-gray-600">{l.fornecedor ?? "–"}</td>
                  <td className="px-3 py-2 text-gray-700">{nomeDe(l.codccu)} <span className="text-[11px] text-gray-400">CCU {l.codccu}</span></td>
                  <td className="px-3 py-2 text-gray-600">
                    {l.referencia ?? "–"}
                    {l.semNota && <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-500">sem nota fiscal</span>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right text-gray-900" title={moeda(l.valor)}>{moedaSemSimbolo(l.valor)}</td>
                  {editavel && (
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      <button type="button" onClick={() => corrigir(l)} disabled={salvando} className="mr-3 text-[13px] font-medium text-brand hover:underline disabled:opacity-50">Corrigir</button>
                      <button type="button" onClick={() => remover(l.id)} disabled={salvando} className={`text-[13px] font-medium disabled:opacity-50 ${removendo === l.id ? "text-red-700" : "text-gray-500 hover:text-red-700"}`}>{removendo === l.id ? "Confirmar remoção" : "Remover"}</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            {linhasDoMes.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-gray-200 bg-gray-50/80 font-semibold text-gray-900">
                  <td className="px-3 py-2" colSpan={4}>Total de {mesLongo(mes)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right" title={moeda(total)}>{moedaSemSimbolo(total)}</td>
                  {editavel && <td />}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Cartao>

      {porCentro.length > 0 && (
        <Cartao titulo="Por centro de custo" subtitulo="Quanto cada centro de custo recebe de PJ neste mês (é o que aparece em Custo de pessoal).">
          <div className="overflow-x-auto rounded-xl border border-gray-100">
            <table className="w-full min-w-[520px] text-[13px] tabular-nums">
              <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
                <tr><th className="px-3 py-2 text-left">Centro de custo</th><th className="px-3 py-2 text-right">Pessoas</th><th className="px-3 py-2 text-right">Valor</th></tr>
              </thead>
              <tbody>
                {porCentro.map((c) => (
                  <tr key={c.codccu} className="border-t border-gray-100">
                    <td className="px-3 py-2 text-gray-900">{nomeDe(c.codccu)} <span className="text-[11px] text-gray-400">CCU {c.codccu}</span></td>
                    <td className="px-3 py-2 text-right text-gray-600">{c.pessoas.size}</td>
                    <td className="px-3 py-2 text-right text-gray-900" title={moeda(c.valor)}>{moedaSemSimbolo(c.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Cartao>
      )}

      <Cartao titulo="Pessoas e fornecedor no Senior" subtitulo="Liga cada prestador ao código do fornecedor dele no Senior (em geral o nome da empresa, não o da pessoa). Com a ligação, a nota dele sai de Custos no Resultado Operacional e o custo conta uma vez só, aqui em Pessoal.">
        {semLigacao.length > 0 && (
          <div role="status" className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-[13px] text-amber-900">
            {semLigacao.length === 1 ? "1 pessoa deste mês emite nota e ainda não tem fornecedor ligado" : `${semLigacao.length} pessoas deste mês emitem nota e ainda não têm fornecedor ligado`}: {semLigacao.join(", ")}. Enquanto não ligar, a nota {semLigacao.length === 1 ? "dela" : "delas"} no Senior continua em Custos e pode contar de novo no Resultado.
          </div>
        )}
        <div className="overflow-x-auto rounded-xl border border-gray-100">
          <table className="w-full min-w-[640px] text-[13px]">
            <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
              <tr>
                <th className="px-3 py-2 text-left">Pessoa</th>
                <th className="px-3 py-2 text-left">Razão social</th>
                <th className="px-3 py-2 text-left">Código no Senior</th>
                <th className="px-3 py-2 text-left">Situação</th>
                {editavel && <th className="px-3 py-2 text-right">Ações</th>}
              </tr>
            </thead>
            <tbody>
              {pessoasDef.length === 0 && (
                <tr><td colSpan={editavel ? 5 : 4} className="px-3 py-6 text-center text-sm text-gray-500">Nenhuma pessoa definida ainda.</td></tr>
              )}
              {pessoasDef.map((p) => (
                <tr key={p.id} className="border-t border-gray-100">
                  <td className="px-3 py-2 font-medium text-gray-900">{p.nome}</td>
                  <td className="px-3 py-2 text-gray-600">{p.razaoSocial ?? "–"}</td>
                  <td className="px-3 py-2 tabular-nums text-gray-700">{p.codFors.length > 0 ? p.codFors.join(", ") : "–"}</td>
                  <td className="px-3 py-2">
                    {!p.ativo ? <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-500">inativa</span> : p.codFors.length > 0 ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] text-emerald-800">ligada ao Senior</span> : <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] text-amber-800">sem fornecedor</span>}
                  </td>
                  {editavel && (
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      <button type="button" onClick={() => corrigirPessoa(p)} disabled={salvando} className="text-[13px] font-medium text-brand hover:underline disabled:opacity-50">Corrigir</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {editavel && (
          <form onSubmit={(e) => { e.preventDefault(); salvarPessoa(); }} className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-6">
            <div className="md:col-span-2">
              <label htmlFor="pj-pessoa-nome" className={rotuloCampo}>Pessoa</label>
              <input id="pj-pessoa-nome" className={campo} list="pj-nomes" value={formPessoa.nome} maxLength={120} onChange={(e) => setFormPessoa({ ...formPessoa, nome: e.target.value })} />
              <datalist id="pj-nomes">
                {nomesDasLinhas.map((n) => <option key={n} value={n} />)}
              </datalist>
            </div>
            <div className="md:col-span-2">
              <label htmlFor="pj-pessoa-razao" className={rotuloCampo}>Razão social (como está no Senior)</label>
              <input id="pj-pessoa-razao" className={campo} value={formPessoa.razaoSocial} maxLength={160} onChange={(e) => setFormPessoa({ ...formPessoa, razaoSocial: e.target.value })} />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="pj-pessoa-cod" className={rotuloCampo}>Código(s) do fornecedor no Senior</label>
              <input id="pj-pessoa-cod" className={campo} inputMode="numeric" placeholder="ex.: 625473 (mais de um: separe por vírgula)" value={formPessoa.codFors} onChange={(e) => setFormPessoa({ ...formPessoa, codFors: e.target.value })} />
            </div>
            <label className="flex items-end gap-2 pb-2 text-[13.5px] text-gray-700 md:col-span-3">
              <input type="checkbox" checked={formPessoa.ativo} onChange={(e) => setFormPessoa({ ...formPessoa, ativo: e.target.checked })} />
              Pessoa ativa (desmarque quando o contrato acabar)
            </label>
            <div className="flex items-end justify-end gap-2 md:col-span-3">
              {formPessoa.nome && <button type="button" onClick={() => setFormPessoa(FORM_PESSOA_VAZIO)} className={botaoSecundario}>Limpar</button>}
              <button type="submit" disabled={salvando} className={botaoPrimario}>{salvando ? "Salvando..." : "Salvar pessoa"}</button>
            </div>
          </form>
        )}
      </Cartao>

      <p className="text-[12px] leading-snug text-gray-500">A nota desta pessoa também aparece em Serviços Terceiros PJ no Custo por Centro de Custo (contas do Senior). No Resultado Operacional o custo conta uma vez só: aqui, em Pessoal; a nota sai de Custos nos meses lançados e para as pessoas com fornecedor ligado. Cada alteração fica na auditoria (quem, quando e o campo), sem nomes nem valores.</p>
    </div>
  );
}
