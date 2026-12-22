import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { pessoasValidas } from "@/lib/pessoas";
import { aplicarEfeitos, ordemSeguinte, validarNovoItem } from "@/lib/carteira/regras";
import { autorizar, codigoPrisma, dadosParaBanco, lerCorpo, paraItem } from "@/lib/carteira/servidor";

// Novo item da carteira (so' quem tem EDITAR). O numero e' o seguinte ao maior; se duas pessoas criarem juntas, a segunda tenta de novo.
export async function POST(req: Request) {
  const a = await autorizar("editar");
  if (!a.ok) return a.resposta;
  const v = validarNovoItem(await lerCorpo(req));
  if (!v.ok) return NextResponse.json({ error: v.erros.join(" "), erros: v.erros }, { status: 422 });
  const dados = aplicarEfeitos({ etapa: v.dados.etapa ?? "NAO_INICIADO", standby: v.dados.standby ?? false }, v.dados);
  if (dados.responsavelId && !(await pessoasValidas([dados.responsavelId])).length) {
    return NextResponse.json({ error: "Responsável inválido." }, { status: 422 });
  }

  for (let tentativa = 0; tentativa < 4; tentativa++) {
    const topo = await prisma.carteiraItem.aggregate({ _max: { numero: true, ordem: true } });
    try {
      const criado = await prisma.carteiraItem.create({
        data: {
          ...(dadosParaBanco(dados) as object),
          nome: v.dados.nome,
          numero: (topo._max.numero ?? 0) + 1,
          ordem: ordemSeguinte([topo._max.ordem ?? 0]),
          criadoPor: a.usuario.id,
          atualizadoPor: a.usuario.id,
        } as unknown as Prisma.CarteiraItemUncheckedCreateInput,
      });
      await prisma.carteiraRegistro.create({ data: { itemId: criado.id, autorId: a.usuario.id, campo: "criado", de: null, para: criado.nome } });
      return NextResponse.json(paraItem(criado, null), { status: 201 });
    } catch (e) {
      if (codigoPrisma(e) === "P2002" && tentativa < 3) continue;
      throw e;
    }
  }
  return NextResponse.json({ error: "Não foi possível numerar o item. Tente de novo." }, { status: 409 });
}
