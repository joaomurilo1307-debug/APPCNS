import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ajustarSchema, autorizar, ORIGEM_RE, statusAoRetomar } from "@/lib/integracaoInovacao";

export const dynamic = "force-dynamic";

// Ajuste vindo do Painel do Nucleo de Inovacao depois que o projeto ja' existe. So' dois campos: horizonte e stand by (PAUSADO).
// Tarefas, prazo, status real e equipe continuam sendo do app: nada disso e' aceito aqui.
export async function PATCH(req: Request, { params }: { params: { origem: string } }) {
  const aut = autorizar(req.headers.get("x-inovacao-key"), process.env);
  if (!aut.ok) return NextResponse.json({ ok: false, erro: aut.erro }, { status: aut.status });

  let origem = params.origem;
  try { origem = decodeURIComponent(origem); } catch { /* mantem como veio; a validacao abaixo recusa */ }
  if (!ORIGEM_RE.test(origem)) return NextResponse.json({ ok: false, erro: "origem invalida" }, { status: 400 });

  const parsed = ajustarSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, erro: "dados invalidos", detalhes: parsed.error.flatten() }, { status: 422 });
  const { horizonte, standby } = parsed.data;

  const p = await prisma.project.findUnique({ where: { origemExterna: origem }, select: { id: true, status: true, ownerId: true } });
  if (!p) return NextResponse.json({ ok: false, erro: "projeto nao encontrado" }, { status: 404 });
  if (p.status === "CONCLUIDO") return NextResponse.json({ ok: false, erro: "projeto concluido nao e' alterado pela ponte" }, { status: 409 });

  const data: { horizon?: "H1" | "H2" | "H3" | null; status?: "PAUSADO" | "EM_ANDAMENTO" | "PLANEJADO" } = {};
  if (horizonte !== undefined) data.horizon = horizonte;
  if (standby === true && p.status !== "PAUSADO") data.status = "PAUSADO";
  if (standby === false && p.status === "PAUSADO") {
    const iniciadas = await prisma.task.count({ where: { projectId: p.id, status: { not: "A_FAZER" } } });
    data.status = statusAoRetomar(iniciadas > 0);
  }
  if (!Object.keys(data).length) return NextResponse.json({ ok: true, alterado: false, status: p.status });

  const novo = await prisma.project.update({ where: { id: p.id }, data, select: { status: true, horizon: true } });
  await prisma.auditLog.create({ data: { userId: p.ownerId, action: "PROJETO_AJUSTADO_PAINEL_INOVACAO", entityType: "Project", entityId: p.id, metadata: JSON.stringify({ origem, ...data }) } });
  return NextResponse.json({ ok: true, alterado: true, status: novo.status, horizonte: novo.horizon });
}
