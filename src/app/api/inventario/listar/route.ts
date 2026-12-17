import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { negarSemModulo } from "@/lib/acesso/servidor";

// Lista as respostas do inventario de equipamentos e licencas, mais recente primeiro. So' leitura; quem preenche e' o formulario publico
// (pagina no n8n). Tem dados pessoais (nome, e-mail e maquinas de cada colaborador): so' le quem tem o modulo "inventario" (ADMIN ou liberado
// em Usuarios > Acesso). Antes disso qualquer pessoa logada lia.
export async function GET() {
  const session = await getServerSession(authOptions);
  const negado = await negarSemModulo(session?.user as any, "inventario");
  if (negado) return negado;

  const respostas = await prisma.inventarioSubmissao.findMany({ orderBy: { criadoEm: "desc" } });
  return NextResponse.json({ respostas });
}
