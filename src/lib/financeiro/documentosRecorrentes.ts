// Despesas recorrentes, Fase 2 (02/12/2026): o documento do mes chegou? E, se nao chegou perto do vencimento, avisa.
//
// Fontes, porque o eDocs sozinho nao basta (medido em 02/12/2026: so' 5 dos 30 fornecedores com PRV recorrente emitem NF-e;
// o resto e' NFS-e, NF3e de energia, NFCom de telecom, CT-e ou nem tem NF -- aluguel, impostos, COPASA):
//   1. NF lancada no Senior (E440NFC), qualquer modelo;
//   2. NF-e recebida no eDocs (so' quando SENIORX_* esta configurado);
//   3. arquivo enviado na tela (NF, fatura, boleto, guia) -- cobre tudo.
// Um so' candidato no periodo, e que nao serve para outro mes/despesa: o vinculo e' automatico. Mais de um: a pessoa escolhe
// (licao da Selbetti/Sabara: nunca adivinhar entre varios). Documento ja usado em outro mes nao volta como candidato.
// GetDBInfo recusa filtro por data e travou com VLRBRU: le por fornecedor, ordenado, e filtra a data aqui.

import path from "path";
import { unlink } from "fs/promises";
import { prisma } from "@/lib/prisma";
import { consultarSenior } from "@/lib/senior/getDbInfo";
import { COD_EMP } from "@/lib/senior/ocsConferencia";
import { listarNotasRecebidas } from "@/lib/edocs/notasRecebidas";
import { conferirAnexo } from "@/lib/dossie/anexos";
import { UPLOAD_DIR, saveUploadedFile } from "@/lib/uploadValidation";
import { sendAvisoEmail } from "@/lib/mailer";
import { docNormalizado, emailsDe } from "./despesasRecorrentes";

export type Documento = { fonte: "SENIOR" | "EDOCS"; chave: string; numero: string; valor: number; emissao: string; descricao: string };
export const DIAS_ANTES_DO_VENCIMENTO = 45; // emissao aceita a partir de 45 dias antes do vencimento previsto...
export const DIAS_DEPOIS_DO_VENCIMENTO = 10; // ...ate 10 dias depois (conta que chega atrasada)

const DIA_MS = 86_400_000;
const somaDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10);
const semZeros = (v: string) => String(v ?? "").replace(/\D/g, "").replace(/^0+/, "");
const MODELO: Record<string, string> = { "55": "NF-e", "57": "CT-e", "62": "NFCom", "66": "NF3e" };

/** "FORNECEDORES DIVERSOS" junta folha, beneficios e guias de varios: nao da' para ligar NF por fornecedor. */
export const ehGenerico = (d: { fornecedorNome: string | null }) => /DIVERSOS/i.test(d.fornecedorNome ?? "");

/** Documentos do periodo do vencimento, sem os que ja estao em outro mes. Mais recente primeiro. */
export function candidatosDoMes(vencimento: string, docs: Documento[], usados: Set<string>): Documento[] {
  const de = somaDias(vencimento, -DIAS_ANTES_DO_VENCIMENTO), ate = somaDias(vencimento, DIAS_DEPOIS_DO_VENCIMENTO);
  return docs.filter((d) => d.emissao >= de && d.emissao <= ate && !usados.has(d.chave)).sort((a, b) => b.emissao.localeCompare(a.emissao));
}

/** A mesma NF no Senior e no eDocs vira uma so' (fica a do Senior, que ja passou pelo fiscal). */
export function juntarFontes(senior: Documento[], edocs: Documento[]): Documento[] {
  const ja = new Set(senior.map((d) => semZeros(d.numero)));
  return [...senior, ...edocs.filter((d) => !ja.has(semZeros(d.numero)))];
}

/** Precisa avisar? Sem documento, a partir de `diasAviso` dias antes do vencimento, uma vez por mes. */
export function precisaAvisar(c: { docFonte: string | null; alertaEnviadoEm: Date | null; prvVencimento: Date | null }, diasAviso: number, hoje: string): boolean {
  if (c.docFonte || c.alertaEnviadoEm || !c.prvVencimento) return false;
  return hoje >= somaDias(c.prvVencimento.toISOString().slice(0, 10), -diasAviso);
}

