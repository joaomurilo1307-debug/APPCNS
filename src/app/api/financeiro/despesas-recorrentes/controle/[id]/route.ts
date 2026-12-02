import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { negarSemEdicao } from "@/lib/acesso/servidor";
import { prisma } from "@/lib/prisma";
import { validarCadastro } from "@/lib/financeiro/despesasRecorrentes";

// Altera o cadastro de uma despesa ou so' ativa/desativa ({ ativa }). Nao mexe nas PRV ja criadas no Senior.
// A serie nao muda depois de cadastrada: as PRV geradas sao achadas por ela.

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  const negado = await negarSemEdicao(session?.user as any, "despesas_recorrentes");
  if (negado) return negado;
  const atual = await prisma.despesaRecorrente.findUnique({ where: { id: params.id } });
  if (!atual) return NextResponse.json({ error: "Despesa não encontrada." }, { status: 404 });
  const corpo = await req.json().catch(() => null);
  const user = session!.user as any;
  let data: Record<string, unknown>;
  if (corpo && Object.keys(corpo).length === 1 && typeof corpo.ativa === "boolean") data = { ativa: corpo.ativa };
  else {
    const v = validarCadastro({ ...corpo, serie: atual.serie });
    if (!v.ok) return NextResponse.json({ error: v.erro }, { status: 422 });
    data = { ...v.dados, rateio: JSON.stringify(v.dados.rateio) };
  }
  try {
    await prisma.despesaRecorrente.update({ where: { id: params.id }, data });
  } catch (e: any) {
    if (e?.code === "P2002") return NextResponse.json({ error: "Esta série do Senior já está em outra despesa." }, { status: 409 });
    throw e;
  }
  await prisma.auditLog.create({ data: { userId: user.id, action: "DESPESA_RECORRENTE_ALTERADA", entityType: "DespesaRecorrente", entityId: params.id, metadata: JSON.stringify(data) } });
  return NextResponse.json({ ok: true });
}
