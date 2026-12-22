import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { pessoasValidas } from "@/lib/pessoas";
import { lerArquivoCentral, planoDeImportacao, resumoResponsaveis } from "@/lib/carteira/importar";
import { paraData, sugerirUsuario } from "@/lib/carteira/regras";
import { autorizar, lerCorpo } from "@/lib/carteira/servidor";

// Carga inicial a partir do arquivo exportado da Central do Nucleo. So' o administrador. Em duas etapas: SIMULAR (nada e' gravado: mostra o que entraria e
// pede para ligar cada responsavel a uma pessoa) e GRAVAR. Repetir e' seguro: quem ja foi importado (pela origem) nao entra de novo nem perde edicao.
export async function POST(req: Request) {
  const a = await autorizar("editar");
  if (!a.ok) return a.resposta;
  if (a.usuario.role !== "ADMIN") return NextResponse.json({ error: "Só o administrador importa a carga." }, { status: 403 });

  const corpo = (await lerCorpo(req)) as { conteudo?: unknown; mapa?: unknown; gravar?: unknown } | null;
  const conteudo = typeof corpo?.conteudo === "string" ? corpo.conteudo : "";
  if (!conteudo.trim()) return NextResponse.json({ error: "Envie o conteúdo do arquivo." }, { status: 422 });
  if (conteudo.length > 5_000_000) return NextResponse.json({ error: "Arquivo grande demais (limite de 5 MB)." }, { status: 413 });

  const leitura = lerArquivoCentral(conteudo);
  if (!leitura.itens.length) return NextResponse.json({ error: "Nenhum item encontrado no arquivo.", avisos: leitura.avisos }, { status: 422 });

  const origens = leitura.itens.map((i) => i.origem).filter((o): o is string => !!o);
  const [existentes, numeros, usuarios] = await Promise.all([
    prisma.carteiraItem.findMany({ where: { origem: { in: origens } }, select: { origem: true } }),
    prisma.carteiraItem.findMany({ select: { numero: true } }),
    prisma.user.findMany({ where: { active: true, anonymizedAt: null, role: { not: "CLIENTE" } }, select: { id: true, name: true } }),
  ]);
  const plano = planoDeImportacao(
    leitura.itens,
    new Set(existentes.map((e) => e.origem).filter((o): o is string => !!o)),
    new Set(numeros.map((n) => n.numero)),
  );
  const responsaveis = resumoResponsaveis(plano.novos).map((r) => ({ ...r, sugestaoId: sugerirUsuario(r.chave, usuarios) }));

  if (corpo?.gravar !== true) {
    return NextResponse.json({
      simulacao: true,
      novos: plano.novos.length,
      jaExistem: plano.jaExistem,
      conceitosIgnorados: leitura.conceitos,
      avisos: leitura.avisos,
      responsaveis,
      itens: plano.novos.slice(0, 200).map((i) => ({ numero: i.numero, nome: i.nome, tipo: i.tipo, horizonte: i.horizonte, etapa: i.etapa, standby: i.standby, duvida: i.duvida, respChave: i.respChave })),
    });
  }

  // cada chave da Central so' vira responsavel se a pessoa escolhida for valida; o resto fica sem responsavel (a tela mostra em "Sem responsavel")
  const bruto = corpo.mapa && typeof corpo.mapa === "object" && !Array.isArray(corpo.mapa) ? (corpo.mapa as Record<string, unknown>) : {};
  const escolhidos = Array.from(new Set(Object.values(bruto).filter((v): v is string => typeof v === "string" && v.length > 0)));
  const validos = new Set(await pessoasValidas(escolhidos));
  const mapa = new Map<string, string>();
  for (const [chave, v] of Object.entries(bruto)) if (typeof v === "string" && validos.has(v)) mapa.set(chave, v);

  const dados: Prisma.CarteiraItemCreateManyInput[] = plano.novos.map((i) => ({
    numero: i.numero,
    nome: i.nome,
    nomeCompleto: i.nomeCompleto,
    tipo: i.tipo,
    area: i.area,
    tema: i.tema,
    horizonte: i.horizonte,
    prioridade: i.prioridade,
    etapa: i.etapa,
    situacao: i.situacao,
    standby: i.standby,
    duvida: i.duvida,
    arquivado: i.arquivado,
    responsavelId: i.respChave ? mapa.get(i.respChave) ?? null : null,
    prazo: paraData(i.prazo),
    proximoPasso: i.proximoPasso,
    proximoPassoData: paraData(i.proximoPassoData),
    precisa: i.precisa,
    resultadoEsperado: i.resultadoEsperado,
    observacao: i.observacao,
    onde: i.onde,
    bloqueio: i.bloqueio,
    impacto: i.impacto,
    urgencia: i.urgencia,
    esforco: i.esforco,
    risco: i.risco,
    ordem: i.ordem,
    origem: i.origem,
    extra: i.extra ? (i.extra as Prisma.InputJsonValue) : undefined,
    criadoPor: a.usuario.id,
    atualizadoPor: a.usuario.id,
  }));
  const r = await prisma.carteiraItem.createMany({ data: dados, skipDuplicates: true });
  return NextResponse.json({ gravado: true, criados: r.count, jaExistem: plano.jaExistem, conceitosIgnorados: leitura.conceitos, avisos: leitura.avisos });
}
