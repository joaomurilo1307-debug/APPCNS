import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { readFile } from "fs/promises";
import path from "path";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { UPLOAD_DIR } from "@/lib/uploadValidation";
import { removerAnexo } from "@/lib/dossie/anexos";
import { acessoAosAnexosDaOc, dossieDaOc, numeroDeOcValido } from "@/lib/acesso/anexosOc";

// Um anexo da OC: abre o arquivo (GET) ou tira do dossie (DELETE). O emissor so' remove o que ele mesmo anexou.

async function anexoDaOc(numOcp: string, anexoId: string) {
  const dossie = await dossieDaOc(numOcp);
  if (!dossie) return null;
  return prisma.dossieAnexo.findFirst({ where: { id: anexoId, dossieId: dossie.id } });
}

export async function GET(_req: Request, { params }: { params: { numOcp: string; anexoId: string } }) {
  const session = await getServerSession(authOptions);
  const usuario = session?.user as { id: string; role: string } | undefined;
  if (!usuario) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (!numeroDeOcValido(params.numOcp)) return NextResponse.json({ error: "OC inválida." }, { status: 400 });
  if (!(await acessoAosAnexosDaOc(usuario, params.numOcp)).ver) return NextResponse.json({ error: "Sem permissão para os anexos desta OC" }, { status: 403 });
  const anexo = await anexoDaOc(params.numOcp, params.anexoId);
  if (!anexo) return NextResponse.json({ error: "Anexo não encontrado" }, { status: 404 });
  let bytes: Buffer;
  try {
    bytes = await readFile(path.join(UPLOAD_DIR, anexo.caminho));
  } catch {
    return NextResponse.json({ error: "Arquivo não encontrado em disco" }, { status: 404 });
  }
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": anexo.tipo,
      "Content-Disposition": `inline; filename="${encodeURIComponent(anexo.nome)}"`,
      "Content-Length": String(bytes.length),
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function DELETE(_req: Request, { params }: { params: { numOcp: string; anexoId: string } }) {
  const session = await getServerSession(authOptions);
  const usuario = session?.user as { id: string; role: string } | undefined;
  if (!usuario) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (!numeroDeOcValido(params.numOcp)) return NextResponse.json({ error: "OC inválida." }, { status: 400 });
  const acesso = await acessoAosAnexosDaOc(usuario, params.numOcp);
  const anexo = await anexoDaOc(params.numOcp, params.anexoId);
  if (!acesso.ver || !anexo) return NextResponse.json({ error: "Anexo não encontrado" }, { status: 404 });
  if (!(acesso.removerQualquer || (acesso.incluir && anexo.criadoPorId === usuario.id))) {
    return NextResponse.json({ error: "Você só pode remover os anexos que você mesmo incluiu" }, { status: 403 });
  }
  await removerAnexo(anexo.dossieId, anexo.id);
  await prisma.auditLog
    .create({ data: { userId: usuario.id, action: "DOSSIE_ANEXO_REMOVIDO", entityType: "DossieOC", entityId: anexo.dossieId, metadata: JSON.stringify({ numOcp: params.numOcp, anexoId: anexo.id, nome: anexo.nome, tipo: anexo.tipo, bytes: anexo.bytes, tela: "minhas-ocs" }) } })
    .catch(() => {});
  return NextResponse.json({ ok: true });
}
