import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { negarSemEdicao, negarSemModulo } from "@/lib/acesso/servidor";
import { dataValida } from "@/lib/diarioObra/rdo";
import { anexoDoDia, lerAnexo, removerAnexo } from "@/lib/diarioObra/servidor";

// GET abre a foto/croqui (quem ve o modulo); DELETE tira do dia e apaga do disco (quem edita).

export async function GET(_req: Request, { params }: { params: { data: string; anexoId: string } }) {
  const session = await getServerSession(authOptions);
  const negado = await negarSemModulo(session?.user as any, "diario_obra_svpm");
  if (negado) return negado;
  if (!dataValida(params.data)) return NextResponse.json({ error: "Data inválida." }, { status: 400 });
  const a = await anexoDoDia(params.data, params.anexoId);
  if (!a) return NextResponse.json({ error: "Arquivo não encontrado." }, { status: 404 });
  const bytes = await lerAnexo(a.caminho);
  if (!bytes) return NextResponse.json({ error: "Arquivo não está mais no disco." }, { status: 410 });
  return new NextResponse(new Uint8Array(bytes), {
    headers: { "Content-Type": a.tipo, "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(a.nome)}`, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600" },
  });
}

export async function DELETE(_req: Request, { params }: { params: { data: string; anexoId: string } }) {
  const session = await getServerSession(authOptions);
  const negado = await negarSemEdicao(session?.user as any, "diario_obra_svpm");
  if (negado) return negado;
  if (!dataValida(params.data)) return NextResponse.json({ error: "Data inválida." }, { status: 400 });
  const user = session!.user as any;
  const a = await removerAnexo(params.data, params.anexoId, { id: user.id, nome: user.name ?? null });
  if (!a) return NextResponse.json({ error: "Arquivo não encontrado." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
