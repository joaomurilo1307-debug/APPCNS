import { NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { negarSemEdicao, negarSemModulo } from "@/lib/acesso/servidor";
import { prisma } from "@/lib/prisma";
import { UPLOAD_DIR } from "@/lib/uploadValidation";
import { removerArquivo } from "@/lib/financeiro/documentosRecorrentes";

// GET abre o arquivo (quem ve o modulo); DELETE tira do mes e apaga do disco (quem edita).

export async function GET(_req: Request, { params }: { params: { cicloId: string; anexoId: string } }) {
  const session = await getServerSession(authOptions);
  const negado = await negarSemModulo(session?.user as any, "despesas_recorrentes");
  if (negado) return negado;
  const a = await prisma.despesaRecorrenteAnexo.findFirst({ where: { id: params.anexoId, cicloId: params.cicloId } });
  if (!a) return NextResponse.json({ error: "Arquivo não encontrado." }, { status: 404 });
  const bytes = await readFile(path.join(UPLOAD_DIR, a.caminho)).catch(() => null);
  if (!bytes) return NextResponse.json({ error: "Arquivo não está mais no disco." }, { status: 410 });
  return new NextResponse(new Uint8Array(bytes), {
    headers: { "Content-Type": a.tipo, "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(a.nome)}`, "X-Content-Type-Options": "nosniff" },
  });
}

export async function DELETE(_req: Request, { params }: { params: { cicloId: string; anexoId: string } }) {
  const session = await getServerSession(authOptions);
  const negado = await negarSemEdicao(session?.user as any, "despesas_recorrentes");
  if (negado) return negado;
  const a = await removerArquivo(params.cicloId, params.anexoId);
  if (!a) return NextResponse.json({ error: "Arquivo não encontrado." }, { status: 404 });
  await prisma.auditLog.create({ data: { userId: (session!.user as any).id, action: "DESPESA_RECORRENTE_DOC_REMOVIDO", entityType: "DespesaRecorrenteCiclo", entityId: params.cicloId, metadata: JSON.stringify({ nome: a.nome, bytes: a.bytes }) } });
  return NextResponse.json({ ok: true });
}
