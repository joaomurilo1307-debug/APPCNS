import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/auditLog";
import { negarSemEdicao, negarSemModulo, podeEditarModulo } from "@/lib/acesso/servidor";
import { NUCLEOS_ADM, nomeDoCentro } from "@/lib/custoPessoal/escopo";
import { validarEntradaPj } from "@/lib/pjs/pjs";
import { dataDoMes, paraTela, paraTelaPessoa } from "@/lib/pjs/tela";

// Aba PJs (so' o DP, modulo exclusivo "pjs_cadastro"): os prestadores PJ por mes. GET devolve todos os lancamentos, as pessoas definidas (com o fornecedor no Senior) e os centros de custo para escolher;
// POST inclui um lancamento. Corrigir e remover: /api/pjs/[id]. Copiar o mes anterior: /api/pjs/copiar. Pessoas definidas: /api/pjs/pessoas. A auditoria guarda quem mexeu e em que campo, sem nomes nem valores.
export async function GET() {
  const session = await getServerSession(authOptions);
  const usuario = session?.user as any;
  const negado = await negarSemModulo(usuario, "pjs_cadastro");
  if (negado) return negado;

  const [linhas, nomes, pessoas] = await Promise.all([
    prisma.pjCustoMes.findMany({ orderBy: [{ competencia: "asc" }, { codccu: "asc" }, { pessoa: "asc" }] }),
    prisma.custoPessoalMes.findMany({ distinct: ["codccu"], select: { codccu: true, nomeCentro: true } }),
    prisma.pjPessoa.findMany({ orderBy: { nome: "asc" } }),
  ]);
  const nomeDoSenior = new Map(nomes.map((n) => [n.codccu, n.nomeCentro]));
  const codigos = new Set([...NUCLEOS_ADM.map((n) => n.codccu), ...nomes.map((n) => n.codccu), ...linhas.map((l) => l.codccu)]);
  const centros = [...codigos]
    .map((codccu) => ({ codccu, nome: nomeDoCentro(codccu, nomeDoSenior.get(codccu)) }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  return NextResponse.json({ editar: await podeEditarModulo(usuario, "pjs_cadastro"), centros, linhas: linhas.map((l) => paraTela(l)), pessoas: pessoas.map((p) => paraTelaPessoa(p)) });
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  const usuario = session?.user as any;
  const negado = await negarSemEdicao(usuario, "pjs_cadastro");
  if (negado) return negado;

  const v = validarEntradaPj((await req.json().catch(() => null)) ?? {});
  if (!v.ok) return NextResponse.json({ error: v.erros.join(" "), erros: v.erros }, { status: 422 });
  const d = v.dados;
  const criada = await prisma.pjCustoMes.create({
    data: { competencia: dataDoMes(d.mes), pessoa: d.pessoa, fornecedor: d.fornecedor, codccu: d.codccu, valor: d.valor, referencia: d.referencia, semNota: d.semNota, criadoPor: usuario?.id ?? null, atualizadoPor: usuario?.id ?? null },
  });
  await logAudit({ userId: usuario?.id, action: "pj.criar", entityType: "PjCustoMes", entityId: criada.id, metadata: { mes: d.mes, codccu: d.codccu } });
  return NextResponse.json({ ok: true, linha: paraTela(criada) }, { status: 201 });
}
