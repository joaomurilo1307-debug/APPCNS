"use client";

import { signOut, useSession } from "next-auth/react";
import { limparLeituras, pendentesDe } from "@/lib/diarioObra/aparelho";

export default function SignOutButton() {
  const { data: session } = useSession();

  async function sair() {
    // o Diario de Obra guarda copias neste aparelho para funcionar sem internet: ao sair, elas somem; o que falta enviar fica
    const id = (session?.user as any)?.id as string | undefined;
    if (id) {
      try {
        const n = await pendentesDe(id);
        if (n && !window.confirm(`O Diário de Obra tem ${n} ${n === 1 ? "item" : "itens"} neste aparelho que ainda não ${n === 1 ? "foi enviado" : "foram enviados"}. ${n === 1 ? "Ele fica guardado e só será enviado" : "Eles ficam guardados e só serão enviados"} quando você entrar de novo aqui. Sair mesmo assim?`)) return;
        await limparLeituras(id);
      } catch {
        // sem acesso ao armazenamento do navegador: nada guardado para limpar
      }
    }
    signOut({ callbackUrl: "/login" });
  }

  return (
    <button onClick={sair} className="rounded-md px-3 py-1.5 text-sm text-gray-500 hover:bg-gray-100">
      Sair
    </button>
  );
}
