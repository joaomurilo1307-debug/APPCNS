import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { autorizar } from "@/lib/carteira/servidor";

export const dynamic = "force-dynamic";

// Copia da carteira (itens + historico) em JSON: o backup que se faz antes de reverter o modulo. So' o administrador.
export async function GET() {
  const a = await autorizar("ver");
  if (!a.ok) return a.resposta;
  if (a.usuario.role !== "ADMIN") return NextResponse.json({ error: "Só o administrador exporta a cópia." }, { status: 403 });
  const [itens, registros] = await Promise.all([
    prisma.carteiraItem.findMany({ orderBy: { numero: "asc" } }),
    prisma.carteiraRegistro.findMany({ orderBy: { criadoEm: "asc" } }),
  ]);
  const corpo = JSON.stringify({ geradoEm: new Date().toISOString(), itens, registros }, null, 2);
  return new NextResponse(corpo, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="carteira-copia-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
