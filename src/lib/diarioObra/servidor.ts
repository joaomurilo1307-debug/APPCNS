// Diario de Obra SVPM no servidor: leitura/gravacao do relatorio do dia e dos anexos (croqui e registro fotografico).
// Regras puras (limpeza, datas) em ./rdo.ts.

import { mkdir, readFile, unlink, writeFile } from "fs/promises";
import crypto from "crypto";
import path from "path";
import { prisma } from "@/lib/prisma";
import { UPLOAD_DIR } from "@/lib/uploadValidation";
import { tipoPeloConteudo } from "@/lib/dossie/anexos";
import { conflitoDeVersao, dataDoBanco, dataParaBanco, limitesDoMes, rdoDoBanco, rdoParaBanco, rdoTemConteudo, type Rdo } from "./rdo";
import { agruparCadastros, type TipoCadastro } from "./cadastros";

export const PASTA_ANEXOS = "diario-obra-svpm";
export const LIMITES_ANEXO = { bytesPorArquivo: 15 * 1024 * 1024, arquivosPorDia: 40 };

type Autor = { id: string; nome: string | null };

const anexoParaTela = (a: { id: string; nome: string; tipo: string; bytes: number; legenda: string | null; criadoPorNome: string | null; criadoEm: Date }) => ({
  id: a.id,
  nome: a.nome,
  tipo: a.tipo,
  bytes: a.bytes,
  legenda: a.legenda ?? "",
  criadoPorNome: a.criadoPorNome,
  criadoEm: a.criadoEm.toISOString(),
});

/** Resumo de cada dia do mes que tem relatorio (para pintar o calendario). */
export async function resumoDoMes(mes: string) {
  const { de, ate } = limitesDoMes(mes);
  const linhas = await prisma.diarioObraSvpm.findMany({
    where: { data: { gte: de, lt: ate } },
    orderBy: { data: "asc" },
    include: { _count: { select: { anexos: true } } },
  });
  return linhas.map((l) => {
    const rdo = rdoDoBanco(l);
    return {
      data: dataDoBanco(l.data),
      completo: rdoTemConteudo(rdo),
      atividades: rdo.atividades.slice(0, 140),
      tempoManha: rdo.tempoManha,
      tempoTarde: rdo.tempoTarde,
      pessoas: rdo.equipe.length,
      anexos: l._count.anexos,
      atualizadoPorNome: l.atualizadoPorNome,
      atualizadoEm: l.atualizadoEm.toISOString(),
    };
  });
}

/** O relatorio do dia (ou null) e, para um dia novo, o ultimo relatorio anterior (para copiar cabecalho, equipe e marcos) e o numero de folha sugerido. */
export async function relatorioDoDia(data: string) {
  const dia = dataParaBanco(data);
  const linha = await prisma.diarioObraSvpm.findUnique({ where: { data: dia }, include: { anexos: { orderBy: { criadoEm: "asc" } } } });
  const anteriorLinha = await prisma.diarioObraSvpm.findFirst({ where: { data: { lt: dia } }, orderBy: { data: "desc" } });
  const antes = await prisma.diarioObraSvpm.count({ where: { data: { lt: dia } } });
  return {
    data,
    rdo: linha ? rdoDoBanco(linha) : null,
    anexos: linha ? linha.anexos.map(anexoParaTela) : [],
    criadoPorNome: linha?.criadoPorNome ?? null,
    criadoEm: linha?.criadoEm.toISOString() ?? null,
    atualizadoPorNome: linha?.atualizadoPorNome ?? null,
    atualizadoEm: linha?.atualizadoEm.toISOString() ?? null,
    // relatorios de antes de 18/12/2026: assinatura era o nome digitado e havia "Material recebido ou retirado" (so' leitura)
    legado: linha ? { assinaturaConsominas: linha.assinaturaConsominas ?? "", assinaturaCliente: linha.assinaturaCliente ?? "", materialRecebido: linha.materialRecebido ?? "" } : null,
    anterior: anteriorLinha ? { data: dataDoBanco(anteriorLinha.data), rdo: rdoDoBanco(anteriorLinha) } : null,
    folhaSugerida: String(antes + 1),
  };
}

/**
 * Grava (cria ou substitui) o relatorio do dia. `base` = versao que a tela tinha ao comecar a editar (ver conflitoDeVersao): o celular pode
 * enviar horas depois de preencher, e nao pode apagar calado o que outra pessoa gravou nesse meio tempo.
 */
