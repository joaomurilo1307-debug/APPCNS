import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { negarSemEdicao } from "@/lib/acesso/servidor";
import { prisma } from "@/lib/prisma";
import { desvincularDocumento, escolherDocumento } from "@/lib/financeiro/documentosRecorrentes";

// Documento do mes: { acao: "escolher", chave } usa um dos candidatos da ultima busca; { acao: "desvincular" } desfaz.

export async function POST(req: Request, { params }: { params: { cicloId: string } }) {
  const session = await getServerSession(authOptions);
  const negado = await negarSemEdicao(session?.user as any, "despesas_recorrentes");
  if (negado) return negado;
  const user = session!.user as any;
  const b = (await req.json().catch(() => ({}))) as { acao?: string; chave?: string };
  try {
    if (b.acao === "escolher" && typeof b.chave === "string") await escolherDocumento(params.cicloId, b.chave, { id: user.id, nome: user.name });
    else if (b.acao === "desvincular") await desvincularDocumento(params.cicloId);
    else return NextResponse.json({ error: "Ação inválida." }, { status: 422 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 422 });
  }
  await prisma.auditLog.create({ data: { userId: user.id, action: `DESPESA_RECORRENTE_DOC_${b.acao === "escolher" ? "ESCOLHIDO" : "DESVINCULADO"}`, entityType: "DespesaRecorrenteCiclo", entityId: params.cicloId, metadata: JSON.stringify({ chave: b.chave ?? null }) } });
  return NextResponse.json({ ok: true });
}
