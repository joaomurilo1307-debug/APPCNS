"use client";

// A tela do Diario so' e' montada no navegador: sem internet ela abre de uma copia guardada em outro dia, e o que o servidor tivesse desenhado
// (a data de hoje, o calendario) estaria velho.

import { useEffect, useState } from "react";
import DiarioObraSvpm from "./DiarioObraSvpm";
import { guardarTela, pedirPermanencia } from "@/lib/diarioObra/aparelho";

export default function AbrirDiario({ usuario }: { usuario: { id: string; nome: string } }) {
  const [pronto, setPronto] = useState(false);
  useEffect(() => {
    setPronto(true);
    pedirPermanencia();
    guardarTela();
    // abriu sem sinal e a rede voltou: atualiza a copia
    window.addEventListener("online", guardarTela);
    return () => window.removeEventListener("online", guardarTela);
  }, []);
  if (!pronto) return <p className="p-6 text-sm text-gray-500">Carregando…</p>;
  return <DiarioObraSvpm usuario={usuario} />;
}
