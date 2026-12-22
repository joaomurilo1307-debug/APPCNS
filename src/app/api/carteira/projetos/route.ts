import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { visibleProjectWhere } from "@/lib/permissions";
import { autorizar } from "@/lib/carteira/servidor";

export const dynamic = "force-dynamic";

// Projetos que a pessoa pode ver e que ainda nao estao em nenhum item da carteira: a lista do "Vincular a projeto existente".
export async function GET() {
  const a = await autorizar("editar");
  if (!a.ok) return a.resposta;
  const ligados = await prisma.carteiraItem.findMany({ where: { projectId: { not: null } }, select: { projectId: true } });
  const ids = ligados.map((l) => l.projectId).filter((x): x is string => !!x);
  const projetos = await prisma.project.findMany({
    where: { AND: [await visibleProjectWhere(a.usuario.id, a.usuario.role), ids.length ? { id: { notIn: ids } } : {}] },
    select: { id: true, name: true, status: true, team: { select: { name: true } } },
    orderBy: { name: "asc" },
    take: 500,
  });
  return NextResponse.json({ projetos: projetos.map((p) => ({ id: p.id, name: p.name, status: p.status, equipe: p.team.name })) });
}
