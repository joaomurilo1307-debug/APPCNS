// Dossie de titulo SEM OC (pedido da Renata, 03/12/2026): nao ha' o que gerar da Senior, entao o dossie e' so' uma capa de
// 1 pagina (titulo + fornecedor) onde se anexam os documentos pelo "Editar dossie". Como tem PDF (a capa), abrir, anexar e
// o "Exportar pacote" funcionam como em qualquer dossie. numOcp fica nulo: a geracao automatica (que busca por numOcp) ignora.

import { PDFDocument, PageSizes, StandardFonts } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { saveUploadedFile } from "@/lib/uploadValidation";

export type TituloSemOc = { numTit: string; codFil: string; codFor: string; fornecedorNome?: string | null };

export const chaveDoTitulo = (t: Pick<TituloSemOc, "codFil" | "codFor" | "numTit">) => `TIT|${t.codFil}|${t.codFor}|${t.numTit}`;

// Helvetica so' escreve WinAnsi; o resto vira "?".
const winAnsi = (s: string) => s.normalize("NFC").replace(/[^\x20-\x7E -ÿ]/g, "?");

export async function montarCapaSemOc(t: TituloSemOc): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fonte = await doc.embedFont(StandardFonts.Helvetica);
  const negrito = await doc.embedFont(StandardFonts.HelveticaBold);
  const pagina = doc.addPage(PageSizes.A4);
  const topo = PageSizes.A4[1] - 60;
  pagina.drawText("Dossiê de título sem OC", { x: 42, y: topo, size: 18, font: negrito });
  pagina.drawText(winAnsi(`Título: ${t.numTit}`), { x: 42, y: topo - 34, size: 12, font: fonte });
  pagina.drawText(winAnsi(`Fornecedor: ${t.fornecedorNome || `código ${t.codFor}`}`.slice(0, 90)), { x: 42, y: topo - 54, size: 12, font: fonte });
  pagina.drawText("Este título não tem OC. Os documentos anexados seguem nas próximas páginas.", { x: 42, y: topo - 84, size: 10, font: fonte });
  return doc.save();
}

/** Devolve o dossie sem OC deste titulo; cria (capa + registro) se ainda nao existe. */
export async function dossieDoTituloSemOc(t: TituloSemOc): Promise<{ id: string; criado: boolean }> {
  const chave = chaveDoTitulo(t);
  const existente = await prisma.dossieOC.findUnique({ where: { chave }, select: { id: true } });
  if (existente) return { id: existente.id, criado: false };
  const nome = `dossie-titulo-${t.numTit.replace(/[^A-Za-z0-9_-]/g, "_")}.pdf`;
  const bytes = await montarCapaSemOc(t);
  const salvo = await saveUploadedFile(new File([new Uint8Array(bytes)], nome, { type: "application/pdf" }), "dossies");
  const registro = await prisma.dossieOC.upsert({
    where: { chave },
    update: {},
    create: {
      chave, numOcp: null, codFil: t.codFil, codFor: t.codFor, titulos: [t.numTit], fornecedorNome: t.fornecedorNome ?? null,
      status: "SEM_OC", motivo: "Título sem OC: dossiê só com documentos anexados", origem: "APPCNS_TITULO",
      arquivoNome: nome, arquivoPath: salvo.filePath, arquivoBytes: salvo.fileSize,
    },
    select: { id: true },
  });
  return { id: registro.id, criado: true };
}
