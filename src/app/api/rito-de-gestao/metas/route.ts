import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/auditLog";
import { negarSemEdicao, negarSemModulo, podeEditarModulo } from "@/lib/acesso/servidor";
import { anoValido, chaveDasMetas, lerMetasGravadas, serializarMetas, validarMetas } from "@/lib/rito/metas";

export const dynamic = "force-dynamic";

// Metas do Rito de Gestao: uma ficha por ano, gravada em `Configuracao` (chave rito_gestao:metas:<ano>). Ver: qualquer pessoa com o modulo; gravar: so' quem tem o nivel EDITAR.
export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  const usuario = session?.user as any;
  const negado = await negarSemModulo(usuario, "rito_gestao");
  if (negado) return negado;

  const ano = Number(new URL(req.url).searchParams.get("ano"));
  if (!anoValido(ano)) return NextResponse.json({ error: "Ano inválido." }, { status: 400 });
  const linha = await prisma.configuracao.findUnique({ where: { chave: chaveDasMetas(ano) } });
  const podeEditar = await podeEditarModulo(usuario, "rito_gestao");
  return NextResponse.json({ metas: lerMetasGravadas(linha?.valor, ano), podeEditar }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PUT(req: Request) {
  const session = await getServerSession(authOptions);
  const usuario = session?.user as any;
  const negado = await negarSemEdicao(usuario, "rito_gestao");
  if (negado) return negado;

  const corpo = await req.json().catch(() => null);
  const v = validarMetas(corpo);
  if (!v.ok) return NextResponse.json({ error: v.erro }, { status: 422 });

  const chave = chaveDasMetas(v.metas.ano);
  const agora = new Date().toISOString();
  const quem: string | null = usuario?.name || usuario?.email || null;
  const valor = serializarMetas(v.metas, agora, quem);
  await prisma.configuracao.upsert({ where: { chave }, create: { chave, valor }, update: { valor } });
  await logAudit({ userId: usuario?.id, action: "rito_gestao.metas.gravar", entityType: "Configuracao", entityId: chave, metadata: { ano: v.metas.ano } });
  return NextResponse.json({ ok: true, metas: { ...v.metas, atualizadoEm: agora, atualizadoPor: quem } });
}