// ---------- leitura das fontes ----------

const dataBrIso = (v: string | undefined) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(String(v ?? ""));
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
};
const numBr = (v: string | undefined) => Number(String(v ?? "").replace(/\./g, "").replace(",", ".")) || 0;

/** NFs de entrada lancadas no Senior para estes fornecedores, emitidas a partir de `desde`. Mapa codFor -> documentos. */
export async function nfsDoSenior(codFors: string[], desde: string, consultar = consultarSenior): Promise<Map<string, Documento[]>> {
  const mapa = new Map<string, Documento[]>();
  const validos = [...new Set(codFors)].filter((c) => /^\d+$/.test(c));
  for (let i = 0; i < validos.length; i += 40) {
    const l = await consultar(
      `SELECT CODFOR, NUMNFC, CODSNF, DATEMI, VLRLIQ, CHVNEL FROM E440NFC WHERE CODEMP = ${COD_EMP} AND CODFOR IN (${validos.slice(i, i + 40).join(", ")}) ORDER BY DATEMI DESC`,
      { timeoutMs: 120_000 }
    );
    for (const r of l) {
      const emissao = dataBrIso(r.DATEMI);
      if (!emissao || emissao < desde) continue;
      const chv = String(r.CHVNEL ?? "").replace(/\D/g, "");
      const modelo = chv.length === 44 ? MODELO[chv.slice(20, 22)] ?? `modelo ${chv.slice(20, 22)}` : "NFS-e/sem chave";
      const doc: Documento = {
        fonte: "SENIOR", chave: `${r.CODFOR}|${r.NUMNFC}|${(r.CODSNF ?? "").trim()}`, numero: String(r.NUMNFC), valor: numBr(r.VLRLIQ), emissao,
        descricao: `NF ${r.NUMNFC}${r.CODSNF ? ` série ${r.CODSNF.trim()}` : ""} (${modelo}) lançada no Senior`,
      };
      mapa.set(r.CODFOR, [...(mapa.get(r.CODFOR) ?? []), doc]);
    }
  }
  return mapa;
}

/** NF-e do eDocs por CNPJ. null = eDocs nao configurado ou fora do ar (a busca segue so' com o Senior). */
export async function nfesDoEdocs(desde: string): Promise<{ porCnpj: Map<string, Documento[]> | null; erro: string | null }> {
  try {
    const porCnpj = new Map<string, Documento[]>();
    for (const n of await listarNotasRecebidas()) {
      if (!n.emissao || n.emissao < desde) continue;
      const doc: Documento = { fonte: "EDOCS", chave: n.chave, numero: n.numero, valor: n.valor, emissao: n.emissao, descricao: `NF-e ${n.numero} série ${n.serie} no eDocs` };
      const cnpj = docNormalizado(n.cnpj);
      porCnpj.set(cnpj, [...(porCnpj.get(cnpj) ?? []), doc]);
    }
    return { porCnpj, erro: null };
  } catch (e) {
    return { porCnpj: null, erro: (e as Error).message };
  }
}

// ---------- verificacao (agendador e botao) ----------

export type Fontes = {
  senior: (codFors: string[], desde: string) => Promise<Map<string, Documento[]>>;
  edocs: (desde: string) => Promise<{ porCnpj: Map<string, Documento[]> | null; erro: string | null }>;
  avisar: (para: string, assunto: string, texto: string) => Promise<boolean>;
};
export const fontesReais: Fontes = {
  senior: (c, d) => nfsDoSenior(c, d),
  edocs: (d) => nfesDoEdocs(d),
  // `para` pode ter varios e-mails (cadastro: "a@x; b@x"): vao todos no mesmo aviso
  avisar: (para, subject, text) => sendAvisoEmail({ to: (emailsDe(para) ?? []).map((email) => ({ email, name: email })), subject, text }),
};

