import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/auditLog";
import { MES_PJ, centavosPj, validarEntradaPj, type DadosPj } from "@/lib/pjs/pjs";
import { dataDoMes, mesDaCompetencia } from "@/lib/pjs/tela";

// Carga INICIAL dos PJ a partir das planilhas mensais do DP (feita fora, com a mesma chave das outras cargas: x-sync-key). Depois disso o DP mexe pela aba PJs.
// NAO sobrescreve o que o DP ja lancou: mes que ja tem lancamentos e' recusado (409), a menos que `substituir: true`. `totais` (mes -> "TOTAL GERAL DA FOLHA PJ"
// da planilha) confere a soma de cada mes: se nao bater, a carga inteira e' recusada (422). GET (mesma chave) devolve linhas e total por mes.

const itemSchema = z.object({
  mes: z.string().regex(MES_PJ),
  pessoa: z.string(),
  fornecedor: z.string().nullable().optional(),
  codccu: z.string(),
  valor: z.number().finite(),
  referencia: z.string().nullable().optional(),
  semNota: z.boolean().optional(),
});
const bodySchema = z.object({
  meses: z.array(z.string().regex(MES_PJ)).min(1).max(12),
  itens: z.array(itemSchema).min(1).max(3000),
  totais: z.record(z.string(), z.number()).optional(),
  substituir: z.boolean().optional(),
});

const chaveValida = (req: Request) => {
  const chave = req.headers.get("x-sync-key");
  return !!chave && chave === process.env.SENIOR_SYNC_KEY;
};

export async function POST(req: Request) {
  if (!chaveValida(req)) return NextResponse.json({ error: "Nao autorizado" }, { status: 401 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Payload invalido", detalhes: parsed.error.flatten() }, { status: 422 });
  const { meses, itens, totais, substituir } = parsed.data;

  const problemas: string[] = [];
  const validos: (DadosPj | null)[] = itens.map((i, n) => {
    if (!meses.includes(i.mes)) problemas.push(`item ${n + 1}: mes ${i.mes} fora da lista de meses enviada`);
    const v = validarEntradaPj(i);
    if (!v.ok) problemas.push(`item ${n + 1}: ${v.erros.join(" ")}`);
    return v.ok ? v.dados : null;
  });
  if (problemas.length) return NextResponse.json({ error: "Carga recusada: dados inconsistentes", problemas: problemas.slice(0, 30), total: problemas.length }, { status: 422 });
  const dados = validos.filter((d): d is DadosPj => d !== null);

  const divergentes: { mes: string; soma: number; planilha: number }[] = [];
  for (const [mes, planilha] of Object.entries(totais ?? {})) {
    const soma = centavosPj(dados.filter((d) => d.mes === mes).reduce((s, d) => s + d.valor, 0));
    if (Math.abs(soma - planilha) > 0.02) divergentes.push({ mes, soma, planilha });
  }
  if (divergentes.length) return NextResponse.json({ error: "Carga recusada: a soma dos itens nao bate com o total da planilha", divergentes }, { status: 422 });

  const datas = meses.map(dataDoMes);
  const existentes = await prisma.pjCustoMes.groupBy({ by: ["competencia"], where: { competencia: { in: datas } }, _count: { id: true } });
  if (existentes.length && !substituir) {
    return NextResponse.json({ error: "Carga recusada: o mes ja tem lancamentos do DP (use substituir=true para trocar)", mesesComLancamentos: existentes.map((e) => mesDaCompetencia(e.competencia)).sort() }, { status: 409 });
  }

  const [apagados, criados] = await prisma.$transaction([
    prisma.pjCustoMes.deleteMany({ where: { competencia: { in: datas } } }),
    prisma.pjCustoMes.createMany({
      data: dados.map((d) => ({ competencia: dataDoMes(d.mes), pessoa: d.pessoa, fornecedor: d.fornecedor, codccu: d.codccu, valor: d.valor, referencia: d.referencia, semNota: d.semNota, criadoPor: null, atualizadoPor: null })),
    }),
  ]);
  await logAudit({ action: "pj.carga", entityType: "PjCustoMes", metadata: { meses, apagados: apagados.count, gravados: criados.count } });
  return NextResponse.json({ ok: true, meses, apagados: apagados.count, gravados: criados.count });
}

export async function GET(req: Request) {
  if (!chaveValida(req)) return NextResponse.json({ error: "Nao autorizado" }, { status: 401 });
  const por = await prisma.pjCustoMes.groupBy({ by: ["competencia"], _sum: { valor: true }, _count: { id: true }, orderBy: { competencia: "asc" } });
  return NextResponse.json({ meses: por.map((p) => ({ mes: mesDaCompetencia(p.competencia), linhas: p._count.id, total: centavosPj(p._sum.valor ?? 0) })) });
}
