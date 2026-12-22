import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { negarSemEdicao, negarSemModulo, podeEditarModulo } from "@/lib/acesso/servidor";
import { dataValida, normalizarRdo, problemasDoRdo } from "@/lib/diarioObra/rdo";
import { relatorioDoDia, salvarRelatorio } from "@/lib/diarioObra/servidor";

// Diario de Obra SVPM: o relatorio de UM dia (/api/diario-obra-svpm/AAAA-MM-DD). GET le (quem ve o modulo); PUT grava (quem edita).

export async function GET(_req: Request, { params }: { params: { data: string } }) {
  const session = await getServerSession(authOptions);
  const negado = await negarSemModulo(session?.user as any, "diario_obra_svpm");
  if (negado) return negado;
  if (!dataValida(params.data)) return NextResponse.json({ error: "Data inválida." }, { status: 400 });
  const podeEditar = await podeEditarModulo(session!.user as any, "diario_obra_svpm");
  return NextResponse.json({ ...(await relatorioDoDia(params.data)), podeEditar });
}

export async function PUT(req: Request, { params }: { params: { data: string } }) {
  const session = await getServerSession(authOptions);
  const negado = await negarSemEdicao(session?.user as any, "diario_obra_svpm");
  if (negado) return negado;
  if (!dataValida(params.data)) return NextResponse.json({ error: "Data inválida." }, { status: 400 });
  const corpo = await req.json().catch(() => null);
  if (!corpo || typeof corpo !== "object") return NextResponse.json({ error: "Relatório inválido." }, { status: 400 });
  const rdo = normalizarRdo(corpo);
  const problemas = problemasDoRdo(rdo);
  if (problemas.length) return NextResponse.json({ error: problemas.join(" ") }, { status: 422 });
  const user = session!.user as any;
  // "base": a versao que a tela tinha ao comecar a editar (null = nao havia relatorio). Sem ela, grava como antes.
  const base = corpo.base === null || typeof corpo.base === "string" ? (corpo.base as string | null) : undefined;
  const { conflito } = await salvarRelatorio(params.data, rdo, { id: user.id, nome: user.name ?? null }, base);
  const dia = { ...(await relatorioDoDia(params.data)), podeEditar: true };
  if (conflito) return NextResponse.json({ error: "Este relatório foi alterado por outra pessoa depois que você começou a editar.", conflito: true, dia }, { status: 409 });
  return NextResponse.json(dia);
}
