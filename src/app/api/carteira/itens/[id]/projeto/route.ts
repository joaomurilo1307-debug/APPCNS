import { NextResponse } from "next/server";
import { z } from "zod";
import { negarSeSoConsulta } from "@/lib/acesso/servidor";
import { prisma } from "@/lib/prisma";
import { canManageTeam, nucleoIdsQueGere, visibleProjectWhere } from "@/lib/permissions";
import { nomeLivreDeEquipe, pessoasValidas } from "@/lib/pessoas";
import { dataIso, descricaoDoProjeto, paraData, prioridadeDaTarefa, statusDoProjetoParaItem } from "@/lib/carteira/regras";
import { autorizar, codigoPrisma, lerCorpo, paraItem, ultimaNotaDe } from "@/lib/carteira/servidor";

// Ligacao do item da carteira com o projeto do app. A Carteira so' LE o projeto (andamento) e so' CRIA projeto na acao explicita "Virar projeto";
// nunca altera um projeto que ja existe. Desvincular apaga so' a ligacao.

const virarSchema = z.object({
  codccu: z.string().regex(/^\d+$/).nullable().optional(),
  teamId: z.string().max(60).nullable().optional(),
  nucleoId: z.string().max(60).nullable().optional(),
  donoId: z.string().max(60).nullable().optional(),
  inicio: z.string().max(40).nullable().optional(),
  fim: z.string().max(40).nullable().optional(),
  primeiraTarefa: z.boolean().optional(),
});

async function itemAtualizado(id: string) {
  const linha = await prisma.carteiraItem.findUniqueOrThrow({ where: { id } });
  return paraItem(linha, await ultimaNotaDe(id));
}

function jaLigado(e: unknown): boolean {
  return (e instanceof Error && e.message === "ITEM_JA_LIGADO") || codigoPrisma(e) === "P2002";
}

// VIRAR PROJETO: cria o projeto no app (mesmas regras de POST /api/projects) e liga ao item, tudo em uma transacao.
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const a = await autorizar("editar");
  if (!a.ok) return a.resposta;
  const u = a.usuario;
  const soConsulta = await negarSeSoConsulta(u, "projetos");
  if (soConsulta) return soConsulta;
  if (u.role === "VISUALIZADOR") return NextResponse.json({ error: "Seu perfil não pode criar projetos." }, { status: 403 });

  const parsed = virarSchema.safeParse((await lerCorpo(req)) ?? {});
  if (!parsed.success) return NextResponse.json({ error: "Dados inválidos.", detalhes: parsed.error.flatten() }, { status: 422 });
  const { codccu, teamId: teamIdPedido, nucleoId, donoId: donoPedido, primeiraTarefa } = parsed.data;
  const inicio = dataIso(parsed.data.inicio ?? null);
  const fim = dataIso(parsed.data.fim ?? null);
  if (parsed.data.inicio && !inicio) return NextResponse.json({ error: "Data de início inválida." }, { status: 422 });
  if (parsed.data.fim && !fim) return NextResponse.json({ error: "Data de fim inválida." }, { status: 422 });
  if (inicio && fim && fim < inicio) return NextResponse.json({ error: "O fim não pode ser antes do início." }, { status: 422 });

  const linha = await prisma.carteiraItem.findUnique({ where: { id: params.id } });
  if (!linha) return NextResponse.json({ error: "Item não encontrado." }, { status: 404 });
  if (linha.projectId) return NextResponse.json({ error: "Este item já está ligado a um projeto." }, { status: 409 });
  if (linha.arquivado) return NextResponse.json({ error: "Item arquivado: restaure antes de levar para o app." }, { status: 409 });
  const item = paraItem(linha, null);

  // centro de custo obrigatorio, como na criacao de projeto: e' nele que caem as horas do Timesheet automatico
  if (!codccu) return NextResponse.json({ error: "Escolha o centro de custo do projeto (contrato, administrativo ou proposta).", code: "CENTRO_DE_CUSTO_OBRIGATORIO" }, { status: 422 });
  const contrato = await prisma.contrato.findUnique({ where: { codccu }, select: { codccu: true, acompanharResultados: true } });
  if (!contrato) return NextResponse.json({ error: "Centro de custo não encontrado." }, { status: 404 });
  if (!contrato.acompanharResultados) return NextResponse.json({ error: "Este contrato está fora do acompanhamento para novas iniciativas." }, { status: 422 });
  if (teamIdPedido && !(await canManageTeam(u.id, u.role, teamIdPedido))) {
    return NextResponse.json({ error: "Só o gestor da equipe ou um admin pode criar projetos nela." }, { status: 403 });
  }
  if (nucleoId && u.role !== "ADMIN" && !(await nucleoIdsQueGere(u.id)).includes(nucleoId)) {
    return NextResponse.json({ error: "Só quem gere o núcleo associa projetos a ele." }, { status: 403 });
  }

  // o dono do projeto e' o responsavel do item; se ele nao puder ser dono (conta inativa, contratante), fica com quem clicou
  const candidato = donoPedido ?? item.responsavelId;
  const donoId = candidato && (await pessoasValidas([candidato])).length ? candidato : u.id;

  try {
    const projeto = await prisma.$transaction(async (tx) => {
      let teamId = teamIdPedido ?? null;
      if (!teamId) {
        const nome = await nomeLivreDeEquipe(`${item.nome} · equipe`, async (n) => !!(await tx.team.findUnique({ where: { name: n }, select: { id: true } })));
        const outros = donoId !== u.id ? [{ userId: donoId, role: "MEMBRO" as const }] : [];
        const equipe = await tx.team.create({
          data: { name: nome, description: "Equipe criada junto com o projeto (Carteira)", members: { create: [{ userId: u.id, role: "GESTOR" as const }, ...outros] } },
        });
        teamId = equipe.id;
      }
      const criado = await tx.project.create({
        data: {
          name: item.nome,
          description: descricaoDoProjeto(item),
          status: statusDoProjetoParaItem(item),
          teamId,
          codccu,
          startDate: paraData(inicio),
          endDate: paraData(fim ?? item.prazo),
          approvalStatus: "NAO_REQUER",
          ownerId: donoId,
          horizon: item.horizonte,
          ...(nucleoId ? { nucleos: { connect: { id: nucleoId } } } : {}),
        },
      });
      // o item so' liga se ainda estiver livre: se alguem ligou no meio do caminho, desfaz tudo (inclusive o projeto)
      const ligou = await tx.carteiraItem.updateMany({ where: { id: params.id, projectId: null }, data: { projectId: criado.id, atualizadoPor: u.id } });
      if (ligou.count !== 1) throw new Error("ITEM_JA_LIGADO");
      if (primeiraTarefa && item.proximoPasso) {
        await tx.task.create({
          data: { title: item.proximoPasso, projectId: criado.id, assigneeId: donoId, dueDate: paraData(item.proximoPassoData), priority: prioridadeDaTarefa(item.prioridade), status: "A_FAZER" },
        });
      }
      await tx.carteiraRegistro.create({ data: { itemId: params.id, autorId: u.id, campo: "projeto", de: null, para: `Projeto criado no app: ${criado.name}` } });
      return criado;
    });
    return NextResponse.json({ projectId: projeto.id, item: await itemAtualizado(params.id) }, { status: 201 });
  } catch (e) {
    if (jaLigado(e)) return NextResponse.json({ error: "Este item acabou de ser ligado a um projeto. Atualize a tela." }, { status: 409 });
    throw e;
  }
}

