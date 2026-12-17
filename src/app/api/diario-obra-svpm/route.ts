import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { negarSemModulo } from "@/lib/acesso/servidor";
import { mesValido } from "@/lib/diarioObra/rdo";
import { resumoDoMes } from "@/lib/diarioObra/servidor";

// Diario de Obra SVPM: os dias do mes que ja tem relatorio (o calendario pinta cada um). ?mes=AAAA-MM
export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  const negado = await negarSemModulo(session?.user as any, "diario_obra_svpm");
  if (negado) return negado;
  const mes = new URL(req.url).searchParams.get("mes");
  if (!mesValido(mes)) return NextResponse.json({ error: "Mês inválido (use AAAA-MM)." }, { status: 400 });
  return NextResponse.json({ mes, dias: await resumoDoMes(mes) });
}
