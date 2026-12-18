"use client";

// Listas de escolha do Diario de Obra SVPM (18/12/2026): cliente, obra, empresa, pessoas da equipe e funcoes.
// ListaCadastro = o campo de escolha (com "+ Cadastrar novo..." no fim); JanelaCadastros = a janela onde se cadastra, renomeia e tira da lista.

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { TIPOS_CADASTRO, opcoesComAtual, type Cadastro, type Cadastros, type TipoCadastro } from "@/lib/diarioObra/cadastros";

const NOVO = "__cadastrar_novo__";

export function ListaCadastro({
  valor,
  opcoes,
  mudar,
  editando,
  vazio,
  aoCadastrar,
  podeCadastrar,
  compacto,
  bloqueados = [],
  rotulo,
}: {
  valor: string;
  opcoes: Cadastro[];
  mudar: (v: string) => void;
  editando: boolean;
  vazio: string;
  aoCadastrar: () => void;
  podeCadastrar: boolean;
  compacto?: boolean;
  /** nomes que ja foram escolhidos em outra linha (ex.: a mesma pessoa duas vezes na equipe) */
  bloqueados?: string[];
  rotulo: string;
}) {
  const base = compacto
    ? "w-full rounded-md border border-gray-200 bg-white px-2 py-1.5 text-sm text-gray-800 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
    : "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20";
  if (!editando) {
    return compacto ? (
      <p className={`px-2 py-1.5 text-sm ${valor ? "text-gray-800" : "text-gray-300"}`}>{valor || "—"}</p>
    ) : (
      <p className={`rounded-lg border border-gray-100 bg-gray-50/70 px-3 py-2 text-sm ${valor ? "text-gray-800" : "text-gray-400"}`}>{valor || "—"}</p>
    );
  }
  const lista = opcoesComAtual(opcoes, valor);
  return (
    <select
      value={valor}
      aria-label={rotulo}
      onChange={(e) => (e.target.value === NOVO ? aoCadastrar() : mudar(e.target.value))}
      className={`${base} ${valor ? "" : "text-gray-400"}`}
    >
      <option value="">{vazio}</option>
      {lista.map((o) => (
        <option key={o.nome} value={o.nome} disabled={o.nome !== valor && bloqueados.includes(o.nome)} className="text-gray-800">
          {o.nome}
          {o.foraDoCadastro ? " (fora do cadastro)" : ""}
        </option>
      ))}
      {podeCadastrar && (
        <option value={NOVO} className="text-brand-dark">
          ＋ Cadastrar novo…
        </option>
      )}
    </select>
  );
}