export type ResultadoVerificacao = { verificados: number; vinculados: number; aEscolher: number; avisados: number; semAviso: string[]; avisos: string[] };
const moeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const br = (iso: string) => iso.split("-").reverse().join("/");

/**
 * Procura o documento de cada mes previsto (vencimento de 30 dias atras ate 45 dias a frente), vincula quando ha um so'
 * candidato e avisa o responsavel quando falta documento perto do vencimento. Le o Senior uma vez so' (fila unica).
 */
export async function verificarDocumentos(hoje: string, fontes: Fontes = fontesReais): Promise<ResultadoVerificacao> {
  const r: ResultadoVerificacao = { verificados: 0, vinculados: 0, aEscolher: 0, avisados: 0, semAviso: [], avisos: [] };
  const ciclos = await prisma.despesaRecorrenteCiclo.findMany({
    where: {
      status: "PREVISTA", despesa: { ativa: true },
      prvVencimento: { gte: new Date(`${somaDias(hoje, -30)}T00:00:00Z`), lte: new Date(`${somaDias(hoje, DIAS_ANTES_DO_VENCIMENTO)}T00:00:00Z`) },
    },
    include: { despesa: true },
  });
  if (!ciclos.length) return r;

  const desde = somaDias(hoje, -30 - DIAS_ANTES_DO_VENCIMENTO);
  const senior = await fontes.senior(ciclos.filter((c) => !ehGenerico(c.despesa)).map((c) => c.despesa.codFor), desde);
  const precisaEdocs = ciclos.some((c) => c.despesa.cnpj);
  const edocs = precisaEdocs ? await fontes.edocs(desde) : { porCnpj: null, erro: null };
  if (precisaEdocs && edocs.erro) r.avisos.push(`eDocs não consultado (${edocs.erro}); a busca usou só o Senior.`);

  const usados = new Set((await prisma.despesaRecorrenteCiclo.findMany({ where: { docChave: { not: null } }, select: { docChave: true } })).map((c) => c.docChave!));
  const candidatos = new Map<string, Documento[]>();
  const vezes = new Map<string, number>(); // em quantos meses/despesas o documento aparece
  for (const c of ciclos) {
    // fornecedor generico: as NFs dele sao avulsas, nao desta despesa; o documento vem so' pelo envio do arquivo
    const docs = ehGenerico(c.despesa) ? [] : juntarFontes(senior.get(c.despesa.codFor) ?? [], (c.despesa.cnpj && edocs.porCnpj?.get(docNormalizado(c.despesa.cnpj))) || []);
    const l = candidatosDoMes(c.prvVencimento!.toISOString().slice(0, 10), docs, usados);
    candidatos.set(c.id, l);
    for (const d of l) vezes.set(d.chave, (vezes.get(d.chave) ?? 0) + 1);
  }

  const agora = new Date();
  const faltando: typeof ciclos = [];
  for (const c of ciclos) {
    r.verificados++;
    const l = candidatos.get(c.id)!;
    if (l.length === 1 && vezes.get(l[0].chave) === 1) {
      const d = l[0];
      // updateMany com status: se alguem vinculou na tela enquanto a busca rodava, nao sobrescreve
      const n = await prisma.despesaRecorrenteCiclo.updateMany({
        where: { id: c.id, status: "PREVISTA", docFonte: null },
        data: { status: "DOC_RECEBIDO", docFonte: d.fonte, docChave: d.chave, docNumero: d.numero, docValor: d.valor, docEmissao: new Date(`${d.emissao}T00:00:00Z`), docVinculadoPor: "automático", docVinculadoEm: agora, candidatos: null, verificadoEm: agora },
      });
      if (n.count) { r.vinculados++; continue; }
    }
    await prisma.despesaRecorrenteCiclo.update({ where: { id: c.id }, data: { candidatos: l.length ? JSON.stringify(l) : null, verificadoEm: agora } });
    if (l.length) r.aEscolher++;
    if (precisaAvisar(c, c.despesa.diasAvisoNf, hoje)) faltando.push(c);
  }

  // um e-mail por responsavel com todas as despesas dele que estao sem documento
  const porResp = new Map<string, typeof ciclos>();
  for (const c of faltando) {
    const email = c.despesa.responsavelEmail;
    if (!email) {
      r.semAviso.push(`${c.despesa.descricao} ${c.competencia}`);
      await prisma.despesaRecorrenteCiclo.update({ where: { id: c.id }, data: { alertaErro: "Sem responsável cadastrado: ninguém foi avisado." } });
      continue;
    }
    porResp.set(email, [...(porResp.get(email) ?? []), c]);
  }
  for (const [email, lista] of porResp) {
    const linhas = lista.map((c) => {
      const venc = c.prvVencimento!.toISOString().slice(0, 10);
      const l = candidatos.get(c.id)!;
      return `- ${c.despesa.descricao} (${c.despesa.fornecedorNome ?? c.despesa.codFor}): vence ${br(venc)}, previsto ${moeda(c.prvValor ?? c.despesa.valorEstimado)}` +
        (l.length ? ` - há ${l.length} documento(s) possível(is) para escolher na tela` : " - nenhum documento encontrado");
    });
    const ok = await fontes.avisar(
      email,
      `Despesas recorrentes: ${lista.length} documento(s) do mês ainda não recebido(s)`,
      [
        "Olá,",
        "",
        "As despesas abaixo estão perto do vencimento e o documento do mês (NF, fatura, boleto ou guia) ainda não está no sistema:",
        "",
        ...linhas,
        "",
        "Anexe o documento ou escolha a NF em Financeiro > Despesas recorrentes (aba Controle).",
        process.env.NEXTAUTH_URL ? `${process.env.NEXTAUTH_URL.replace(/\/$/, "")}/despesas-recorrentes` : "",
      ].join("\n")
    );
    for (const c of lista) {
      await prisma.despesaRecorrenteCiclo.update({ where: { id: c.id }, data: ok ? { alertaEnviadoEm: agora, alertaErro: null } : { alertaErro: "O e-mail de aviso não foi enviado (SMTP de avisos não configurado ou recusou)." } });
    }
    if (ok) r.avisados += lista.length;
    else r.avisos.push(`Não foi possível enviar o aviso para ${email}.`);
  }
  return r;
}

