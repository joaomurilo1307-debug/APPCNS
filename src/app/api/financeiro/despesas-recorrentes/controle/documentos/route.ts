import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { negarSemEdicao } from "@/lib/acesso/servidor";
import { hojeBR } from "@/lib/financeiro/alertas";
import { verificarDocumentos } from "@/lib/financeiro/documentosRecorrentes";

// "Buscar documentos agora": o mesmo que o agendador faz uma vez por dia (le Senior/eDocs, vincula e avisa). Nao escreve no Senior.

export async function POST() {
  const session = await getServerSession(authOptions);
  const negado = await negarSemEdicao(session?.user as any, "despesas_recorrentes");
  if (negado) return negado;
  try {
    return NextResponse.json(await verificarDocumentos(hojeBR()));
  } catch (e) {
    return NextResponse.json({ error: `Busca não concluída: ${(e as Error).message}` }, { status: 502 });
  }
}
