"use client";

// Carteira de projetos do Nucleo: carrega tudo de /api/carteira, guarda o estado e reparte entre as abas. Quem muda um campo ve o novo valor na hora;
// se o servidor recusar, a tela volta ao que era e mostra o motivo.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { contagens, hojeLocal, montarContextos, type FiltroId } from "@/lib/carteira/regras";
import type { AlteracaoItem, CargaCarteira, ItemCarteira } from "@/lib/carteira/tipos";
import type { Aba, Ambiente } from "./ambiente";
import { botao, botaoPrimario, Chip } from "./ui";
import Hoje from "./Hoje";
import Piramide from "./Piramide";
import Prioridades from "./Prioridades";
import Acoes from "./Acoes";
import ProjetosNoApp from "./ProjetosNoApp";
import GavetaItem from "./GavetaItem";
import NovoItem from "./NovoItem";
import DialogoProjeto from "./DialogoProjeto";
import Importar from "./Importar";
import Padroes from "./Padroes";

const ABAS: ReadonlyArray<{ id: Aba; rotulo: string }> = [
  { id: "hoje", rotulo: "Hoje" },
  { id: "piramide", rotulo: "Pirâmide e horizontes" },
  { id: "prioridades", rotulo: "Prioridades" },
  { id: "acoes", rotulo: "Ações" },
  { id: "projetos", rotulo: "Projetos no app" },
];

type Dialogo = null | { tipo: "novo" } | { tipo: "importar" } | { tipo: "padroes" } | { tipo: "projeto"; modo: "virar" | "vincular"; id: string };