// ---------- acoes da tela ----------

type Usuario = { id?: string | null; nome?: string | null };

/** Usa um dos candidatos guardados na ultima busca (a tela so' manda a chave). */
export async function escolherDocumento(cicloId: string, chave: string, u: Usuario) {
  const c = await prisma.despesaRecorrenteCiclo.findUnique({ where: { id: cicloId } });
  if (!c) throw new Error("Mês não encontrado.");
  if (c.docFonte) throw new Error("Este mês já tem documento. Desvincule antes de trocar.");
  const d = (JSON.parse(c.candidatos ?? "[]") as Documento[]).find((x) => x.chave === chave);
  if (!d) throw new Error("Documento não está entre os candidatos deste mês. Busque de novo.");
  if (await prisma.despesaRecorrenteCiclo.count({ where: { docChave: chave } })) throw new Error("Este documento já está em outro mês.");
  await prisma.despesaRecorrenteCiclo.update({
    where: { id: cicloId },
    data: { status: "DOC_RECEBIDO", docFonte: d.fonte, docChave: d.chave, docNumero: d.numero, docValor: d.valor, docEmissao: new Date(`${d.emissao}T00:00:00Z`), docVinculadoPor: u.nome ?? "?", docVinculadoEm: new Date(), candidatos: null },
  });
}

/** Desfaz o vinculo (engano). Os arquivos enviados continuam no mes. */
export async function desvincularDocumento(cicloId: string) {
  const c = await prisma.despesaRecorrenteCiclo.findUnique({ where: { id: cicloId } });
  if (!c) throw new Error("Mês não encontrado.");
  if (c.status !== "DOC_RECEBIDO") throw new Error("Este mês não tem documento vinculado.");
  await prisma.despesaRecorrenteCiclo.update({
    where: { id: cicloId },
    data: { status: "PREVISTA", docFonte: null, docChave: null, docNumero: null, docValor: null, docEmissao: null, docVinculadoPor: null, docVinculadoEm: null },
  });
}

