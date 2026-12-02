import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { negarSemEdicao } from "@/lib/acesso/servidor";
import { sugestoesDoSenior } from "@/lib/financeiro/despesasRecorrentes";

// Sugestoes de cadastro lidas ao vivo do Senior (so' leitura): series de PRV em aberto que nao vieram de OC.

export async function GET() {
  const session = await getServerSession(authOptions);
  const negado = await negarSemEdicao(session?.user as any, "despesas_recorrentes");
  if (negado) return negado;
  try {
    return NextResponse.json({ sugestoes: await sugestoesDoSenior() });
  } catch (e) {
    return NextResponse.json({ error: `Não foi possível ler o Senior: ${(e as Error).message}` }, { status: 502 });
  }
}
