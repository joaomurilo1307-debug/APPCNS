// Carteira de projetos: o que as rotas dividem (autorizacao, leitura do banco, projetos ligados, historico). As regras ficam em regras.ts (puras).
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import type { CarteiraItem, Prisma } from "@prisma/client";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { negarSemEdicao, negarSemModulo, podeEditarModulo } from "@/lib/acesso/servidor";
import { visibleProjectWhere } from "@/lib/permissions";
import { computePercentComplete } from "@/lib/progress";
import { saudeDoProjeto } from "@/lib/projetos/saude";
import { CHAVE_PADROES, dataIso, lerEtapa, lerPadroes, lerPrioridade, lerSituacao, lerTipo, paraData } from "./regras";
import type { AlteracaoItem, CargaCarteira, ItemCarteira, LeituraProjeto, PessoaCarteira, RegistroCarteira } from "./tipos";

export type Usuario = { id: string; role: string; name: string };
export type Autorizacao = { ok: true; usuario: Usuario } | { ok: false; resposta: NextResponse };

/** Quem pode ver (modulo "carteira") ou editar (EDITAR no modulo). Contratante (CLIENTE) nunca entra. */
export async function autorizar(modo: "ver" | "editar"): Promise<Autorizacao> {
  const session = await getServerSession(authOptions);
  const bruto = (session?.user ?? null) as any;
  const negado = modo === "editar" ? await negarSemEdicao(bruto, "carteira") : await negarSemModulo(bruto, "carteira");
  if (negado) return { ok: false, resposta: negado };
  if (!bruto?.id || bruto.role === "CLIENTE") return { ok: false, resposta: NextResponse.json({ error: "Seu perfil não acessa a Carteira." }, { status: 403 }) };
  return { ok: true, usuario: { id: String(bruto.id), role: String(bruto.role ?? ""), name: String(bruto.name ?? "") } };
}

