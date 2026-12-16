import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/auditLog";
import { negarSemEdicao } from "@/lib/acesso/servidor";
import { MES_PJ } from "@/lib/pjs/pjs";
import { dataDoMes } from "@/lib/pjs/tela";

// Copia os PJ de um mes para outro (o mes de destino tem que estar vazio). Linhas com valor zero (distrato) nao sao copiadas e a referencia so' segue quando e' "Mensalista":
// o DP corrige o resto na tela. So' o modulo exclusivo "pjs_cadastro" com nivel EDITAR.
export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  const usuario = session?.user as any;
  const negado = await negarSemEdicao(usuario, "pjs_cadastro");
  if (negado) return negado;

  const corpo = (await req.json().catch(() => null)) ?? {};
  const de = typeof corpo.de === "string" ? corpo.de : "";
  const para = typeof corpo.para === "string" ? corpo.para : "";
  if (!MES_PJ.test(de) || !MES_PJ.test(para) || de === para) return NextResponse.json({ error: "Informe dois meses diferentes (aaaa-mm)." }, { status: 422 });

  const [origem, jaTem] = await Promise.all([
    prisma.pjCustoMes.findMany({ where: { competencia: dataDoMes(de), valor: { gt: 0 } } }),
    prisma.pjCustoMes.count({ where: { competencia: dataDoMes(para) } }),
  ]);
  if (jaTem > 0) return NextResponse.json({ error: "O mês de destino já tem lançamentos. Corrija ou remova por lá." }, { status: 409 });
  if (origem.length === 0) return NextResponse.json({ error: "O mês de origem não tem lançamentos com valor para copiar." }, { status: 422 });

  const criados = await prisma.pjCustoMes.createMany({
    data: origem.map((l) => ({
      competencia: dataDoMes(para), pessoa: l.pessoa, fornecedor: l.fornecedor, codccu: l.codccu, valor: l.valor,
      referencia: l.referencia && /^mensalista$/i.test(l.referencia) ? l.referencia : null, semNota: l.semNota, criadoPor: usuario?.id ?? null, atualizadoPor: usuario?.id ?? null,
    })),
  });
  await logAudit({ userId: usuario?.id, action: "pj.copiar_mes", entityType: "PjCustoMes", metadata: { de, para, linhas: criados.count } });
  return NextResponse.json({ ok: true, copiados: criados.count });
}
