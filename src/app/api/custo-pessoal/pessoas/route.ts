import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { negarSemModulo } from "@/lib/acesso/servidor";
import { logAudit } from "@/lib/auditLog";
import { IDS_COMPONENTES, totalComProLabore, totalDoRito, type Componentes } from "@/lib/custoPessoal/componentes";
import { custoRateado } from "@/lib/timesheet/servidor";

// A folha de um centro de custo (qualquer um com folha): quem compoe o total, pessoa a pessoa (nome, cargo e cada componente). `mes` (aaaa-mm) e' opcional: sem ele
// devolve todos os meses do centro. Dado sensivel: so' o modulo restrito "custo_pessoal" le, e cada abertura fica registrada na auditoria.
// Pessoa com timesheet aprovado aparece em cada centro em que lancou horas, com a parcela do custo dela (`pctTimesheet`, 0 a 1); sem timesheet aprovado, como sempre (null).
export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  const usuario = session?.user as any;
  const negado = await negarSemModulo(usuario, "custo_pessoal");
  if (negado) return negado;

  const url = new URL(req.url);
  const ccu = url.searchParams.get("ccu") ?? "";
  const mes = url.searchParams.get("mes");
  if (!/^\d{1,9}$/.test(ccu)) return NextResponse.json({ error: "Centro de custo inválido" }, { status: 400 });
  if (mes && !/^\d{4}-\d{2}$/.test(mes)) return NextResponse.json({ error: "Mês inválido (use aaaa-mm)" }, { status: 400 });

  const rateado = await custoRateado(prisma);
  const linhas = rateado.clt
    .filter((r) => r.linha.codccu === ccu && (!mes || r.linha.mes === mes))
    .sort((a, b) => a.linha.mes.localeCompare(b.linha.mes) || b.linha.total - a.linha.total || a.linha.nome.localeCompare(b.linha.nome));
  await logAudit({ userId: usuario?.id, action: "custo_pessoal.ver_folha", entityType: "CentroDeCusto", entityId: ccu, metadata: { mes: mes ?? "todos", pessoas: linhas.length } });
  const centavos = (v: number) => Math.round(v * 100) / 100;
  return NextResponse.json({
    pessoas: linhas.map((r) => {
      const l = r.linha;
      // linha dividida pelo timesheet: cada valor em centavos, e os totais saem desses valores (a linha confere com o que aparece nela)
      const c = Object.fromEntries(IDS_COMPONENTES.map((id) => [id, r.pct === null ? l[id] : centavos(l[id])])) as Componentes;
      return {
        mes: l.mes, matricula: l.matricula, nome: l.nome, cargo: l.cargo, situacao: l.situacao, dataSituacao: l.dataSituacao, admissao: l.admissao, origemCc: l.origemCc,
        salarioBase: r.pct === null ? l.salarioBase : centavos(l.salarioBase),
        ...c,
        total: r.pct === null ? l.total : totalDoRito(c),
        totalComProLabore: totalComProLabore(c),
        pctTimesheet: r.pct,
      };
    }),
  });
}
