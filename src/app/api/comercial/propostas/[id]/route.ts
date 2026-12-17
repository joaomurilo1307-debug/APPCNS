import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/auditLog";
import { negarSemEdicao, negarSemModulo } from "@/lib/acesso/servidor";
import { dataIso, hojeBr, mudancasEntre, normalizarStatus, validarProposta } from "@/lib/comercial/regras";
import { CAMPOS_PROPOSTA, LONGOS_PROPOSTA, apenasCampos, lerMudancas, lerNotaMes, lerNotas, propostaLeve, propostaParaEntrada } from "@/lib/comercial/tela";
import type { PropostaCompleta } from "@/lib/comercial/tipos";

// Uma proposta: GET traz tudo (inclusive os textos longos, o acompanhamento mes a mes e o historico); PATCH corrige so' os campos enviados.
// Nao ha' DELETE de proposta: quem desistiu marca CANCELADO (o historico fica).
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  const usuario = session?.user as any;
  const negado = await negarSemModulo(usuario, "comercial");
  if (negado) return negado;

  const p = await prisma.comercialProposta.findUnique({ where: { id: params.id } });
  if (!p) return NextResponse.json({ error: "Proposta não encontrada." }, { status: 404 });
  const [logs, quem] = await Promise.all([
    prisma.auditLog.findMany({ where: { entityType: "ComercialProposta", entityId: p.id }, orderBy: { createdAt: "desc" }, take: 30, include: { user: { select: { name: true } } } }),
    p.atualizadoPor ? prisma.user.findUnique({ where: { id: p.atualizadoPor }, select: { name: true } }) : Promise.resolve(null),
  ]);
  const completa: PropostaCompleta = {
    ...propostaLeve(p),
    referencia: p.referencia,
    observacao: p.observacao,
    notasMensais: lerNotas(p.notasMensais),
    atualizadoPorNome: quem?.name ?? null,
    historico: logs.map((l) => ({ quando: l.createdAt.toISOString(), quem: l.user?.name ?? null, acao: l.action, mudancas: lerMudancas(l.metadata) })),
  };
  return NextResponse.json({ proposta: completa });
}

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  const usuario = session?.user as any;
  const negado = await negarSemEdicao(usuario, "comercial");
  if (negado) return negado;

  const atual = await prisma.comercialProposta.findUnique({ where: { id: params.id } });
  if (!atual) return NextResponse.json({ error: "Proposta não encontrada." }, { status: 404 });
  const corpo = (await req.json().catch(() => null)) ?? {};
  const antes = propostaParaEntrada(atual);
  const enviado = apenasCampos(corpo, CAMPOS_PROPOSTA);
  const mesclado: Record<string, unknown> = { ...antes, ...enviado };
  // mudou o status e a tela nao mandou a data da mudanca: vale a de hoje
  if (enviado.status !== undefined && normalizarStatus(enviado.status) !== normalizarStatus(antes.status) && enviado.dataStatus === undefined) mesclado.dataStatus = dataIso(hojeBr());
  const v = validarProposta(mesclado);
  if (!v.ok) return NextResponse.json({ error: v.erros.join(" "), erros: v.erros }, { status: 422 });
  const nota = lerNotaMes((corpo as Record<string, unknown>).notaMes);
  if (nota && !nota.ok) return NextResponse.json({ error: nota.erro }, { status: 422 });
  const d = v.dados;

  if (d.numero !== atual.numero) {
    const repetida = await prisma.comercialProposta.findFirst({ where: { numero: d.numero, NOT: { id: atual.id } }, select: { id: true } });
    if (repetida) return NextResponse.json({ error: `Já existe a proposta ${d.numero}.` }, { status: 409 });
  }

  const notas = lerNotas(atual.notasMensais);
  const notaMudou = !!nota && nota.ok && (notas[nota.mes] ?? "") !== (nota.texto ?? "");
  if (nota && nota.ok) {
    if (nota.texto) notas[nota.mes] = nota.texto;
    else delete notas[nota.mes];
  }

  const depois = {
    numero: d.numero,
    cliente: d.cliente,
    objeto: d.objeto,
    contato: d.contato,
    referencia: d.referencia,
    responsavel: d.responsavel,
    setor: d.setor,
    valor: d.valor,
    status: d.status,
    dataSolicitacao: dataIso(d.dataSolicitacao),
    dataEnvio: dataIso(d.dataEnvio),
    dataStatus: dataIso(d.dataStatus),
    motivo: d.motivo,
    observacao: d.observacao,
  };
  const mudancas = mudancasEntre(antes, depois, CAMPOS_PROPOSTA, LONGOS_PROPOSTA);
  if (notaMudou && nota && nota.ok) mudancas.push({ campo: `acompanhamento ${nota.mes}`, antes: null, depois: null });

  // o ano vem do numero e da data; se nenhum dos dois mudou, fica o que ja' estava gravado (a carga acerta o ano pelo bloco da planilha)
  const anoMantido = d.numero === atual.numero && dataIso(d.dataSolicitacao) === dataIso(atual.dataSolicitacao);
  const nova = await prisma.comercialProposta.update({
    where: { id: atual.id },
    data: { ...d, ano: anoMantido ? atual.ano : d.ano, notasMensais: notas, editado: true, atualizadoPor: usuario?.id ?? null },
  });
  if (mudancas.length) await logAudit({ userId: usuario?.id, action: "comercial.proposta.editar", entityType: "ComercialProposta", entityId: atual.id, metadata: { numero: d.numero, mudancas } });
  return NextResponse.json({ ok: true, proposta: propostaLeve(nova), notasMensais: notas });
}