export async function salvarRelatorio(data: string, rdo: Rdo, autor: Autor, base?: string | null): Promise<{ conflito: boolean }> {
  const dia = dataParaBanco(data);
  const campos = rdoParaBanco(rdo);
  const existia = await prisma.diarioObraSvpm.findUnique({ where: { data: dia } });
  if (existia && conflitoDeVersao({ atualizadoEm: existia.atualizadoEm.toISOString(), rdo: rdoDoBanco(existia) }, base, rdo)) return { conflito: true };
  if (existia && base !== undefined) {
    // so' grava se ninguem gravou entre a leitura acima e agora
    const { count } = await prisma.diarioObraSvpm.updateMany({ where: { id: existia.id, atualizadoEm: existia.atualizadoEm }, data: { ...campos, atualizadoPorId: autor.id, atualizadoPorNome: autor.nome } });
    if (!count) return { conflito: true };
  }
  const linha =
    existia && base !== undefined
      ? existia
      : await prisma.diarioObraSvpm.upsert({
          where: { data: dia },
          create: { data: dia, ...campos, criadoPorId: autor.id, criadoPorNome: autor.nome, atualizadoPorId: autor.id, atualizadoPorNome: autor.nome },
          update: { ...campos, atualizadoPorId: autor.id, atualizadoPorNome: autor.nome },
        });
  await prisma.auditLog.create({
    data: { userId: autor.id, action: existia ? "DIARIO_OBRA_SVPM_EDITADO" : "DIARIO_OBRA_SVPM_CRIADO", entityType: "DiarioObraSvpm", entityId: linha.id, metadata: JSON.stringify({ data }) },
  });
  return { conflito: false };
}

/** Grava em UPLOAD_DIR/diario-obra-svpm/AAAA-MM-DD/<uuid>-<nome seguro>; devolve o caminho relativo (o que vai para o banco). */
async function gravarNoDisco(bytes: Uint8Array, nome: string, data: string) {
  const subDir = path.join(PASTA_ANEXOS, data);
  const seguro = `${crypto.randomUUID()}-${nome.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120)}`;
  await mkdir(path.join(UPLOAD_DIR, subDir), { recursive: true });
  await writeFile(path.join(UPLOAD_DIR, subDir, seguro), bytes);
  return { filePath: path.join(subDir, seguro), fileSize: bytes.length };
}

/** Garante que o dia tem relatorio (anexar foto antes de salvar o resto cria o relatorio em branco). */
async function diarioDoDia(data: string, autor: Autor) {
  const dia = dataParaBanco(data);
  return (
    (await prisma.diarioObraSvpm.findUnique({ where: { data: dia } })) ??
    (await prisma.diarioObraSvpm.create({
      data: { data: dia, equipe: [], marcos: [], pontosApoio: [], criadoPorId: autor.id, criadoPorNome: autor.nome, atualizadoPorId: autor.id, atualizadoPorNome: autor.nome },
    }))
  );
}

/** Anexa croquis e fotos ao dia. Cada arquivo e' conferido pelo conteudo (JPG, PNG ou PDF); o resultado diz o que entrou e o que foi recusado.
 * `id` (UUID criado no aparelho) evita foto repetida: se a resposta se perdeu e o celular mandar de novo, o arquivo que ja' entrou conta como ok. */
export async function anexarArquivos(data: string, arquivos: { nome: string; bytes: Uint8Array; id?: string }[], legenda: string, autor: Autor) {
  const diario = await diarioDoDia(data, autor);
  let jaTem = await prisma.diarioObraSvpmAnexo.count({ where: { diarioId: diario.id } });
  const resultado: { nome: string; ok: boolean; erro?: string }[] = [];
  for (const a of arquivos) {
    if (a.id && (await prisma.diarioObraSvpmAnexo.findFirst({ where: { id: a.id, diarioId: diario.id }, select: { id: true } }))) {
      resultado.push({ nome: a.nome, ok: true });
      continue;
    }
    const tipo = tipoPeloConteudo(a.bytes);
    let erro: string | undefined;
    if (!a.bytes.length) erro = "Arquivo vazio.";
    else if (a.bytes.length > LIMITES_ANEXO.bytesPorArquivo) erro = "Arquivo maior que 15 MB.";
    else if (!tipo) erro = "Só é possível anexar foto (JPG ou PNG) ou PDF.";
    else if (jaTem >= LIMITES_ANEXO.arquivosPorDia) erro = `Limite de ${LIMITES_ANEXO.arquivosPorDia} arquivos por dia.`;
    if (erro || !tipo) {
      resultado.push({ nome: a.nome, ok: false, erro });
      continue;
    }
    const salvo = await gravarNoDisco(a.bytes, a.nome, data);
    await prisma.diarioObraSvpmAnexo.create({
      data: { ...(a.id ? { id: a.id } : {}), diarioId: diario.id, nome: a.nome.slice(0, 200), tipo, caminho: salvo.filePath, bytes: salvo.fileSize, legenda: legenda.trim().slice(0, 300) || null, criadoPorId: autor.id, criadoPorNome: autor.nome },
    });
    jaTem++;
    resultado.push({ nome: a.nome, ok: true });
  }
  if (resultado.some((r) => r.ok)) {
    await prisma.auditLog.create({ data: { userId: autor.id, action: "DIARIO_OBRA_SVPM_ANEXO", entityType: "DiarioObraSvpm", entityId: diario.id, metadata: JSON.stringify({ data, resultado }) } });
  }
  return resultado;
}