export function JanelaCadastros({
  tipoInicial,
  cadastros,
  podeEditar,
  fechar,
  atualizar,
  aoCadastrar,
}: {
  tipoInicial: TipoCadastro;
  cadastros: Cadastros;
  podeEditar: boolean;
  fechar: () => void;
  atualizar: (c: Cadastros) => void;
  /** chamado com o que acabou de ser cadastrado (a tela ja escolhe no campo que abriu a janela) */
  aoCadastrar?: (c: { tipo: TipoCadastro; nome: string; funcao: string }) => void;
}) {
  const [tipo, setTipo] = useState<TipoCadastro>(tipoInicial);
  const [nome, setNome] = useState("");
  const [funcao, setFuncao] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [edNome, setEdNome] = useState("");
  const [edFuncao, setEdFuncao] = useState("");

  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === "Escape" && fechar();
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [fechar]);

  const def = TIPOS_CADASTRO.find((t) => t.valor === tipo)!;
  const itens = cadastros[tipo];

  async function chamar(url: string, metodo: string, corpo?: unknown) {
    setErro("");
    setOcupado(true);
    const r = await fetch(url, { method: metodo, headers: corpo ? { "Content-Type": "application/json" } : undefined, body: corpo ? JSON.stringify(corpo) : undefined });
    const j = await r.json().catch(() => null);
    setOcupado(false);
    if (!r.ok) {
      setErro(j?.error || "Não foi possível gravar o cadastro.");
      return null;
    }
    if (j?.cadastros) atualizar(j.cadastros);
    return j;
  }

  async function adicionar(e: React.FormEvent) {
    e.preventDefault();
    const n = nome.trim();
    const f = tipo === "PESSOA" ? funcao.trim() : "";
    if (!(await chamar("/api/diario-obra-svpm/cadastros", "POST", { tipo, nome: n, funcao: f }))) return;
    setNome("");
    setFuncao("");
    if (aoCadastrar) {
      aoCadastrar({ tipo, nome: n.replace(/\s+/g, " "), funcao: f });
      fechar();
    }
  }

  async function salvarEdicao(id: string) {
    if (await chamar(`/api/diario-obra-svpm/cadastros/${id}`, "PATCH", { tipo, nome: edNome, funcao: edFuncao })) setEditandoId(null);
  }

  async function remover(c: Cadastro) {
    if (!window.confirm(`Tirar "${c.nome}" da lista? Os relatórios já salvos continuam com esse nome.`)) return;
    await chamar(`/api/diario-obra-svpm/cadastros/${c.id}`, "DELETE");
  }

  const campo = "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";

  // vai direto no <body>: dentro da pagina a janela ficava atras do menu lateral e do topo
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/30 p-4" onMouseDown={(e) => e.target === e.currentTarget && fechar()}>
      <div role="dialog" aria-modal="true" aria-label="Cadastros do Diário de Obra" className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-elevated">
        <header className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Cadastros do Diário de Obra</h2>
            <p className="text-xs text-gray-500">O que aparece nas listas de escolha do relatório. Tirar da lista não altera os relatórios já salvos.</p>
          </div>
          <button type="button" onClick={fechar} aria-label="Fechar" className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </header>

        <nav className="flex flex-wrap gap-1 border-b border-gray-100 px-4 pt-3">
          {TIPOS_CADASTRO.map((t) => (
            <button
              key={t.valor}
              type="button"
              onClick={() => {
                setTipo(t.valor);
                setErro("");
                setEditandoId(null);
              }}
              className={`-mb-px rounded-t-lg border-b-2 px-3 py-2 text-sm font-medium transition ${tipo === t.valor ? "border-brand text-brand-dark" : "border-transparent text-gray-500 hover:text-gray-800"}`}
            >
              {t.plural}
              <span className="ml-1.5 rounded-full bg-gray-100 px-1.5 text-[11px] text-gray-500">{cadastros[t.valor].length}</span>
            </button>
          ))}
        </nav>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <p className="mb-3 text-xs text-gray-500">{def.ajuda}</p>

          {podeEditar && (
            <form onSubmit={adicionar} className="mb-4 flex flex-wrap items-end gap-2 rounded-xl border border-dashed border-brand/40 bg-brand/[0.03] p-3">
              <label className="min-w-[200px] flex-[2]">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">{tipo === "PESSOA" ? "Nome completo" : def.rotulo}</span>
                <input autoFocus value={nome} onChange={(e) => setNome(e.target.value)} placeholder={tipo === "PESSOA" ? "Nome completo da pessoa" : `Novo(a) ${def.rotulo.toLowerCase()}`} className={campo} />
              </label>
              {tipo === "PESSOA" && (
                <label className="min-w-[160px] flex-1">
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500">Função padrão</span>
                  <input value={funcao} onChange={(e) => setFuncao(e.target.value)} list="diario-funcoes" placeholder="Topógrafo…" className={campo} />
                  <datalist id="diario-funcoes">
                    {cadastros.FUNCAO.map((f) => (
                      <option key={f.id} value={f.nome} />
                    ))}
                  </datalist>
                </label>
              )}
              <button type="submit" disabled={ocupado || nome.trim().length < 2} className="rounded-lg bg-gradient-to-r from-brand to-brand-dark px-4 py-2 text-sm font-semibold text-white shadow-soft disabled:opacity-40">
                Cadastrar
              </button>
            </form>
          )}

          {erro && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}

          {!itens.length ? (
            <p className="rounded-lg border border-dashed border-gray-200 px-3 py-6 text-center text-sm text-gray-400">Nada cadastrado em {def.plural.toLowerCase()} ainda.</p>
          ) : (
            <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100">
              {itens.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                  {editandoId === c.id ? (
                    <>
                      <input value={edNome} onChange={(e) => setEdNome(e.target.value)} aria-label="Nome" className={`${campo} min-w-[180px] flex-[2]`} />
                      {tipo === "PESSOA" && <input value={edFuncao} onChange={(e) => setEdFuncao(e.target.value)} list="diario-funcoes" aria-label="Função padrão" placeholder="Função padrão" className={`${campo} min-w-[140px] flex-1`} />}
                      <button type="button" disabled={ocupado} onClick={() => salvarEdicao(c.id)} className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Salvar</button>
                      <button type="button" onClick={() => setEditandoId(null)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-600">Cancelar</button>
                    </>
                  ) : (
                    <>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-gray-800">{c.nome}</p>
                        {tipo === "PESSOA" && <p className="text-xs text-gray-500">{c.funcao || "Sem função padrão"}</p>}
                      </div>
                      {podeEditar && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditandoId(c.id);
                              setEdNome(c.nome);
                              setEdFuncao(c.funcao);
                            }}
                            className="rounded-md px-2 py-1 text-xs font-medium text-gray-500 hover:bg-gray-100 hover:text-gray-800"
                          >
                            Renomear
                          </button>
                          <button type="button" disabled={ocupado} onClick={() => remover(c)} className="rounded-md px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50">
                            Tirar da lista
                          </button>
                        </>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
