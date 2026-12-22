import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { autorizar, lerCorpo } from "@/lib/carteira/servidor";

// Atualizacao da semana: o texto fica no historico do item e aparece na gaveta e na aba Hoje.
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const a = await autorizar("editar");
  if (!a.ok) return a.resposta;
  const corpo = (await lerCorpo(req)) as { texto?: unknown } | null;
  const texto = typeof corpo?.texto === "string" ? corpo.texto.replace(/\r\n/g, "\n").trim() : "";
  if (!texto) return NextResponse.json({ error: "Escreva a atualização." }, { status: 422 });
  if (texto.length > 2000) return NextResponse.json({ error: "A atualização passa de 2000 letras." }, { status: 422 });
  const existe = await prisma.carteiraItem.findUnique({ where: { id: params.id }, select: { id: true } });
  if (!existe) return NextResponse.json({ error: "Item não encontrado." }, { status: 404 });
  const r = await prisma.carteiraRegistro.create({ data: { itemId: params.id, autorId: a.usuario.id, campo: "nota", de: null, para: texto }, select: { criadoEm: true } });
  return NextResponse.json({ ultimaNota: { texto, em: r.criadoEm.toISOString(), autor: a.usuario.name || null } }, { status: 201 });
}