export async function anexoDoDia(data: string, anexoId: string) {
  return prisma.diarioObraSvpmAnexo.findFirst({ where: { id: anexoId, diario: { data: dataParaBanco(data) } } });
}

export async function lerAnexo(caminho: string) {
  return readFile(path.join(UPLOAD_DIR, caminho)).catch(() => null);
}

export async function removerAnexo(data: string, anexoId: string, autor: Autor) {
  const a = await anexoDoDia(data, anexoId);
  if (!a) return null;
  await prisma.diarioObraSvpmAnexo.delete({ where: { id: a.id } });
  await unlink(path.join(UPLOAD_DIR, a.caminho)).catch(() => {});
  await prisma.auditLog.create({ data: { userId: autor.id, action: "DIARIO_OBRA_SVPM_ANEXO_REMOVIDO", entityType: "DiarioObraSvpm", entityId: a.diarioId, metadata: JSON.stringify({ data, nome: a.nome, bytes: a.bytes }) } });
  return a;
}

// ---------------------------------------------------------------- cadastros (listas de escolha)

/** Cadastros ativos, por tipo. */
export async function listarCadastros() {
  return agruparCadastros(await prisma.diarioObraSvpmCadastro.findMany({ where: { ativo: true }, select: { id: true, tipo: true, nome: true, funcao: true } }));
}

/** Cadastra (ou reativa, se o mesmo nome ja existiu e foi desativado). */
export async function cadastrar(tipo: TipoCadastro, nome: string, funcao: string | null, autor: Autor) {
  const existente = await prisma.diarioObraSvpmCadastro.findUnique({ where: { tipo_nome: { tipo, nome } } });
  if (existente?.ativo) return { ok: false as const, erro: `"${nome}" já está cadastrado.` };
  const linha = existente
    ? await prisma.diarioObraSvpmCadastro.update({ where: { id: existente.id }, data: { ativo: true, funcao } })
    : await prisma.diarioObraSvpmCadastro.create({ data: { tipo, nome, funcao, criadoPorNome: autor.nome } });
  await prisma.auditLog.create({ data: { userId: autor.id, action: "DIARIO_OBRA_SVPM_CADASTRO", entityType: "DiarioObraSvpmCadastro", entityId: linha.id, metadata: JSON.stringify({ tipo, nome, funcao }) } });
  return { ok: true as const, id: linha.id };
}

/** Altera nome/funcao de um cadastro ativo. Os relatorios ja gravados continuam com o texto antigo. */
export async function alterarCadastro(id: string, nome: string, funcao: string | null, autor: Autor) {
  const atual = await prisma.diarioObraSvpmCadastro.findFirst({ where: { id, ativo: true } });
  if (!atual) return { ok: false as const, erro: "Cadastro não encontrado." };
  if (nome !== atual.nome && (await prisma.diarioObraSvpmCadastro.findUnique({ where: { tipo_nome: { tipo: atual.tipo, nome } } }))) {
    return { ok: false as const, erro: `Já existe "${nome}" neste cadastro.` };
  }
  await prisma.diarioObraSvpmCadastro.update({ where: { id }, data: { nome, funcao: atual.tipo === "PESSOA" ? funcao : null } });
  await prisma.auditLog.create({ data: { userId: autor.id, action: "DIARIO_OBRA_SVPM_CADASTRO_ALTERADO", entityType: "DiarioObraSvpmCadastro", entityId: id, metadata: JSON.stringify({ antes: atual.nome, depois: nome, funcao }) } });
  return { ok: true as const };
}

/** Tira da lista (desativa). Nao apaga: os relatorios ja gravados guardam o texto, e cadastrar de novo o mesmo nome reativa. */
export async function desativarCadastro(id: string, autor: Autor) {
  const atual = await prisma.diarioObraSvpmCadastro.findFirst({ where: { id, ativo: true } });
  if (!atual) return false;
  await prisma.diarioObraSvpmCadastro.update({ where: { id }, data: { ativo: false } });
  await prisma.auditLog.create({ data: { userId: autor.id, action: "DIARIO_OBRA_SVPM_CADASTRO_REMOVIDO", entityType: "DiarioObraSvpmCadastro", entityId: id, metadata: JSON.stringify({ tipo: atual.tipo, nome: atual.nome }) } });
  return true;
}