export async function lerCorpo(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

export function codigoPrisma(e: unknown): string | null {
  const c = (e as { code?: unknown } | null)?.code;
  return typeof c === "string" ? c : null;
}

type NotaDoItem = ItemCarteira["ultimaNota"];

export function paraItem(r: CarteiraItem, nota: NotaDoItem): ItemCarteira {
  return {
    id: r.id,
    numero: r.numero,
    nome: r.nome,
    nomeCompleto: r.nomeCompleto,
    tipo: lerTipo(r.tipo) ?? "PROJETO",
    area: r.area,
    tema: r.tema,
    horizonte: r.horizonte,
    prioridade: lerPrioridade(r.prioridade),
    etapa: lerEtapa(r.etapa) ?? "NAO_INICIADO",
    situacao: lerSituacao(r.situacao),
    standby: r.standby,
    duvida: r.duvida,
    arquivado: r.arquivado,
    responsavelId: r.responsavelId,
    prazo: dataIso(r.prazo),
    proximoPasso: r.proximoPasso,
    proximoPassoData: dataIso(r.proximoPassoData),
    precisa: r.precisa,
    resultadoEsperado: r.resultadoEsperado,
    observacao: r.observacao,
    onde: r.onde,
    bloqueio: r.bloqueio,
    impacto: r.impacto,
    urgencia: r.urgencia,
    esforco: r.esforco,
    risco: r.risco,
    ordem: r.ordem,
    projectId: r.projectId,
    ultimaNota: nota,
    atualizadoEm: r.atualizadoEm.toISOString(),
  };
}

/** O que a tela mandou (ja validado) no formato das colunas: so' os campos presentes. */
export function dadosParaBanco(d: AlteracaoItem): Prisma.CarteiraItemUncheckedUpdateInput {
  const r: Prisma.CarteiraItemUncheckedUpdateInput = {};
  if (d.nome !== undefined) r.nome = d.nome;
  if (d.nomeCompleto !== undefined) r.nomeCompleto = d.nomeCompleto;
  if (d.tipo !== undefined) r.tipo = d.tipo;
  if (d.area !== undefined) r.area = d.area;
  if (d.tema !== undefined) r.tema = d.tema;
  if (d.horizonte !== undefined) r.horizonte = d.horizonte;
  if (d.prioridade !== undefined) r.prioridade = d.prioridade;
  if (d.etapa !== undefined) r.etapa = d.etapa;
  if (d.situacao !== undefined) r.situacao = d.situacao;
  if (d.standby !== undefined) r.standby = d.standby;
  if (d.duvida !== undefined) r.duvida = d.duvida;
  if (d.arquivado !== undefined) r.arquivado = d.arquivado;
  if (d.responsavelId !== undefined) r.responsavelId = d.responsavelId;
  if (d.prazo !== undefined) r.prazo = paraData(d.prazo);
  if (d.proximoPasso !== undefined) r.proximoPasso = d.proximoPasso;
  if (d.proximoPassoData !== undefined) r.proximoPassoData = paraData(d.proximoPassoData);
  if (d.precisa !== undefined) r.precisa = d.precisa;
  if (d.resultadoEsperado !== undefined) r.resultadoEsperado = d.resultadoEsperado;
  if (d.observacao !== undefined) r.observacao = d.observacao;
  if (d.onde !== undefined) r.onde = d.onde;
  if (d.bloqueio !== undefined) r.bloqueio = d.bloqueio;
  if (d.impacto !== undefined) r.impacto = d.impacto;
  if (d.urgencia !== undefined) r.urgencia = d.urgencia;
  if (d.esforco !== undefined) r.esforco = d.esforco;
  if (d.risco !== undefined) r.risco = d.risco;
  return r;
}

export async function ultimaNotaDe(itemId: string): Promise<NotaDoItem> {
  const n = await prisma.carteiraRegistro.findFirst({
    where: { itemId, campo: "nota" },
    orderBy: { criadoEm: "desc" },
    select: { para: true, criadoEm: true, autor: { select: { name: true } } },
  });
  return n ? { texto: n.para ?? "", em: n.criadoEm.toISOString(), autor: n.autor?.name ?? null } : null;
}

export async function registrosDoItem(itemId: string, limite = 100): Promise<RegistroCarteira[]> {
  const linhas = await prisma.carteiraRegistro.findMany({
    where: { itemId },
    orderBy: { criadoEm: "desc" },
    take: limite,
    select: { id: true, itemId: true, campo: true, de: true, para: true, criadoEm: true, autor: { select: { name: true } }, item: { select: { numero: true, nome: true } } },
  });
  return linhas.map((r) => ({ id: r.id, itemId: r.itemId, itemNumero: r.item.numero, itemNome: r.item.nome, autor: r.autor?.name ?? null, campo: r.campo, de: r.de, para: r.para, em: r.criadoEm.toISOString() }));
}

/** Andamento de um projeto, lido na hora (tarefas, saude calculada, ultima atualizacao): o mesmo calculo da lista de Projetos. */
function lerProjeto(
  p: {
    id: string;
    name: string;
    status: string;
    startDate: Date | null;
    endDate: Date | null;
    team: { name: string } | null;
    owner: { name: string } | null;
    tasks: { status: string; dueDate: Date | null }[];
    atualizacoes: { saude: string; texto: string; createdAt: Date; autor: { name: string } | null }[];
  },
  agora: Date,
): LeituraProjeto {
  const total = p.tasks.length;
  const feitas = p.tasks.filter((t) => t.status === "FEITO").length;
  const atrasadas = p.tasks.filter((t) => t.dueDate && t.status !== "FEITO" && new Date(t.dueDate) < agora).length;
  const bloqueadas = p.tasks.filter((t) => t.status === "BLOQUEADO").length;
  const saude = saudeDoProjeto({ status: p.status, startDate: p.startDate, endDate: p.endDate, total, feitas, atrasadas, bloqueadas }, agora);
  const ultima = p.atualizacoes[0];
  return {
    id: p.id,
    nome: p.name,
    status: p.status as LeituraProjeto["status"],
    inicio: dataIso(p.startDate),
    fim: dataIso(p.endDate),
    total,
    feitas,
    atrasadas,
    bloqueadas,
    percentual: computePercentComplete(p.tasks),
    saude: { nivel: saude.nivel, rotulo: saude.rotulo, motivos: saude.motivos },
    equipe: p.team?.name ?? null,
    dono: p.owner?.name ?? null,
    ultimaAtualizacao: ultima ? { saude: ultima.saude, texto: ultima.texto, em: ultima.createdAt.toISOString(), autor: ultima.autor?.name ?? null } : null,
  };
}

/** Tudo que a tela precisa de uma vez. Os projetos ligados so' aparecem para quem pode ve-los (projetos sao particulares): os outros vao em `restritos`. */
export async function carregarCarga(usuario: Usuario): Promise<CargaCarteira> {
  const [linhas, notas, recentes, cfg, editar, ativos] = await Promise.all([
    prisma.carteiraItem.findMany({ orderBy: [{ ordem: "asc" }, { numero: "asc" }] }),
    prisma.carteiraRegistro.findMany({ where: { campo: "nota" }, orderBy: { criadoEm: "desc" }, take: 800, select: { itemId: true, para: true, criadoEm: true, autor: { select: { name: true } } } }),
    prisma.carteiraRegistro.findMany({
      orderBy: { criadoEm: "desc" },
      take: 40,
      select: { id: true, itemId: true, campo: true, de: true, para: true, criadoEm: true, autor: { select: { name: true } }, item: { select: { numero: true, nome: true } } },
    }),
    prisma.configuracao.findUnique({ where: { chave: CHAVE_PADROES } }),
    podeEditarModulo(usuario, "carteira"),
    prisma.user.findMany({ where: { active: true, anonymizedAt: null, role: { not: "CLIENTE" } }, select: { id: true, name: true, avatarColor: true }, orderBy: { name: "asc" } }),
  ]);

  const notaPorItem = new Map<string, NotaDoItem>();
  for (const n of notas) {
    if (!notaPorItem.has(n.itemId)) notaPorItem.set(n.itemId, { texto: n.para ?? "", em: n.criadoEm.toISOString(), autor: n.autor?.name ?? null });
  }
  const itens = linhas.map((l) => paraItem(l, notaPorItem.get(l.id) ?? null));

  // quem ja e' responsavel de algum item continua aparecendo, mesmo que a conta tenha sido desativada
  const pessoas: PessoaCarteira[] = ativos.map((u) => ({ id: u.id, nome: u.name, cor: u.avatarColor }));
  const conhecidas = new Set(pessoas.map((p) => p.id));
  const faltam = Array.from(new Set(itens.map((i) => i.responsavelId).filter((x): x is string => !!x && !conhecidas.has(x))));
  if (faltam.length) {
    const extras = await prisma.user.findMany({ where: { id: { in: faltam } }, select: { id: true, name: true, avatarColor: true } });
    for (const u of extras) pessoas.push({ id: u.id, nome: u.name, cor: u.avatarColor });
  }

  const idsLigados = Array.from(new Set(itens.map((i) => i.projectId).filter((x): x is string => !!x)));
  const projetos: Record<string, LeituraProjeto> = {};
  const restritos: string[] = [];
  if (idsLigados.length) {
    const visiveis = await prisma.project.findMany({
      where: { AND: [{ id: { in: idsLigados } }, await visibleProjectWhere(usuario.id, usuario.role)] },
      select: {
        id: true,
        name: true,
        status: true,
        startDate: true,
        endDate: true,
        team: { select: { name: true } },
        owner: { select: { name: true } },
        tasks: { select: { status: true, dueDate: true } },
        atualizacoes: { orderBy: { createdAt: "desc" }, take: 1, select: { saude: true, texto: true, createdAt: true, autor: { select: { name: true } } } },
      },
    });
    const agora = new Date();
    for (const p of visiveis) projetos[p.id] = lerProjeto(p, agora);
    for (const id of idsLigados) if (!projetos[id]) restritos.push(id);
  }

  const atividade: RegistroCarteira[] = recentes.map((r) => ({
    id: r.id,
    itemId: r.itemId,
    itemNumero: r.item.numero,
    itemNome: r.item.nome,
    autor: r.autor?.name ?? null,
    campo: r.campo,
    de: r.de,
    para: r.para,
    em: r.criadoEm.toISOString(),
  }));

  return { editar, ehAdmin: usuario.role === "ADMIN", itens, pessoas, projetos, restritos, atividade, padroes: lerPadroes(cfg?.valor) };
}
