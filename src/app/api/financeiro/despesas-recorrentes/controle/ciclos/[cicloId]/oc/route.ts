import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { negarSemEdicao } from "@/lib/acesso/servidor";
import { hojeBR } from "@/lib/financeiro/alertas";
import { conferirOcDoMes, criarOcDoMes } from "@/lib/financeiro/ocRecorrentes";

// ESCREVE no Senior: { acao: "criar", valor, vencimento } cria a OC do mes (GravarOrdensCompra_8) e leva os arquivos ao dossie;
// { acao: "conferir" } rele o Senior quando a criacao ficou sem confirmacao. Rollback de uma OC criada: cancelar no Senior
// (tela de OC ou a mesma porta com tipoProcessamento=3).

export async function POST(req: Request, { params }: { params: { cicloId: string } }) {
  const session = await getServerSession(authOptions);
  const negado = await negarSemEdicao(session?.user as any, "despesas_recorrentes");
  if (negado) return negado;
  const user = session!.user as any;
  const b = (await req.json().catch(() => ({}))) as { acao?: string; valor?: number | string; vencimento?: string };
  const u = { id: user.id, nome: user.name };
  try {
    if (b.acao === "conferir") return NextResponse.json(await conferirOcDoMes(params.cicloId, u));
    if (b.acao !== "criar") return NextResponse.json({ error: "Ação inválida." }, { status: 422 });
    const valor = typeof b.valor === "string" ? Number(b.valor.replace(/\./g, "").replace(",", ".")) : Number(b.valor);
    const r = await criarOcDoMes(params.cicloId, { valor, vencimento: String(b.vencimento ?? "") }, hojeBR(), u);
    return NextResponse.json(r, { status: r.ok ? 201 : 422 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 422 });
  }
}