// VINCULAR: liga o item a um projeto que ja existe (e que a pessoa pode ver). Um projeto so' pode estar em um item.
export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const a = await autorizar("editar");
  if (!a.ok) return a.resposta;
  const u = a.usuario;
  const corpo = (await lerCorpo(req)) as { projectId?: unknown } | null;
  const projectId = typeof corpo?.projectId === "string" ? corpo.projectId : "";
  if (!projectId) return NextResponse.json({ error: "Escolha o projeto." }, { status: 422 });
  const linha = await prisma.carteiraItem.findUnique({ where: { id: params.id } });
  if (!linha) return NextResponse.json({ error: "Item não encontrado." }, { status: 404 });
  if (linha.projectId) return NextResponse.json({ error: "Este item já está ligado a um projeto. Desvincule antes." }, { status: 409 });
  const projeto = await prisma.project.findFirst({ where: { AND: [{ id: projectId }, await visibleProjectWhere(u.id, u.role)] }, select: { id: true, name: true } });
  if (!projeto) return NextResponse.json({ error: "Projeto não encontrado, ou você não tem acesso a ele." }, { status: 404 });
  const outro = await prisma.carteiraItem.findFirst({ where: { projectId }, select: { numero: true } });
  if (outro) return NextResponse.json({ error: `Este projeto já está ligado ao item nº ${outro.numero}.` }, { status: 409 });
  try {
    await prisma.$transaction(async (tx) => {
      const ligou = await tx.carteiraItem.updateMany({ where: { id: params.id, projectId: null }, data: { projectId, atualizadoPor: u.id } });
      if (ligou.count !== 1) throw new Error("ITEM_JA_LIGADO");
      await tx.carteiraRegistro.create({ data: { itemId: params.id, autorId: u.id, campo: "projeto", de: null, para: `Ligado ao projeto: ${projeto.name}` } });
    });
  } catch (e) {
    if (jaLigado(e)) return NextResponse.json({ error: "O item ou o projeto acabou de ser ligado a outro. Atualize a tela." }, { status: 409 });
    throw e;
  }
  return NextResponse.json({ item: await itemAtualizado(params.id) });
}

// DESVINCULAR: remove so' a ligacao. O projeto no app continua como esta; o item volta a valer pela situacao registrada na Carteira.
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const a = await autorizar("editar");
  if (!a.ok) return a.resposta;
  const u = a.usuario;
  const linha = await prisma.carteiraItem.findUnique({ where: { id: params.id } });
  if (!linha) return NextResponse.json({ error: "Item não encontrado." }, { status: 404 });
  if (!linha.projectId) return NextResponse.json({ error: "Este item não está ligado a um projeto." }, { status: 409 });
  const visivel = await prisma.project.findFirst({ where: { AND: [{ id: linha.projectId }, await visibleProjectWhere(u.id, u.role)] }, select: { name: true } });
  await prisma.$transaction([
    prisma.carteiraItem.update({ where: { id: params.id }, data: { projectId: null, atualizadoPor: u.id } }),
    prisma.carteiraRegistro.create({ data: { itemId: params.id, autorId: u.id, campo: "projeto", de: visivel ? `Projeto: ${visivel.name}` : "Projeto ligado", para: "Desligado da Carteira" } }),
  ]);
  return NextResponse.json({ item: await itemAtualizado(params.id) });
}
