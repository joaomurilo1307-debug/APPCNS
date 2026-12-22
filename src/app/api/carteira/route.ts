import { NextResponse } from "next/server";
import { autorizar, carregarCarga } from "@/lib/carteira/servidor";

export const dynamic = "force-dynamic";

// Carteira de projetos do Nucleo: tudo que a tela precisa (itens, pessoas, andamento dos projetos ligados que a pessoa pode ver, atividade, padroes).
export async function GET() {
  const a = await autorizar("ver");
  if (!a.ok) return a.resposta;
  return NextResponse.json(await carregarCarga(a.usuario));
}
