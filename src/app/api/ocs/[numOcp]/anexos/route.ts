import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { LIMITES_ANEXO, incluirAnexo, listarAnexos } from "@/lib/dossie/anexos";
import { acessoAosAnexosDaOc, dossieDaOc, dossieParaAnexar, numeroDeOcValido } from "@/lib/acesso/anexosOc";

// Anexos de uma OC pelo NUMERO (tela Minhas OCs e telas de aprovacao). Sao os anexos do dossie da OC: funcionam antes do dossie existir.
// Regras de quem ve / inclui / remove em src/lib/acesso/anexosOc.ts.

async function sessao() {
  const session = await getServerSession(authOptions);
  return session?.user as { id: string; role: string; name?: string | null } | undefined;
}

export async function GET(_req: Request, { params }: { params: { numOcp: string } }) {
  const usuario = await sessao();
  if (!usuario) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (!numeroDeOcValido(params.numOcp)) return NextResponse.json({ error: "OC inválida." }, { status: 400 });
  const acesso = await acessoAosAnexosDaOc(usuario, params.numOcp);
  if (!acesso.ver) return NextResponse.json({ error: "Sem permissão para os anexos desta OC" }, { status: 403 });

  const dossie = await dossieDaOc(params.numOcp);
  const anexos = dossie ? await listarAnexos(dossie.id) : [];
  const ids = anexos.map((a) => a.id);
  const autores = ids.length ? await prisma.dossieAnexo.findMany({ where: { id: { in: ids } }, select: { id: true, criadoPorId: true } }) : [];
  const meus = new Set(autores.filter((a) => a.criadoPorId === usuario.id).map((a) => a.id));
  return NextResponse.json({
    anexos: anexos.map((a) => ({ ...a, podeRemover: acesso.removerQualquer || (acesso.incluir && meus.has(a.id)) })),
    podeIncluir: acesso.incluir,
    temDossie: !!dossie?.arquivoPath,
    limites: LIMITES_ANEXO,
  });
}

export async function POST(req: Request, { params }: { params: { numOcp: string } }) {
  const usuario = await sessao();
  if (!usuario) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (!numeroDeOcValido(params.numOcp)) return NextResponse.json({ error: "OC inválida." }, { status: 400 });
  const acesso = await acessoAosAnexosDaOc(usuario, params.numOcp);
  if (!acesso.incluir) return NextResponse.json({ error: "Só quem emitiu a OC (ou o financeiro) pode anexar documentos" }, { status: 403 });

  const form = await req.formData().catch(() => null);
  const arquivos = (form?.getAll("arquivos") ?? []).filter((f): f is File => typeof f === "object" && f !== null && "arrayBuffer" in f);
  if (!arquivos.length) return NextResponse.json({ error: "Nenhum arquivo enviado." }, { status: 422 });

  let dossie: { id: string };
  try {
    dossie = await dossieParaAnexar(params.numOcp);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }

  const resultado: { nome: string; ok: boolean; erro?: string }[] = [];
  for (const arquivo of arquivos) {
    try {
      const anexo = await incluirAnexo(dossie.id, { nome: arquivo.name, bytes: new Uint8Array(await arquivo.arrayBuffer()) }, { id: usuario.id, nome: usuario.name });
      resultado.push({ nome: arquivo.name, ok: true });
      await prisma.auditLog
        .create({ data: { userId: usuario.id, action: "DOSSIE_ANEXO_INCLUIDO", entityType: "DossieOC", entityId: dossie.id, metadata: JSON.stringify({ numOcp: params.numOcp, anexoId: anexo.id, nome: anexo.nome, tipo: anexo.tipo, bytes: anexo.bytes, tela: "minhas-ocs" }) } })
        .catch(() => {});
    } catch (e) {
      resultado.push({ nome: arquivo.name, ok: false, erro: e instanceof Error ? e.message : String(e) });
    }
  }
  const incluidos = resultado.filter((r) => r.ok).length;
  return NextResponse.json({ resultado }, { status: incluidos ? 201 : 422 });
}
