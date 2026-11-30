import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { negarSemModulo } from "@/lib/acesso/servidor";
import { codigosDoSenior } from "@/lib/acesso/vinculoSenior";

// Tela Minhas OCs: so' as OCs que a pessoa EMITIU na Senior (criadorCod = CODUSU vinculado a ela), da base sincronizada das aprovacoes.
const LIMITE = 300;

export async function GET() {
  const session = await getServerSession(authOptions);
  const usuario = session?.user as { id: string; role: string } | undefined;
  const negado = await negarSemModulo(usuario, "minhas_ocs");
  if (negado) return negado;

  const codigos = (await codigosDoSenior(usuario!.id)).map((c) => c.trim()).filter((c) => c && c !== "0");
  if (!codigos.length) return NextResponse.json({ ocs: [], semVinculoSenior: true });

  const ocs = await prisma.aprovacaoSenior.findMany({
    where: { criadorCod: { in: codigos } },
    orderBy: { dataEmissao: "desc" },
    take: LIMITE,
    select: { numOcp: true, codFil: true, dataEmissao: true, fornecedorNome: true, valor: true, situacaoAtual: true, contratoNome: true, codccu: true, descricao: true, aprovadoresPendentes: true },
  });
  const dossies = ocs.length
    ? await prisma.dossieOC.findMany({ where: { numOcp: { in: ocs.map((o) => o.numOcp) }, chave: { startsWith: "OC|" } }, select: { numOcp: true, _count: { select: { anexos: true } } } })
    : [];
  const anexosPorOc = new Map<string, number>();
  for (const d of dossies) if (d.numOcp) anexosPorOc.set(d.numOcp, (anexosPorOc.get(d.numOcp) ?? 0) + d._count.anexos);

  return NextResponse.json({ ocs: ocs.map((o) => ({ ...o, anexos: anexosPorOc.get(o.numOcp) ?? 0 })), limite: LIMITE, semVinculoSenior: false });
}
