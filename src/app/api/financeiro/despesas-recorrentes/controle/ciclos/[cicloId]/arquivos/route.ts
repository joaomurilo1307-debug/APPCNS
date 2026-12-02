import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { negarSemEdicao } from "@/lib/acesso/servidor";
import { prisma } from "@/lib/prisma";
import { enviarDocumento } from "@/lib/financeiro/documentosRecorrentes";

// Envio do documento do mes (NF, fatura, boleto, guia): campo "arquivos" (um ou mais) + numero/valor/emissao opcionais.

export async function POST(req: Request, { params }: { params: { cicloId: string } }) {
  const session = await getServerSession(authOptions);
  const negado = await negarSemEdicao(session?.user as any, "despesas_recorrentes");
  if (negado) return negado;
  const user = session!.user as any;
  const form = await req.formData().catch(() => null);
  const arquivos = (form?.getAll("arquivos") ?? []).filter((f): f is File => typeof f === "object" && f !== null && "arrayBuffer" in f);
  const txt = (k: string) => String(form?.get(k) ?? "").trim();
  const valor = txt("valor") ? Number(txt("valor").replace(/\./g, "").replace(",", ".")) : undefined;
  try {
    const resultado = await enviarDocumento(
      params.cicloId,
      await Promise.all(arquivos.map(async (f) => ({ nome: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))),
      { numero: txt("numero") || undefined, valor, emissao: txt("emissao") || undefined },
      { id: user.id, nome: user.name }
    );
    const ok = resultado.filter((r) => r.ok).length;
    if (ok) await prisma.auditLog.create({ data: { userId: user.id, action: "DESPESA_RECORRENTE_DOC_ENVIADO", entityType: "DespesaRecorrenteCiclo", entityId: params.cicloId, metadata: JSON.stringify(resultado) } });
    return NextResponse.json({ resultado }, { status: ok ? 201 : 422 });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 422 });
  }
}
