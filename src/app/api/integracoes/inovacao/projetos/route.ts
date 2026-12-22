import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { autorizar, criarSchema, dataCurta, ORIGEM_RE, parseData, resumirTarefas } from "@/lib/integracaoInovacao";

export const dynamic = "force-dynamic";

// Ponte com o Painel do Nucleo de Inovacao (ver src/lib/integracaoInovacao.ts). POST cria o projeto (idempotente por `origem`); GET le o andamento.
const link = (id: string) => `https://${process.env.APP_DOMAIN ?? ""}/projetos/${id}`;

export async function POST(req: Request) {
  const aut = autorizar(req.headers.get("x-inovacao-key"), process.env);
  if (!aut.ok) return NextResponse.json({ ok: false, erro: aut.erro }, { status: aut.status });
  const { config } = aut;

  const body = await req.json().catch(() => null);
  const parsed = criarSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ ok: false, erro: "dados invalidos", detalhes: parsed.error.flatten() }, { status: 422 });
  const d = parsed.data;

  // idempotencia: a mesma origem nunca cria dois projetos
  const existente = await prisma.project.findUnique({ where: { origemExterna: d.origem }, select: { id: true } });
  if (existente) return NextResponse.json({ ok: true, jaExistia: true, projectId: existente.id, link: link(existente.id) });

  const contrato = await prisma.contrato.findUnique({ where: { codccu: config.codccu }, select: { codccu: true, acompanharResultados: true } });
  if (!contrato) return NextResponse.json({ ok: false, erro: "centro de custo configurado nao encontrado" }, { status: 422 });
  if (!contrato.acompanharResultados) return NextResponse.json({ ok: false, erro: "o centro de custo configurado esta fora do acompanhamento" }, { status: 422 });
  const equipe = await prisma.team.findUnique({ where: { id: config.teamId }, select: { id: true } });
  if (!equipe) return NextResponse.json({ ok: false, erro: "equipe configurada nao encontrada" }, { status: 422 });
  if (config.nucleoId && !(await prisma.nucleo.findUnique({ where: { id: config.nucleoId }, select: { id: true } }))) {
    return NextResponse.json({ ok: false, erro: "nucleo configurado nao encontrado" }, { status: 422 });
  }
  const dono = await prisma.user.findFirst({ where: { email: { equals: config.ownerEmail, mode: "insensitive" }, active: true }, select: { id: true } });
  if (!dono) return NextResponse.json({ ok: false, erro: "usuario dono configurado nao encontrado ou inativo" }, { status: 422 });

  const avisos: string[] = [];
  let responsavelId: string | null = null;
  if (d.responsavelEmail) {
    const r = await prisma.user.findFirst({ where: { email: { equals: d.responsavelEmail, mode: "insensitive" }, active: true }, select: { id: true } });
    if (r) responsavelId = r.id;
    else avisos.push("responsavel sem usuario ativo no app: projeto criado sem ele");
  }

  try {
    const projeto = await prisma.$transaction(async (tx) => {
      const p = await tx.project.create({
        data: {
          name: d.nome,
          description: [d.descricao, `Origem: Painel do Nucleo de Inovacao (${d.origem}).`].filter(Boolean).join("\n\n"),
          status: d.status ?? "PLANEJADO",
          teamId: config.teamId,
          ownerId: dono.id,
          codccu: config.codccu,
          endDate: parseData(d.prazo) ?? undefined,
          horizon: d.horizonte ?? undefined,
          origemExterna: d.origem,
          ...(config.nucleoId ? { nucleos: { connect: { id: config.nucleoId } } } : {}),
        },
        select: { id: true },
      });
      if (responsavelId && responsavelId !== dono.id) {
        await tx.acessoProjeto.create({ data: { userId: responsavelId, projectId: p.id, concedidoPor: "Painel de Inovacao" } });
      }
      if (d.primeiraTarefa) {
        await tx.task.create({
          data: { title: d.primeiraTarefa.titulo, projectId: p.id, order: 0, status: "A_FAZER", assigneeId: responsavelId, dueDate: parseData(d.primeiraTarefa.data) ?? undefined },
        });
      }
      await tx.auditLog.create({ data: { userId: dono.id, action: "PROJETO_CRIADO_PAINEL_INOVACAO", entityType: "Project", entityId: p.id, metadata: JSON.stringify({ origem: d.origem }) } });
      return p;
    });
    return NextResponse.json({ ok: true, jaExistia: false, projectId: projeto.id, link: link(projeto.id), avisos }, { status: 201 });
  } catch (e) {
    // duas chamadas ao mesmo tempo com a mesma origem: a segunda bate na chave unica e devolve o projeto que a primeira criou
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const ja = await prisma.project.findUnique({ where: { origemExterna: d.origem }, select: { id: true } });
      if (ja) return NextResponse.json({ ok: true, jaExistia: true, projectId: ja.id, link: link(ja.id) });
    }
    console.error("[integracao inovacao] falha ao criar projeto", e);
    return NextResponse.json({ ok: false, erro: "nao foi possivel criar o projeto" }, { status: 500 });
  }
}

export async function GET(req: Request) {
  const aut = autorizar(req.headers.get("x-inovacao-key"), process.env);
  if (!aut.ok) return NextResponse.json({ ok: false, erro: aut.erro }, { status: aut.status });

  const origens = Array.from(new Set((new URL(req.url).searchParams.get("origens") ?? "").split(",").map((s) => s.trim()).filter(Boolean)));
  if (!origens.length || origens.length > 100 || origens.some((o) => !ORIGEM_RE.test(o))) {
    return NextResponse.json({ ok: false, erro: "informe de 1 a 100 origens validas (inovacao:<id>) separadas por virgula" }, { status: 400 });
  }
  const projetos = await prisma.project.findMany({
    where: { origemExterna: { in: origens } },
    select: { id: true, name: true, status: true, horizon: true, endDate: true, updatedAt: true, origemExterna: true, tasks: { select: { status: true, dueDate: true } } },
  });
  const ids = projetos.map((p) => p.id);
  const atualizacoes = ids.length
    ? await prisma.atualizacaoProjeto.findMany({ where: { projectId: { in: ids } }, orderBy: { createdAt: "desc" }, select: { projectId: true, saude: true, texto: true, createdAt: true } })
    : [];
  const ultima = new Map<string, (typeof atualizacoes)[number]>();
  for (const a of atualizacoes) if (!ultima.has(a.projectId)) ultima.set(a.projectId, a);

  const agora = new Date();
  const lista = projetos.map((p) => {
    const a = ultima.get(p.id);
    return {
      origem: p.origemExterna,
      projectId: p.id,
      link: link(p.id),
      nome: p.name,
      status: p.status,
      horizonte: p.horizon,
      prazo: dataCurta(p.endDate),
      atualizadoEm: p.updatedAt.toISOString(),
      tarefas: resumirTarefas(p.tasks, agora),
      saude: a ? { nivel: a.saude, texto: a.texto.slice(0, 500), em: a.createdAt.toISOString() } : null,
    };
  });
  const achadas = new Set(lista.map((l) => l.origem));
  return NextResponse.json({ ok: true, projetos: lista, naoEncontradas: origens.filter((o) => !achadas.has(o)) });
}
