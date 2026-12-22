import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { pessoasValidas } from "@/lib/pessoas";
import { aplicarEfeitos, mudancas, validarAlteracao } from "@/lib/carteira/regras";
import { autorizar, dadosParaBanco, lerCorpo, paraItem, registrosDoItem, ultimaNotaDe } from "@/lib/carteira/servidor";

export const dynamic = "force-dynamic";

// Historico do item (o que mudou, quem mudou, as atualizacoes semanais).
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const a = await autorizar("ver");
  if (!a.ok) return a.resposta;
  const existe = await prisma.carteiraItem.findUnique({ where: { id: params.id }, select: { id: true } });
  if (!existe) return NextResponse.json({ error: "Item não encontrado." }, { status: 404 });
  return NextResponse.json({ registros: await registrosDoItem(params.id) });
}

// Edita so' os campos enviados. Nao existe exclusao: arquivar e' `arquivado: true` e volta com `arquivado: false`. Cada mudanca vai para o historico.
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const a = await autorizar("editar");
  if (!a.ok) return a.resposta;
  const atual = await prisma.carteiraItem.findUnique({ where: { id: params.id } });
  if (!atual) return NextResponse.json({ error: "Item não encontrado." }, { status: 404 });
  const v = validarAlteracao(await lerCorpo(req));
  if (!v.ok) return NextResponse.json({ error: v.erros.join(" "), erros: v.erros }, { status: 422 });

  const antes = paraItem(atual, null);
  const dados = aplicarEfeitos({ etapa: antes.etapa, standby: antes.standby }, v.dados);
  if (dados.responsavelId && !(await pessoasValidas([dados.responsavelId])).length) {
    return NextResponse.json({ error: "Responsável inválido." }, { status: 422 });
  }
  if (Object.keys(dados).length === 0) return NextResponse.json(paraItem(atual, await ultimaNotaDe(params.id)));

  const nomes = new Map<string, string>();
  const idsPessoas = [antes.responsavelId, dados.responsavelId].filter((x): x is string => !!x);
  if (dados.responsavelId !== undefined && idsPessoas.length) {
    const us = await prisma.user.findMany({ where: { id: { in: idsPessoas } }, select: { id: true, name: true } });
    for (const u of us) nomes.set(u.id, u.name);
  }
  const lista = mudancas(antes, dados, (id) => nomes.get(id) ?? null);

  const atualizado = await prisma.$transaction(async (tx) => {
    const u = await tx.carteiraItem.update({ where: { id: params.id }, data: { ...dadosParaBanco(dados), atualizadoPor: a.usuario.id } });
    if (lista.length) {
      await tx.carteiraRegistro.createMany({ data: lista.map((m) => ({ itemId: params.id, autorId: a.usuario.id, campo: m.campo, de: m.de, para: m.para })) });
    }
    return u;
  });
  return NextResponse.json(paraItem(atualizado, await ultimaNotaDe(params.id)));
}
