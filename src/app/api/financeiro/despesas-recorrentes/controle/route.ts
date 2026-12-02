import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { negarSemEdicao, negarSemModulo, podeEditarModulo } from "@/lib/acesso/servidor";
import { prisma } from "@/lib/prisma";
import { hojeBR } from "@/lib/financeiro/alertas";
import { somaMeses } from "@/lib/financeiro/recorrentes";
import { validarCadastro } from "@/lib/financeiro/despesasRecorrentes";

// Controle de despesas recorrentes: GET lista o cadastro com os meses (ciclos) de 3 meses atras a 12 a frente;
// POST cadastra uma despesa. Nada aqui escreve no Senior (a PRV sai em [id]/previsoes).

export async function GET() {
  const session = await getServerSession(authOptions);
  const negado = await negarSemModulo(session?.user as any, "despesas_recorrentes");
  if (negado) return negado;
  const hoje = hojeBR();
  const mes = hoje.slice(0, 7);
  const despesas = await prisma.despesaRecorrente.findMany({
    orderBy: [{ ativa: "desc" }, { descricao: "asc" }],
    include: { ciclos: { where: { competencia: { gte: somaMeses(mes, -3), lte: somaMeses(mes, 11) } }, orderBy: { competencia: "asc" }, include: { anexos: { select: { id: true, nome: true, bytes: true, criadoPorNome: true, criadoEm: true }, orderBy: { criadoEm: "asc" } } } } },
  });
  return NextResponse.json({ hoje, podeEditar: await podeEditarModulo(session!.user as any, "despesas_recorrentes"), despesas: despesas.map((d) => ({ ...d, rateio: JSON.parse(d.rateio), ciclos: d.ciclos.map((c) => ({ ...c, candidatos: c.candidatos ? JSON.parse(c.candidatos) : [] })) })) });
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  const negado = await negarSemEdicao(session?.user as any, "despesas_recorrentes");
  if (negado) return negado;
  const v = validarCadastro(await req.json().catch(() => null));
  if (!v.ok) return NextResponse.json({ error: v.erro }, { status: 422 });
  const user = session!.user as any;
  try {
    const d = await prisma.despesaRecorrente.create({ data: { ...v.dados, rateio: JSON.stringify(v.dados.rateio), criadoPorId: user.id } });
    await prisma.auditLog.create({ data: { userId: user.id, action: "DESPESA_RECORRENTE_CRIADA", entityType: "DespesaRecorrente", entityId: d.id, metadata: JSON.stringify(v.dados) } });
    return NextResponse.json({ ok: true, id: d.id });
  } catch (e: any) {
    if (e?.code === "P2002") return NextResponse.json({ error: "Já existe despesa com esta série (ou esta série do Senior já está cadastrada)." }, { status: 409 });
    throw e;
  }
}
