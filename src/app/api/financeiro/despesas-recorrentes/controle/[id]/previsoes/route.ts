import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { negarSemEdicao } from "@/lib/acesso/servidor";
import { hojeBR } from "@/lib/financeiro/alertas";
import { gerarPrevisoes } from "@/lib/financeiro/despesasRecorrentes";

// ESCREVE no Senior: adota as PRV que ja existem e cria as que faltam (GravarTitulosCP), do mes atual ate `ate`.
// Rollback de uma PRV criada: ExcluirTitulosCP (ou F501EPP no Senior) e apagar o ciclo.

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  const negado = await negarSemEdicao(session?.user as any, "despesas_recorrentes");
  if (negado) return negado;
  const { ate } = (await req.json().catch(() => ({}))) as { ate?: string };
  const hoje = hojeBR();
  try {
    const r = await gerarPrevisoes(params.id, hoje.slice(0, 7), String(ate ?? ""), hoje, (session!.user as any).id);
    return NextResponse.json({ ok: r.erros.length === 0, ...r });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 422 });
  }
}
