"use client";

// Minhas OCs: as ordens de compra que a pessoa EMITIU na Senior, para anexar documentos que os aprovadores veem (e que entram no dossie).
// Regra de acesso em src/lib/acesso/anexosOc.ts; lista em /api/minhas-ocs.

import { useCallback, useEffect, useMemo, useState } from "react";
import AnexosDaOc from "@/components/AnexosDaOc";
import { situacaoLabel, situacaoStyle } from "@/components/MapaOC";

type Oc = {
  numOcp: string;
  codFil: string | null;
  dataEmissao: string;
  fornecedorNome: string | null;
  valor: number;
  situacaoAtual: string;
  contratoNome: string | null;
  codccu: string | null;
  descricao: string | null;
  aprovadoresPendentes: string | null;
  anexos: number;
};

const moeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const data = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

export default function MinhasOcsPage() {
  const [ocs, setOcs] = useState<Oc[]>([]);
  const [limite, setLimite] = useState(0);
  const [semVinculo, setSemVinculo] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [aberta, setAberta] = useState<Oc | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const r = await fetch("/api/minhas-ocs", { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? `Erro ${r.status}`);
      setOcs(d.ocs ?? []);
      setLimite(d.limite ?? 0);
      setSemVinculo(!!d.semVinculoSenior);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  useEffect(() => {
    if (!aberta) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAberta(null);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [aberta]);

  const visiveis = useMemo(() => {
    const t = busca.trim().toLowerCase();
    if (!t) return ocs;
    return ocs.filter((o) => [o.numOcp, o.fornecedorNome, o.contratoNome, o.codccu, o.descricao].some((v) => (v ?? "").toLowerCase().includes(t)));
  }, [ocs, busca]);

  return (
    <div className="p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="mb-1 text-xl font-semibold">Minhas OCs</h1>
          <p className="max-w-3xl text-sm text-gray-500">
            As ordens de compra que você emitiu na Senior. Anexe orçamentos, propostas e outros documentos: os aprovadores veem na tela de aprovação, e eles entram no fim do dossiê da OC.
          </p>
        </div>
        <button onClick={carregar} disabled={carregando} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50">
          ↻ Atualizar
        </button>
      </div>

      {erro && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
      {semVinculo && (
        <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Seu usuário ainda não está ligado ao seu usuário da Senior, então o sistema não sabe quais OCs são suas. Peça ao administrador para fazer o vínculo em Usuários &gt; Acesso.
        </p>
      )}

      {!semVinculo && (
        <>
          <div className="mb-2 flex flex-wrap items-center gap-3">
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar OC, fornecedor, centro de custo…" aria-label="Buscar nas minhas OCs" className="w-full max-w-sm rounded-lg border border-gray-200 px-3 py-1.5 text-sm" />
            <p className="text-xs text-gray-500">
              {carregando ? "Carregando…" : `${visiveis.length} OC(s)`}
              {!carregando && limite > 0 && ocs.length >= limite && ` · mostrando as ${limite} mais recentes`}
            </p>
          </div>
          <div className="overflow-x-auto rounded-xl border border-gray-100 bg-white shadow-sm">
            <table className="w-full min-w-[760px] border-collapse text-sm">
              <thead className="bg-gray-50 text-left text-xs font-semibold text-gray-500">
                <tr className="[&>th]:px-4 [&>th]:py-3">
                  <th>OC</th>
                  <th>Emissão</th>
                  <th>Fornecedor</th>
                  <th>Centro de custo</th>
                  <th>Situação</th>
                  <th className="text-right">Valor</th>
                  <th className="text-right">Anexos</th>
                </tr>
              </thead>
              <tbody>
                {visiveis.map((o) => (
                  <tr key={o.numOcp} className="cursor-pointer border-t border-gray-100 hover:bg-brand/[0.04] [&>td]:px-4 [&>td]:py-3" onClick={() => setAberta(o)} title="Clique para ver e anexar documentos">
                    <td className="font-medium text-brand-dark underline decoration-dotted underline-offset-2">{o.numOcp}</td>
                    <td className="whitespace-nowrap">{data(o.dataEmissao)}</td>
                    <td className="max-w-[240px] truncate" title={o.fornecedorNome ?? undefined}>{o.fornecedorNome ?? "—"}</td>
                    <td className="max-w-[200px] truncate" title={o.contratoNome ?? undefined}>{o.contratoNome || (o.codccu ? `CC ${o.codccu}` : "—")}</td>
                    <td>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${situacaoStyle[o.situacaoAtual] ?? "bg-gray-100 text-gray-600"}`}>{situacaoLabel[o.situacaoAtual] ?? o.situacaoAtual}</span>
                    </td>
                    <td className="whitespace-nowrap text-right font-medium tabular-nums">{moeda(o.valor)}</td>
                    <td className="text-right">
                      <span className="rounded-lg border border-gray-200 px-2 py-0.5 text-xs text-gray-600">{o.anexos ? `📎 ${o.anexos}` : "Anexar"}</span>
                    </td>
                  </tr>
                ))}
                {!carregando && visiveis.length === 0 && !erro && (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-gray-400">
                      {ocs.length ? "Nenhuma OC encontrada com essa busca." : "Nenhuma OC emitida por você na base sincronizada da Senior."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {aberta && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={`Anexos da OC ${aberta.numOcp}`} onClick={() => setAberta(null)}>
          <div onClick={(e) => e.stopPropagation()} className="my-8 w-full max-w-xl rounded-2xl bg-white shadow-2xl">
            <header className="flex items-start justify-between gap-3 border-b border-gray-100 px-6 py-4">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold">OC {aberta.numOcp}</h2>
                <p className="truncate text-sm text-gray-500">
                  {aberta.fornecedorNome ?? "—"} · {moeda(aberta.valor)} · {situacaoLabel[aberta.situacaoAtual] ?? aberta.situacaoAtual}
                </p>
                {aberta.aprovadoresPendentes && ["ANA", "PRE"].includes(aberta.situacaoAtual) && <p className="text-xs text-gray-400">Falta aprovar: {aberta.aprovadoresPendentes}</p>}
              </div>
              <button onClick={() => setAberta(null)} className="rounded-lg border border-gray-200 px-3 py-1 text-sm text-gray-600 hover:bg-gray-50">
                Fechar
              </button>
            </header>
            <div className="px-6 py-5">
              {aberta.descricao && <p className="mb-4 whitespace-pre-wrap text-sm text-gray-700">{aberta.descricao}</p>}
              <AnexosDaOc numOcp={aberta.numOcp} aoMudar={carregar} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
