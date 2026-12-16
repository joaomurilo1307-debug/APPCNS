import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/auditLog";
import { negarSemEdicao } from "@/lib/acesso/servidor";
import { validarEntradaPj } from "@/lib/pjs/pjs";
import { dataDoMes, mesDaCompetencia, paraTela } from "@/lib/pjs/tela";

// Corrigir (PATCH, so' os campos enviados) e remover (DELETE) um lancamento de PJ. So' o modulo exclusivo "pjs_cadastro" com nivel EDITAR.
// A auditoria guarda quem mexeu, o mes, o centro e os NOMES DOS CAMPOS alterados (nunca nomes nem valores: a auditoria e' vista por quem nao e' do DP).
const CAMPOS = ["mes", "pessoa", "fornecedor", "codccu", "valor", "referencia", "semNota"] as const;

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  const usuario = session?.user as any;
  const negado = await negarSemEdicao(usuario, "pjs_cadastro");
  if (negado) return negado;

  const atual = await prisma.pjCustoMes.findUnique({ where: { id: params.id } });
  if (!atual) return NextResponse.json({ error: "Lançamento não encontrado." }, { status: 404 });
  const corpo = (await req.json().catch(() => null)) ?? {};
  const antes = { mes: mesDaCompetencia(atual.competencia), pessoa: atual.pessoa, fornecedor: atual.fornecedor ?? "", codccu: atual.codccu, valor: atual.valor, referencia: atual.referencia ?? "", semNota: atual.semNota };
  const v = validarEntradaPj({ ...antes, ...corpo });
  if (!v.ok) return NextResponse.json({ error: v.erros.join(" "), erros: v.erros }, { status: 422 });
  const d = v.dados;
  const depois = { mes: d.mes, pessoa: d.pessoa, fornecedor: d.fornecedor ?? "", codccu: d.codccu, valor: d.valor, referencia: d.referencia ?? "", semNota: d.semNota };
  const campos = CAMPOS.filter((c) => depois[c] !== antes[c]);
  const nova = await prisma.pjCustoMes.update({
    where: { id: atual.id },
    data: { competencia: dataDoMes(d.mes), pessoa: d.pessoa, fornecedor: d.fornecedor, codccu: d.codccu, valor: d.valor, referencia: d.referencia, semNota: d.semNota, atualizadoPor: usuario?.id ?? null },
  });
  if (campos.length) await logAudit({ userId: usuario?.id, action: "pj.editar", entityType: "PjCustoMes", entityId: atual.id, metadata: { mes: depois.mes, codccu: depois.codccu, campos } });
  return NextResponse.json({ ok: true, linha: paraTela(nova) });
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  const usuario = session?.user as any;
  const negado = await negarSemEdicao(usuario, "pjs_cadastro");
  if (negado) return negado;

  const atual = await prisma.pjCustoMes.findUnique({ where: { id: params.id } });
  if (!atual) return NextResponse.json({ error: "Lançamento não encontrado." }, { status: 404 });
  await prisma.pjCustoMes.delete({ where: { id: atual.id } });
  await logAudit({ userId: usuario?.id, action: "pj.remover", entityType: "PjCustoMes", entityId: atual.id, metadata: { mes: mesDaCompetencia(atual.competencia), codccu: atual.codccu } });
  return NextResponse.json({ ok: true });
}
