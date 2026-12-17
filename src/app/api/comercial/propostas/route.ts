import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/auditLog";
import { negarSemEdicao } from "@/lib/acesso/servidor";
import { dataIso, hojeBr, validarProposta } from "@/lib/comercial/regras";
import { CAMPOS_PROPOSTA, apenasCampos, lerNotaMes, propostaLeve } from "@/lib/comercial/tela";

// Nova proposta (so' quem tem o modulo "comercial" com nivel EDITAR). Sem data de solicitacao, entra a de hoje; a data do status acompanha.
export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  const usuario = session?.user as any;
  const negado = await negarSemEdicao(usuario, "comercial");
  if (negado) return negado;

  const corpo = (await req.json().catch(() => null)) ?? {};
  const hoje = dataIso(hojeBr());
  const entrada: Record<string, unknown> = { status: "EM ANDAMENTO", dataSolicitacao: hoje, ...apenasCampos(corpo, CAMPOS_PROPOSTA) };
  if (entrada.dataSolicitacao === undefined || entrada.dataSolicitacao === null || entrada.dataSolicitacao === "") entrada.dataSolicitacao = hoje;
  const v = validarProposta(entrada);
  if (!v.ok) return NextResponse.json({ error: v.erros.join(" "), erros: v.erros }, { status: 422 });
  const nota = lerNotaMes((corpo as Record<string, unknown>).notaMes);
  if (nota && !nota.ok) return NextResponse.json({ error: nota.erro }, { status: 422 });
  const d = v.dados;

  const repetida = await prisma.comercialProposta.findFirst({ where: { numero: d.numero }, select: { id: true } });
  if (repetida) return NextResponse.json({ error: `Já existe a proposta ${d.numero}. Use o próximo número.` }, { status: 409 });

  const notasMensais: Record<string, string> = nota && nota.ok && nota.texto ? { [nota.mes]: nota.texto } : {};
  const criada = await prisma.comercialProposta.create({
    data: { ...d, dataStatus: d.dataStatus ?? d.dataSolicitacao, notasMensais, origem: "modulo", editado: true, criadoPor: usuario?.id ?? null, atualizadoPor: usuario?.id ?? null },
  });
  await logAudit({ userId: usuario?.id, action: "comercial.proposta.criar", entityType: "ComercialProposta", entityId: criada.id, metadata: { numero: d.numero, status: d.status } });
  return NextResponse.json({ ok: true, proposta: propostaLeve(criada) }, { status: 201 });
}