export const LIMITES_DOC = { arquivosPorMes: 10 };

/**
 * Guarda os arquivos do mes (PDF/JPG/PNG conferidos pelo conteudo). Sem documento vinculado, o envio vira o documento do mes
 * (fonte UPLOAD) com o numero/valor/emissao digitados; com documento do Senior/eDocs, so' acrescenta os arquivos.
 */
export async function enviarDocumento(
  cicloId: string,
  arquivos: { nome: string; bytes: Uint8Array }[],
  dados: { numero?: string; valor?: number; emissao?: string },
  u: Usuario
): Promise<{ nome: string; ok: boolean; erro?: string }[]> {
  const c = await prisma.despesaRecorrenteCiclo.findUnique({ where: { id: cicloId }, include: { _count: { select: { anexos: true } } } });
  if (!c) throw new Error("Mês não encontrado.");
  if (!arquivos.length) throw new Error("Nenhum arquivo enviado.");
  if (dados.valor !== undefined && !(dados.valor > 0)) throw new Error("Valor do documento inválido.");
  if (dados.emissao && !/^\d{4}-\d{2}-\d{2}$/.test(dados.emissao)) throw new Error("Data de emissão inválida.");
  let total = c._count.anexos;
  const res: { nome: string; ok: boolean; erro?: string }[] = [];
  for (const a of arquivos) {
    try {
      if (total >= LIMITES_DOC.arquivosPorMes) throw new Error(`Limite de ${LIMITES_DOC.arquivosPorMes} arquivos por mês.`);
      const { tipo } = await conferirAnexo(a.bytes);
      const nome = a.nome.trim().slice(0, 200) || "documento";
      const salvo = await saveUploadedFile(new File([new Uint8Array(a.bytes)], nome, { type: tipo }), "despesas-recorrentes");
      try {
        await prisma.despesaRecorrenteAnexo.create({ data: { cicloId, nome, tipo, caminho: salvo.filePath, bytes: salvo.fileSize, criadoPorId: u.id ?? null, criadoPorNome: u.nome ?? null } });
      } catch (e) {
        await unlink(path.join(UPLOAD_DIR, salvo.filePath)).catch(() => {});
        throw e;
      }
      total++;
      res.push({ nome: a.nome, ok: true });
    } catch (e) {
      res.push({ nome: a.nome, ok: false, erro: (e as Error).message });
    }
  }
  if (res.some((x) => x.ok) && !c.docFonte) {
    await prisma.despesaRecorrenteCiclo.update({
      where: { id: cicloId },
      data: {
        status: "DOC_RECEBIDO", docFonte: "UPLOAD", docNumero: dados.numero?.trim().slice(0, 30) || null, docValor: dados.valor ?? null,
        docEmissao: dados.emissao ? new Date(`${dados.emissao}T00:00:00Z`) : null, docVinculadoPor: u.nome ?? "?", docVinculadoEm: new Date(), candidatos: null,
      },
    });
  }
  return res;
}

/** Tira um arquivo do mes e apaga do disco. Se era o unico e o documento do mes veio do upload, o mes volta a "sem documento". */
export async function removerArquivo(cicloId: string, anexoId: string) {
  const a = await prisma.despesaRecorrenteAnexo.findFirst({ where: { id: anexoId, cicloId } });
  if (!a) return null;
  await prisma.despesaRecorrenteAnexo.delete({ where: { id: a.id } });
  await unlink(path.join(UPLOAD_DIR, a.caminho)).catch(() => {});
  const c = await prisma.despesaRecorrenteCiclo.findUnique({ where: { id: cicloId }, include: { _count: { select: { anexos: true } } } });
  if (c && c.status === "DOC_RECEBIDO" && c.docFonte === "UPLOAD" && c._count.anexos === 0) await desvincularDocumento(cicloId);
  return a;
}
