"use client";

import { useCallback, useEffect, useState } from "react";
import type { CargaComercial, ContratoTela, PropostaLeve } from "@/lib/comercial/tipos";
import { GavetaContrato, TabelaContratos } from "./Contratos";
import Importar from "./Importar";
import { GavetaProposta, TabelaPropostas } from "./Propostas";
import VisaoGeral from "./VisaoGeral";

// Modulo Comercial: acompanhamento das propostas e dos documentos externos dos contratos (restrito: so' ADMIN e quem for liberado).
// Os dados nascem da carga inicial das duas planilhas (aba Importar, so' ADMIN) e depois a equipe atualiza aqui mesmo.

type Aba = "visao" | "propostas" | "contratos" | "importar";

function substituirOuInserir<T extends { id: string }>(lista: T[], item: T): T[] {
  return lista.some((x) => x.id === item.id) ? lista.map((x) => (x.id === item.id ? item : x)) : [item, ...lista];
}

export default function ComercialView() {
  const [carga, setCarga] = useState<CargaComercial | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aba, setAba] = useState<Aba>("visao");
  const [alvoProposta, setAlvoProposta] = useState<string | null>(null);
  const [alvoContrato, setAlvoContrato] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      const r = await fetch("/api/comercial", { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErro(j.error ?? "Não foi possível carregar o Comercial.");
        return;
      }
      setErro(null);
      setCarga(j as CargaComercial);
    } catch {
      setErro("Não foi possível carregar o Comercial.");
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const salvouProposta = useCallback((p: PropostaLeve) => {
    setCarga((c) => (c ? { ...c, propostas: substituirOuInserir(c.propostas, p) } : c));
  }, []);
  const salvouContrato = useCallback((ct: ContratoTela) => {
    setCarga((c) => (c ? { ...c, contratos: substituirOuInserir(c.contratos, ct) } : c));
  }, []);

  const abas: { id: Aba; rotulo: string }[] = [
    { id: "visao", rotulo: "Visão geral" },
    { id: "propostas", rotulo: carga ? `Propostas (${carga.propostas.length.toLocaleString("pt-BR")})` : "Propostas" },
    { id: "contratos", rotulo: carga ? `Contratos (${carga.contratos.length.toLocaleString("pt-BR")})` : "Contratos" },
    ...(carga?.ehAdmin ? [{ id: "importar" as const, rotulo: "Importar planilhas" }] : []),
  ];

  return (
    <div className="mx-auto max-w-[1500px] space-y-5 p-6">
      <header>
        <h1 className="text-2xl font-semibold text-gray-900">Comercial</h1>
        <p className="mt-1 max-w-3xl text-[14px] text-gray-500">
          Acompanhamento das propostas e dos documentos externos dos contratos. Os dados vêm das planilhas da área; depois da carga inicial, a equipe atualiza por aqui e os painéis se recalculam sozinhos.
          {carga && !carga.editar && " Seu acesso é só de consulta."}
        </p>
      </header>

      {erro && (
        <div role="alert" className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">
          {erro}
        </div>
      )}
      {!carga && !erro && <p className="text-sm text-gray-500">Carregando…</p>}

      {carga && (
        <>
          <nav aria-label="Seções do Comercial" className="flex flex-wrap gap-1 border-b border-gray-200">
            {abas.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => setAba(a.id)}
                aria-current={aba === a.id ? "page" : undefined}
                className={`-mb-px rounded-t-lg border-b-2 px-4 py-2 text-[13.5px] font-medium transition ${aba === a.id ? "border-brand text-brand" : "border-transparent text-gray-500 hover:text-gray-800"}`}
              >
                {a.rotulo}
              </button>
            ))}
          </nav>

          {aba === "visao" && <VisaoGeral propostas={carga.propostas} contratos={carga.contratos} onAbrir={setAlvoProposta} />}
          {aba === "propostas" && <TabelaPropostas propostas={carga.propostas} editar={carga.editar} onAbrir={setAlvoProposta} onNova={() => setAlvoProposta("nova")} />}
          {aba === "contratos" && <TabelaContratos contratos={carga.contratos} editar={carga.editar} onAbrir={setAlvoContrato} onNovo={() => setAlvoContrato("novo")} />}
          {aba === "importar" && carga.ehAdmin && <Importar onGravou={carregar} />}

          {alvoProposta && <GavetaProposta alvo={alvoProposta} propostas={carga.propostas} editar={carga.editar} onFechar={() => setAlvoProposta(null)} onSalvou={salvouProposta} />}
          {alvoContrato && <GavetaContrato alvo={alvoContrato} contratos={carga.contratos} editar={carga.editar} onFechar={() => setAlvoContrato(null)} onSalvou={salvouContrato} />}
        </>
      )}
    </div>
  );
}