export default function CarteiraView() {
  const [carga, setCarga] = useState<CargaCarteira | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aba, setAba] = useState<Aba>("hoje");
  const [filtro, setFiltro] = useState<FiltroId>("todos");
  const [abertoId, setAbertoId] = useState<string | null>(null);
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [aviso, setAviso] = useState<{ texto: string; tom: "ok" | "erro" } | null>(null);
  const [hoje, setHoje] = useState<string>(() => hojeLocal());
  const cargaRef = useRef<CargaCarteira | null>(null);
  const avisoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  cargaRef.current = carga;

  const avisar = useCallback((texto: string, tom: "ok" | "erro" = "ok") => {
    setAviso({ texto, tom });
    if (avisoTimer.current) clearTimeout(avisoTimer.current);
    avisoTimer.current = setTimeout(() => setAviso(null), tom === "erro" ? 6000 : 3500);
  }, []);

  const recarregar = useCallback(async () => {
    try {
      const r = await fetch("/api/carteira", { cache: "no-store" });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error((j && j.error) || "Não foi possível carregar a Carteira.");
      setCarga(j as CargaCarteira);
      setErro(null);
      setHoje(hojeLocal());
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar a Carteira.");
    }
  }, []);

  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  useEffect(() => {
    const h = window.location.hash.replace("#", "");
    if (ABAS.some((a) => a.id === h)) setAba(h as Aba);
  }, []);

  const mudarAba = useCallback((a: Aba) => {
    setAba(a);
    window.history.replaceState(null, "", `#${a}`);
  }, []);

  const salvar = useCallback(
    async (id: string, alteracao: AlteracaoItem): Promise<boolean> => {
      const anterior = cargaRef.current?.itens.find((i) => i.id === id);
      setCarga((c) => (c ? { ...c, itens: c.itens.map((i) => (i.id === id ? ({ ...i, ...alteracao } as ItemCarteira) : i)) } : c));
      try {
        const r = await fetch(`/api/carteira/itens/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(alteracao) });
        const j = await r.json().catch(() => null);
        if (!r.ok) throw new Error((j && j.error) || "Não foi possível salvar.");
        setCarga((c) => (c ? { ...c, itens: c.itens.map((i) => (i.id === id ? (j as ItemCarteira) : i)) } : c));
        return true;
      } catch (e) {
        if (anterior) {
          const volta = anterior;
          setCarga((c) => (c ? { ...c, itens: c.itens.map((i) => (i.id === id ? volta : i)) } : c));
        }
        avisar(e instanceof Error ? e.message : "Não foi possível salvar.", "erro");
        return false;
      }
    },
    [avisar],
  );

  const ctx = useMemo(() => (carga ? montarContextos(carga.itens, carga.projetos, hoje) : []), [carga, hoje]);
  const cont = useMemo(() => (carga ? contagens(carga.itens, carga.projetos, hoje) : null), [carga, hoje]);
  const pessoas = useMemo(() => new Map((carga?.pessoas ?? []).map((p) => [p.id, p] as const)), [carga]);

  const amb: Ambiente | null = useMemo(() => {
    if (!carga || !cont) return null;
    return {
      carga,
      hoje,
      pessoas,
      ctx,
      cont,
      editar: carga.editar,
      salvar,
      abrir: (id: string) => setAbertoId(id),
      irParaAcoes: (f: FiltroId) => {
        setFiltro(f);
        mudarAba("acoes");
      },
      recarregar,
      avisar,
      virarProjeto: (id: string) => setDialogo({ tipo: "projeto", modo: "virar", id }),
      vincularProjeto: (id: string) => setDialogo({ tipo: "projeto", modo: "vincular", id }),
    };
  }, [carga, cont, hoje, pessoas, ctx, salvar, recarregar, avisar, mudarAba]);

  return (
    <div className="mx-auto max-w-[1500px] space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Carteira de projetos</h1>
          <p className="mt-0.5 max-w-3xl text-[14px] text-gray-500">O portfólio do Núcleo: o que existe, em que horizonte está, com quem, qual o próximo passo e o prazo, e o andamento dos projetos que já estão no app.</p>
        </div>
        {amb ? (
          <div className="flex flex-wrap items-center gap-2">
            {!amb.editar ? <Chip titulo="Você pode consultar, mas não alterar">Somente consulta</Chip> : null}
            {amb.editar ? (
              <button type="button" className={botaoPrimario} onClick={() => setDialogo({ tipo: "novo" })}>
                + Novo item
              </button>
            ) : null}
            {amb.carga.ehAdmin ? (
              <>
                <button type="button" className={botao} onClick={() => setDialogo({ tipo: "importar" })}>
                  Importar
                </button>
                <button type="button" className={botao} onClick={() => setDialogo({ tipo: "padroes" })}>
                  Padrões
                </button>
              </>
            ) : null}
            <button type="button" className={botao} onClick={() => void recarregar()} aria-label="Atualizar">
              Atualizar
            </button>
          </div>
        ) : null}
      </div>

      <nav className="-mx-4 flex gap-1 overflow-x-auto border-b border-gray-200 px-4 sm:mx-0 sm:px-0" aria-label="Seções da Carteira">
        {ABAS.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => mudarAba(a.id)}
            aria-current={aba === a.id ? "page" : undefined}
            className={`-mb-px whitespace-nowrap rounded-t-lg border-b-2 px-4 py-2 text-[13.5px] font-medium transition ${aba === a.id ? "border-brand-dark text-brand-dark" : "border-transparent text-gray-500 hover:text-gray-800"}`}
          >
            {a.rotulo}
          </button>
        ))}
      </nav>

      {erro ? (
        <div className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">
          {erro}{" "}
          <button type="button" className="font-medium underline" onClick={() => void recarregar()}>
            Tentar de novo
          </button>
        </div>
      ) : null}

      {!amb && !erro ? <div className="rounded-xl border border-gray-200 bg-white px-4 py-10 text-center text-sm text-gray-500">Carregando a carteira…</div> : null}

      {amb ? (
        <>
          {aba === "hoje" ? <Hoje amb={amb} /> : null}
          {aba === "piramide" ? <Piramide amb={amb} /> : null}
          {aba === "prioridades" ? <Prioridades amb={amb} /> : null}
          {aba === "acoes" ? <Acoes amb={amb} filtro={filtro} aoMudarFiltro={setFiltro} /> : null}
          {aba === "projetos" ? <ProjetosNoApp amb={amb} /> : null}
        </>
      ) : null}

      {/* Gaveta, dialogos e aviso ficam num "contents": o space-y-5 deste container poe 20 px de margem em cada filho direto, e isso deslocaria o fundo escuro e a gaveta 20 px para baixo */}
      <div className="contents">
        {amb && abertoId ? <GavetaItem amb={amb} id={abertoId} aoFechar={() => setAbertoId(null)} /> : null}
        {amb && dialogo?.tipo === "novo" ? (
          <NovoItem
            amb={amb}
            aoFechar={() => setDialogo(null)}
            aoCriar={(id) => {
              setDialogo(null);
              void recarregar().then(() => setAbertoId(id));
            }}
          />
        ) : null}
        {amb && dialogo?.tipo === "projeto" ? <DialogoProjeto amb={amb} modo={dialogo.modo} itemId={dialogo.id} aoFechar={() => setDialogo(null)} /> : null}
        {amb && dialogo?.tipo === "importar" ? <Importar amb={amb} aoFechar={() => setDialogo(null)} /> : null}
        {amb && dialogo?.tipo === "padroes" ? <Padroes amb={amb} aoFechar={() => setDialogo(null)} /> : null}
        {aviso ? (
          <div
            role="status"
            className={`fixed bottom-4 left-1/2 z-[70] max-w-[92vw] -translate-x-1/2 rounded-xl px-4 py-2.5 text-sm shadow-elevated ${aviso.tom === "erro" ? "bg-rose-700 text-white" : "bg-gray-900 text-white"}`}
          >
            {aviso.texto}
          </div>
        ) : null}
      </div>
    </div>
  );
}
