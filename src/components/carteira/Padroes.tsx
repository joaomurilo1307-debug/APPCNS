"use client";

// Padroes do "Levar ao app" (centro de custo, equipe e nucleo ja preenchidos). Ficam no banco, nunca no codigo. So' o administrador altera.
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { chaveTexto } from "@/lib/carteira/regras";
import type { Ambiente } from "./ambiente";
import { botao, botaoPrimario, Campo, Dialogo, entrada, Vazio } from "./ui";

type Opcoes = {
  centrosParaProjeto: Array<{ codccu: string; nome: string; tipo: string }>;
  equipes: Array<{ id: string; name: string }>;
  nucleos: Array<{ id: string; name: string }>;
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

export default function Padroes({ amb, aoFechar }: { amb: Ambiente; aoFechar: () => void }) {
  const atual = amb.carga.padroes;
  const [opcoes, setOpcoes] = useState<Opcoes | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [busca, setBusca] = useState("");
  const [codccu, setCodccu] = useState(atual.codccu ?? "");
  const [teamId, setTeamId] = useState(atual.teamId ?? "");
  const [nucleoId, setNucleoId] = useState(atual.nucleoId ?? "");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    fetch("/api/demandas/opcoes", { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error("falhou");
        return (await r.json()) as Partial<Opcoes>;
      })
      .then((o) => {
        if (vivo) setOpcoes({ centrosParaProjeto: o.centrosParaProjeto ?? [], equipes: o.equipes ?? [], nucleos: o.nucleos ?? [] });
      })
      .catch(() => {
        if (vivo) setFalhou(true);
      });
    return () => {
      vivo = false;
    };
  }, []);

  const centros = useMemo(() => {
    if (!opcoes) return [];
    const k = chaveTexto(busca);
    return opcoes.centrosParaProjeto.filter((c) => c.codccu === codccu || !k || chaveTexto(`${c.codccu} ${c.nome}`).includes(k));
  }, [opcoes, busca, codccu]);
  const grupos = useMemo(() => {
    const m = new Map<string, typeof centros>();
    for (const c of centros) {
      const lista = m.get(c.tipo) ?? [];
      lista.push(c);
      m.set(c.tipo, lista);
    }
    return Array.from(m.entries());
  }, [centros]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (enviando) return;
    setEnviando(true);
    setErro(null);
    try {
      const r = await fetch("/api/carteira/padroes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codccu: codccu || null, teamId: teamId || null, nucleoId: nucleoId || null }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error((j && j.error) || "Não foi possível salvar os padrões.");
      amb.avisar("Padrões salvos.");
      await amb.recarregar();
      aoFechar();
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível salvar os padrões.");
      setEnviando(false);
    }
  }

  return (
    <Dialogo
      titulo="Padrões de “Levar ao app”"
      aoFechar={aoFechar}
      rodape={
        <>
          <button type="button" className={botao} onClick={aoFechar}>
            Cancelar
          </button>
          <button type="submit" form="form-padroes" className={botaoPrimario} disabled={enviando || !opcoes}>
            {enviando ? "Salvando…" : "Salvar padrões"}
          </button>
        </>
      }
    >
      {falhou ? (
        <Vazio>Não foi possível carregar as opções. Feche e tente de novo.</Vazio>
      ) : !opcoes ? (
        <Vazio>Carregando as opções…</Vazio>
      ) : (
        <form id="form-padroes" onSubmit={(e) => void salvar(e)} className="space-y-4">
          <p className="rounded-lg bg-gray-50 px-3 py-2 text-[12.5px] leading-snug text-gray-600">Ao levar um item ao app, estes valores já vêm preenchidos (dá para trocar na hora). Deixe em branco para escolher sempre.</p>
          <Campo rotulo="Centro de custo padrão">
            <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por código ou nome…" aria-label="Buscar centro de custo" className={`${entrada} mb-2`} />
            <select value={codccu} onChange={(e) => setCodccu(e.target.value)} aria-label="Centro de custo padrão" className={entrada}>
              <option value="">Escolher sempre na hora</option>
              {grupos.map(([tipo, lista]) => (
                <optgroup key={tipo} label={cap(tipo)}>
                  {lista.map((c) => (
                    <option key={c.codccu} value={c.codccu}>
                      {c.codccu} · {c.nome}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Campo>
          <Campo rotulo="Equipe padrão">
            <select value={teamId} onChange={(e) => setTeamId(e.target.value)} aria-label="Equipe padrão" className={entrada}>
              <option value="">Criar uma equipe nova a cada projeto</option>
              {opcoes.equipes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </Campo>
          <Campo rotulo="Núcleo padrão">
            <select value={nucleoId} onChange={(e) => setNucleoId(e.target.value)} aria-label="Núcleo padrão" className={entrada}>
              <option value="">Nenhum</option>
              {opcoes.nucleos.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name}
                </option>
              ))}
            </select>
          </Campo>
          {erro ? (
            <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
              {erro}
            </p>
          ) : null}
        </form>
      )}
    </Dialogo>
  );
}
