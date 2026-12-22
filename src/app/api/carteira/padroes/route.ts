import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CHAVE_PADROES, lerPadroes, validarPadroes } from "@/lib/carteira/regras";
import { autorizar, lerCorpo } from "@/lib/carteira/servidor";

export const dynamic = "force-dynamic";

// Padroes do "Virar projeto" (centro de custo, equipe, nucleo). Ficam no banco (Configuracao), nunca no codigo. So' o administrador altera.
export async function GET() {
  const a = await autorizar("ver");
  if (!a.ok) return a.resposta;
  const cfg = await prisma.configuracao.findUnique({ where: { chave: CHAVE_PADROES } });
  return NextResponse.json({ padroes: lerPadroes(cfg?.valor) });
}

export async function PUT(req: Request) {
  const a = await autorizar("editar");
  if (!a.ok) return a.resposta;
  if (a.usuario.role !== "ADMIN") return NextResponse.json({ error: "Só o administrador altera os padrões." }, { status: 403 });
  const v = validarPadroes(await lerCorpo(req));
  if (!v.ok) return NextResponse.json({ error: v.erros.join(" "), erros: v.erros }, { status: 422 });
  const { codccu, teamId, nucleoId } = v.dados;
  if (codccu && !(await prisma.contrato.findUnique({ where: { codccu }, select: { codccu: true } }))) return NextResponse.json({ error: "Centro de custo não encontrado." }, { status: 404 });
  if (teamId && !(await prisma.team.findUnique({ where: { id: teamId }, select: { id: true } }))) return NextResponse.json({ error: "Equipe não encontrada." }, { status: 404 });
  if (nucleoId && !(await prisma.nucleo.findUnique({ where: { id: nucleoId }, select: { id: true } }))) return NextResponse.json({ error: "Núcleo não encontrado." }, { status: 404 });
  await prisma.configuracao.upsert({
    where: { chave: CHAVE_PADROES },
    create: { chave: CHAVE_PADROES, valor: JSON.stringify(v.dados) },
    update: { valor: JSON.stringify(v.dados) },
  });
  return NextResponse.json({ padroes: v.dados });
}
