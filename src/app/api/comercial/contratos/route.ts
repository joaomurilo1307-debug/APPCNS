import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/auditLog";
import { negarSemEdicao } from "@/lib/acesso/servidor";
import { dataIso, hojeBr, validarContrato } from "@/lib/comercial/regras";
import { CAMPOS_CONTRATO, apenasCampos, contratoTela } from "@/lib/comercial/tela";

// Novo documento externo de contrato (contrato inicial ou termo aditivo). So' quem tem o modulo "comercial" com nivel EDITAR.
export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  const usuario = session?.user as any;
  const negado = await negarSemEdicao(usuario, "comercial");
  if (negado) return negado;

  const corpo = (await req.json().catch(() => null)) ?? {};
  const v = validarContrato({ controleAtualizacao: dataIso(hojeBr()), ...apenasCampos(corpo, CAMPOS_CONTRATO) });
  if (!v.ok) return NextResponse.json({ error: v.erros.join(" "), erros: v.erros }, { status: 422 });
  const d = v.dados;
  const criado = await prisma.comercialContrato.create({ data: { ...d, origem: "modulo", editado: true, criadoPor: usuario?.id ?? null, atualizadoPor: usuario?.id ?? null } });
  await logAudit({ userId: usuario?.id, action: "comercial.contrato.criar", entityType: "ComercialContrato", entityId: criado.id, metadata: { identificacao: d.identificacao, item: d.item } });
  return NextResponse.json({ ok: true, contrato: contratoTela(criado) }, { status: 201 });
}
