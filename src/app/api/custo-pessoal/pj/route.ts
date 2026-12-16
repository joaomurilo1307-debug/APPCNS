import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { negarSemModulo } from "@/lib/acesso/servidor";
import { logAudit } from "@/lib/auditLog";
import { MES_PJ } from "@/lib/pjs/pjs";
import { custoRateado } from "@/lib/timesheet/servidor";

// Os prestadores PJ de um centro de custo (quem compoe o valor de PJ do centro), para a tela Custo de pessoal. Mesmo modulo restrito "custo_pessoal" da folha CLT;
// cada abertura com PJ fica registrada na auditoria. O cadastro e a edicao ficam na aba PJs (modulo "pjs_cadastro").
// PJ com timesheet aprovado no mes aparece em cada centro em que lancou horas, com a parcela do valor (`pctTimesheet`, 0 a 1); sem timesheet aprovado, como o DP lancou (null).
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

  const rateado = await custoRateado(prisma);
  const linhas = rateado.pj
    .filter((r) => r.linha.codccu === ccu && (!mes || r.linha.mes === mes))
    .sort((a, b) => a.linha.mes.localeCompare(b.linha.mes) || b.linha.valor - a.linha.valor || a.linha.pessoa.localeCompare(b.linha.pessoa));
  if (linhas.length) await logAudit({ userId: usuario?.id, action: "custo_pessoal.ver_pj", entityType: "CentroDeCusto", entityId: ccu, metadata: { mes: mes ?? "todos", pessoas: linhas.length } });
  const centavos = (v: number) => Math.round(v * 100) / 100;
  return NextResponse.json({
    pj: linhas.map((r) => ({ mes: r.linha.mes, pessoa: r.linha.pessoa, fornecedor: r.linha.fornecedor, referencia: r.linha.referencia, semNota: r.linha.semNota, valor: r.pct === null ? r.linha.valor : centavos(r.linha.valor), pctTimesheet: r.pct })),
  });
}
