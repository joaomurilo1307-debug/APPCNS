import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { negarSemEdicao } from "@/lib/acesso/servidor";
import { dataValida } from "@/lib/diarioObra/rdo";
import { anexarArquivos } from "@/lib/diarioObra/servidor";

// Croqui e registro fotografico do dia: campo "arquivos" (um ou mais, JPG/PNG/PDF) + "legenda" opcional.
export async function POST(req: Request, { params }: { params: { data: string } }) {
  const session = await getServerSession(authOptions);
  const negado = await negarSemEdicao(session?.user as any, "diario_obra_svpm");
  if (negado) return negado;
  if (!dataValida(params.data)) return NextResponse.json({ error: "Data inválida." }, { status: 400 });
  const form = await req.formData().catch(() => null);
  const arquivos = (form?.getAll("arquivos") ?? []).filter((f): f is File => typeof f === "object" && f !== null && "arrayBuffer" in f);
  if (!arquivos.length) return NextResponse.json({ error: "Nenhum arquivo enviado." }, { status: 400 });
  const user = session!.user as any;
  const resultado = await anexarArquivos(
    params.data,
    await Promise.all(arquivos.map(async (f) => ({ nome: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))),
    String(form?.get("legenda") ?? ""),
    { id: user.id, nome: user.name ?? null }
  );
  return NextResponse.json({ resultado }, { status: resultado.some((r) => r.ok) ? 201 : 422 });
}
