import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { negarSemModulo } from "@/lib/acesso/servidor";
import { logAudit } from "@/lib/auditLog";
import { MES_PJ } from "@/lib/pjs/pjs";
import { dataDoMes, mesDaCompetencia } from "@/lib/pjs/tela";

// Os prestadores PJ de um centro de custo (quem compoe o valor de PJ do centro), para a tela Custo de pessoal. Mesmo modulo restrito "custo_pessoal" da folha CLT;
// cada abertura com PJ fica registrada na auditoria. O cadastro e a edicao ficam na aba PJs (modulo "pjs_cadastro").
export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  const usuario = session?.user as any;
  const negado = await negarSemModulo(usuario, "custo_pessoal");
  if (negado) return negado;

  const url = new URL(req.url);
  const ccu = url.searchParams.get("ccu") ?? "";
  const mes = url.searchParams.get("mes");
  if (!/^\d{1,9}$/.test(ccu)) return NextResponse.json({ error: "Centro de custo inválido" }, { status: 400 });
  if (mes && !MES_PJ.test(mes)) return NextResponse.json({ error: "Mês inválido (use aaaa-mm)" }, { status: 400 });

  const linhas = await prisma.pjCustoMes.findMany({
    where: { codccu: ccu, ...(mes ? { competencia: dataDoMes(mes) } : {}) },
    orderBy: [{ competencia: "asc" }, { valor: "desc" }, { pessoa: "asc" }],
  });
  if (linhas.length) await logAudit({ userId: usuario?.id, action: "custo_pessoal.ver_pj", entityType: "CentroDeCusto", entityId: ccu, metadata: { mes: mes ?? "todos", pessoas: linhas.length } });
  return NextResponse.json({
    pj: linhas.map((l) => ({ mes: mesDaCompetencia(l.competencia), pessoa: l.pessoa, fornecedor: l.fornecedor, referencia: l.referencia, semNota: l.semNota, valor: l.valor })),
  });
}
