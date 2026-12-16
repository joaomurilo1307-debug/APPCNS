import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/auditLog";
import { negarSemEdicao } from "@/lib/acesso/servidor";
import { fornecedoresEmConflito, validarPessoaPj } from "@/lib/pjs/mesclar";
import { paraTelaPessoa } from "@/lib/pjs/tela";

// Pessoas definidas da aba PJs (so' o DP, modulo exclusivo "pjs_cadastro", nivel Editar): quem e' cada prestador e qual(is) fornecedor(es) ele e' no Senior.
// POST grava (cria ou corrige pela chave do nome; "ativo: false" tira a pessoa da mescla). Um fornecedor so' pode estar ligado a UMA pessoa, senao a mesma nota sairia do custo duas vezes.
// A lista de pessoas vai junto com GET /api/pjs. A auditoria guarda quem mexeu e quantos fornecedores, sem nomes nem codigos.
export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  const usuario = session?.user as any;
  const negado = await negarSemEdicao(usuario, "pjs_cadastro");
  if (negado) return negado;

  const v = validarPessoaPj((await req.json().catch(() => null)) ?? {});
  if (!v.ok) return NextResponse.json({ error: v.erros.join(" "), erros: v.erros }, { status: 422 });
  const d = v.dados;

  const outras = await prisma.pjPessoa.findMany({ where: { chave: { not: d.chave } }, select: { chave: true, codFors: true } });
  const conflitos = fornecedoresEmConflito(d.codFors, outras, d.chave);
  if (conflitos.length) return NextResponse.json({ error: `O fornecedor ${conflitos.join(", ")} já está ligado a outra pessoa. Cada fornecedor só pode ser de uma pessoa.` }, { status: 409 });

  const existente = await prisma.pjPessoa.findUnique({ where: { chave: d.chave }, select: { id: true } });
  const dados = { nome: d.nome, razaoSocial: d.razaoSocial, codFors: d.codFors, ativo: d.ativo, atualizadoPor: usuario?.id ?? null };
  const pessoa = await prisma.pjPessoa.upsert({
    where: { chave: d.chave },
    create: { chave: d.chave, ...dados, criadoPor: usuario?.id ?? null },
    update: dados,
  });
  await logAudit({ userId: usuario?.id, action: existente ? "pj.pessoa.editar" : "pj.pessoa.criar", entityType: "PjPessoa", entityId: pessoa.id, metadata: { fornecedores: d.codFors.length, ativo: d.ativo } });
  return NextResponse.json({ ok: true, pessoa: paraTelaPessoa(pessoa) }, { status: existente ? 200 : 201 });
}
