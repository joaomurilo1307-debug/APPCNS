import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { negarSemEdicao } from "@/lib/acesso/servidor";
import { prisma } from "@/lib/prisma";
import { dossieDoTituloSemOc } from "@/lib/dossie/semOc";

// Cria (ou devolve) o dossie de um titulo SEM OC, so' para anexar documentos (botao da Programacao de Pagamento).

const schema = z.object({ tituloId: z.string().min(1).max(60) });

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  const negado = await negarSemEdicao(session.user as any, "programacao_pagamento");
  if (negado) return negado;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Título inválido." }, { status: 422 });
  const t = await prisma.tituloContasAPagar.findUnique({ where: { id: parsed.data.tituloId }, select: { numTit: true, codFil: true, codFor: true, fornecedorNome: true } });
  if (!t) return NextResponse.json({ error: "Título não encontrado." }, { status: 404 });
  const { id, criado } = await dossieDoTituloSemOc(t);
  if (criado) {
    await prisma.auditLog
      .create({ data: { userId: (session.user as any)?.id ?? null, action: "DOSSIE_TITULO_SEM_OC_CRIADO", entityType: "DossieOC", entityId: id, metadata: JSON.stringify({ numTit: t.numTit, codFor: t.codFor }) } })
      .catch(() => {});
  }
  return NextResponse.json({ id, criado });
}
