import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { negarSemEdicao } from "@/lib/acesso/servidor";
import { modeloDaUltimaOc } from "@/lib/financeiro/ocRecorrentes";

// Dados da ultima OC de servico do fornecedor (so' leitura), para preencher servico/condicao/forma no cadastro.

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  const negado = await negarSemEdicao(session?.user as any, "despesas_recorrentes");
  if (negado) return negado;
  const codFor = (new URL(req.url).searchParams.get("codFor") ?? "").replace(/\D/g, "");
  try {
    const m = await modeloDaUltimaOc(codFor);
    return m ? NextResponse.json(m) : NextResponse.json({ error: "Nenhuma OC de serviço deste fornecedor no Senior." }, { status: 404 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
