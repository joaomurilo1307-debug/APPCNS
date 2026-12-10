import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { modulosParaMenu } from "@/lib/acesso/servidor";
import { ocultaTelaContestacoes } from "@/lib/contestacoesServidor";
import { prisma } from "@/lib/prisma";

// Modulos que a pessoa logada enxerga (menu e tela inicial). A regra esta em src/lib/acesso/catalogo.ts; os modulos por centro de custo
// (contratos, custos, medicao, previsao, P0) so' aparecem para quem tem ao menos um centro de custo liberado.
// "ocultar": telas (enderecos do menu) que ficam escondidas para esta pessoa mesmo com o modulo liberado (hoje so' /contestacoes, pela
// configuracao "menu.ocultar.contestacoes").
export async function GET() {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user?.id) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  const [modulos, perfil] = await Promise.all([
    modulosParaMenu(user),
    prisma.user.findUnique({ where: { id: user.id }, select: { escopoProjetos: true, email: true } }),
  ]);
  const ocultar = (await ocultaTelaContestacoes(user, perfil?.email)) ? ["/contestacoes"] : [];
  return NextResponse.json({ modulos, escopoProjetos: perfil?.escopoProjetos ?? "PROPRIOS", ocultar });
}
