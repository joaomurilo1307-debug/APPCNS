import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/auditLog";
import { negarSemEdicao } from "@/lib/acesso/servidor";
import { dataIso, hojeBr, mudancasEntre, validarContrato } from "@/lib/comercial/regras";
import { CAMPOS_CONTRATO, LONGOS_CONTRATO, apenasCampos, contratoParaEntrada, contratoTela } from "@/lib/comercial/tela";

// Corrigir um documento de contrato (so' os campos enviados). Sem DELETE: vigencia vencida ja' aparece como FINALIZADO.
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  const usuario = session?.user as any;
  const negado = await negarSemEdicao(usuario, "comercial");
  if (negado) return negado;

  const atual = await prisma.comercialContrato.findUnique({ where: { id: params.id } });
  if (!atual) return NextResponse.json({ error: "Documento não encontrado." }, { status: 404 });
  const corpo = (await req.json().catch(() => null)) ?? {};
  const antes = contratoParaEntrada(atual);
  const mesclado: Record<string, unknown> = { ...antes, ...apenasCampos(corpo, CAMPOS_CONTRATO) };
  const v = validarContrato(mesclado);
  if (!v.ok) return NextResponse.json({ error: v.erros.join(" "), erros: v.erros }, { status: 422 });
  const d = v.dados;
  const depois = {
    identificacao: d.identificacao,
    item: d.item,
    emissao: dataIso(d.emissao),
    vigenciaFim: dataIso(d.vigenciaFim),
    area: d.area,
    objeto: d.objeto,
    cliente: d.cliente,
    contrato: d.contrato,
    distribuicao: d.distribuicao,
    gerente: d.gerente,
    fisicoNaPasta: d.fisicoNaPasta,
    digitalNaPasta: d.digitalNaPasta,
    artPrincipal: d.artPrincipal,
    artEquipe: d.artEquipe,
    dataLimiteReajuste: dataIso(d.dataLimiteReajuste),
    statusReajuste: d.statusReajuste,
    controleAtualizacao: dataIso(d.controleAtualizacao),
    observacao: d.observacao,
  };
  const mudancas = mudancasEntre(antes, depois, CAMPOS_CONTRATO, LONGOS_CONTRATO);
  // mexeu em algo: o "controle de atualizacao" da planilha passa a ser hoje (a menos que a pessoa tenha informado outra data)
  const atualizacao = mudancas.length && (corpo as Record<string, unknown>).controleAtualizacao === undefined ? hojeBr() : d.controleAtualizacao;
  const novo = await prisma.comercialContrato.update({ where: { id: atual.id }, data: { ...d, controleAtualizacao: atualizacao, editado: true, atualizadoPor: usuario?.id ?? null } });
  if (mudancas.length) await logAudit({ userId: usuario?.id, action: "comercial.contrato.editar", entityType: "ComercialContrato", entityId: atual.id, metadata: { identificacao: d.identificacao, item: d.item, mudancas } });
  return NextResponse.json({ ok: true, contrato: contratoTela(novo) });
}
