"use client";

// Anexos de UMA OC (pelo numero): lista para quem pode ver, campo de envio para quem pode incluir (quem emitiu a OC e o financeiro).
// Usado na tela Minhas OCs e no detalhe da OC das telas de aprovacao. Sao os mesmos anexos do dossie (entram no fim do PDF).
// Sem permissao para ver, nao mostra nada.

import { useCallback, useEffect, useState } from "react";

type Anexo = { id: string; nome: string; tipo: string; bytes: number; paginas: number; criadoPorNome: string | null; criadoEm: string; podeRemover: boolean };
type Dados = { anexos: Anexo[]; podeIncluir: boolean; temDossie: boolean; limites: { bytesPorArquivo: number; arquivosPorDossie: number } };

const tamanho = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`);
const quando = (d: string) => new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default function AnexosDaOc({ numOcp, aoMudar }: { numOcp: string; aoMudar?: () => void }) {
  const [dados, setDados] = useState<Dados | null>(null);
  const [semAcesso, setSemAcesso] = useState(false);
  const [selecionados, setSelecionados] = useState<File[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [erros, setErros] = useState<string[]>([]);
  const [aviso, setAviso] = useState("");
  const base = `/api/ocs/${encodeURIComponent(numOcp)}/anexos`;

  const carregar = useCallback(async () => {
    const r = await fetch(base, { cache: "no-store" }).catch(() => null);
    if (!r || r.status === 403) return setSemAcesso(true);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setErros([typeof j.error === "string" ? j.error : "Não foi possível carregar os anexos."]);
    setDados(j);
  }, [base]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function anexar() {
    if (!selecionados.length) return;
    setOcupado(true);
    setErros([]);
    setAviso("");
    const f = new FormData();
    for (const a of selecionados) f.append("arquivos", a);
    const r = await fetch(base, { method: "POST", body: f }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setOcupado(false);
    const falhas: { nome: string; erro?: string }[] = Array.isArray(j.resultado) ? j.resultado.filter((x: any) => !x.ok) : [];
    if (!r?.ok && !falhas.length) return setErros([typeof j.error === "string" ? j.error : "Não foi possível anexar."]);
    setErros(falhas.map((x) => `${x.nome}: ${x.erro ?? "não anexado"}`));
    const ok = (j.resultado ?? []).length - falhas.length;
    if (ok > 0) setAviso(ok === 1 ? "1 documento anexado." : `${ok} documentos anexados.`);
    setSelecionados([]);
    await carregar();
    aoMudar?.();
  }

  async function remover(a: Anexo) {
    if (!window.confirm(`Remover "${a.nome}"? O arquivo é apagado do sistema.`)) return;
    setOcupado(true);
    setErros([]);
    setAviso("");
    const r = await fetch(`${base}/${a.id}`, { method: "DELETE" }).catch(() => null);
    setOcupado(false);
    if (!r?.ok) {
      const j = r ? await r.json().catch(() => ({})) : {};
      return setErros([typeof j.error === "string" ? j.error : "Não foi possível remover."]);
    }
    await carregar();
    aoMudar?.();
  }

  if (semAcesso) return null;

  return (
    <section>
      <h3 className="mb-1 text-sm font-semibold text-gray-700">Anexos do solicitante {dados && <span className="font-normal text-gray-400">({dados.anexos.length})</span>}</h3>
      {dados === null ? (
        <p className="text-xs text-gray-400">{erros.length ? "" : "Carregando…"}</p>
      ) : dados.anexos.length === 0 ? (
        <p className="text-xs text-gray-400">Nenhum documento anexado.</p>
      ) : (
        <ol className="space-y-1 text-sm">
          {dados.anexos.map((a, i) => (
            <li key={a.id} className="flex items-start justify-between gap-3 rounded-md bg-gray-50 px-3 py-1.5">
              <span className="min-w-0">
                <a href={`${base}/${a.id}`} target="_blank" rel="noreferrer" className="block truncate font-medium text-brand underline decoration-dotted underline-offset-2">
                  {i + 1}. {a.nome}
                </a>
                <span className="block text-[11px] text-gray-500">
                  {a.tipo === "application/pdf" ? `PDF, ${a.paginas} pág.` : "imagem"} · {tamanho(a.bytes)} · {a.criadoPorNome ?? "—"} em {quando(a.criadoEm)}
                </span>
              </span>
              {a.podeRemover && (
                <button type="button" onClick={() => remover(a)} disabled={ocupado} className="shrink-0 text-xs text-gray-500 hover:text-red-600 disabled:opacity-50">
                  Remover
                </button>
              )}
            </li>
          ))}
        </ol>
      )}

      {dados?.podeIncluir && (
        <div className="mt-3">
          <p className="mb-1 text-xs text-gray-500">
            PDF, JPG ou PNG (até {Math.round(dados.limites.bytesPorArquivo / 1024 / 1024)} MB cada). Os aprovadores veem aqui e os documentos entram no fim do dossiê da OC.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="file"
              multiple
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              aria-label="Escolher documentos para anexar"
              onChange={(e) => {
                setSelecionados(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
              className="block min-w-0 flex-1 text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-gray-100 file:px-3 file:py-2 file:text-sm file:font-medium hover:file:bg-gray-200"
            />
            <button type="button" onClick={anexar} disabled={ocupado || !selecionados.length} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:brightness-95 disabled:opacity-50">
              {ocupado ? "Enviando…" : `Anexar${selecionados.length ? ` (${selecionados.length})` : ""}`}
            </button>
          </div>
          {selecionados.length > 0 && <p className="mt-1 truncate text-xs text-gray-500">{selecionados.map((a) => a.name).join(", ")}</p>}
        </div>
      )}

      {aviso && <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{aviso}</p>}
      {erros.length > 0 && (
        <ul role="alert" className="mt-2 space-y-1 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {erros.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
