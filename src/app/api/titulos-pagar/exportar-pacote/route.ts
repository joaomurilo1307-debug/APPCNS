import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import * as XLSX from "xlsx";
import JSZip from "jszip";
import { authOptions } from "@/lib/auth";
import { negarSemModulo } from "@/lib/acesso/servidor";
import { prisma } from "@/lib/prisma";
import { carregarVinculosOc, carregarGruposFornecedores } from "@/lib/senior/vinculosOc";
import { UPLOAD_DIR } from "@/lib/uploadValidation";
import { criarMotorVinculo, aplicarCorrecaoManual } from "@/lib/vinculoOcTitulo";
import { criarIndiceDossies } from "@/lib/dossieTitulo";
import { lerPdfDoDossie } from "@/lib/dossie/anexos";
import { carregarCatalogoFormasPagamento } from "@/lib/senior/formasPagamento";
import { ehCartaoCredito } from "@/lib/pagamentos/cartaoCredito";

// Pacote pra mandar pra fora do sistema (30/09/2026, pedido do João: "quando
// eu exportar os que selecionei já vem uma pasta com o dossiê deles"): um
// ZIP com Relatorio.xlsx (mesma lista + linha de TOTAL) + o PDF do dossiê de
// cada título que tiver um gerado. Título sem dossiê fica listado num
// aviso.txt em vez de sumir silenciosamente -- ninguém deve achar que "tá
// tudo aí" quando faltou peça.

const bodySchema = z.object({ ids: z.array(z.string()).min(1).max(500) });

const REVISAO_LABEL: Record<string, string> = {
  APROVADO: "Aprovado",
  CORRIGIDO: "Corrigido",
  SEM_OC_CONFIRMADO: "Sem OC (confirmado)",
  AGUARDANDO_COMPRAS: "Aguardando compras",
  ENVIADO_AGUARDANDO_BAIXA: "Enviado (aguarda baixa Senior)",
};

function formatData(d: Date | null) {
  if (!d) return "";
  return d.toLocaleDateString("pt-BR", { timeZone: "UTC" });
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  const user = session.user as any;
  const negado = await negarSemModulo(session.user as any, "programacao_pagamento");
  if (negado) return negado;

  const body = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Dados inválidos" }, { status: 422 });

  const titulos = await prisma.tituloContasAPagar.findMany({ where: { id: { in: parsed.data.ids } } });
  if (titulos.length === 0) return NextResponse.json({ error: "Nenhum título encontrado" }, { status: 404 });

  // Mesmo motor de dossiê<->título do titulos-pagar/route.ts (ver
  // src/lib/dossieTitulo.ts): sinal mais forte é a OC já confirmada pelo
  // motor de vínculo, não a string crua de DossieOC.titulos -- por isso
  // busca TODOS os dossiês (não só os que batem numTit literal) e TODAS as
  // OCs, igual a Programação de Pagamento já faz.
  const [ocs, dossies] = await Promise.all([
    prisma.aprovacaoSenior.findMany({
      select: {
        numOcp: true, codFil: true, fornecedorCodigo: true, fornecedorNome: true,
        valor: true, dataEmissao: true, situacaoAtual: true, usuNumTit: true,
        usuNumNfc: true, codccu: true, contratoNome: true, temRateio: true, previsaoPagamento: true,
      },
    }),
    prisma.dossieOC.findMany({
      select: { id: true, numOcp: true, codFor: true, titulos: true, status: true, motivo: true, arquivoPath: true, geradoEm: true },
      orderBy: { geradoEm: "desc" },
    }),
  ]);
  const vinculosManuais = await prisma.tituloOcVinculo.findMany();
  const vinculoManualDe = new Map(vinculosManuais.map((v) => [`${v.numTit}|${v.codFil}|${v.codFor}`, v.numOcp]));
  const motor = criarMotorVinculo(ocs, await carregarVinculosOc(prisma), await carregarGruposFornecedores());
  const ocPorNumero = new Map(ocs.map((o) => [o.numOcp, o]));
  const indiceDossies = criarIndiceDossies(dossies);
  function dossieDe(t: (typeof titulos)[number]) {
    const numOcpVinculado = aplicarCorrecaoManual({ numOcpCorrigido: vinculoManualDe.get(`${t.numTit}|${t.codFil}|${t.codFor}`) ?? t.numOcpCorrigido }, (n) => ocPorNumero.get(n), motor.ocRelacionadaDe(t)).ocRelacionada?.numOcp;
    return indiceDossies.dossieDoTitulo({ numTit: t.numTit, codFor: t.codFor, numOcp: numOcpVinculado });
  }

  // ---------- Excel ----------
  const catalogoFormas = await carregarCatalogoFormasPagamento();
  const linhas = titulos.map((t) => ({
    "Título": t.numTit,
    "Fornecedor": t.fornecedorNome ?? `código ${t.codFor}`,
    "Status revisão": ehCartaoCredito(t.codFpg, t.codFpg ? catalogoFormas.get(t.codFpg) : null) ? "Cartão de Crédito" : t.revisadoStatus ? REVISAO_LABEL[t.revisadoStatus] || t.revisadoStatus : "Não revisado",
    "Revisado por": t.revisadoPorNome || "",
    "Centro de custo": t.ccuNome || "",
    "Vencto programado": formatData(t.vencimentoProgramado),
    "Forma de pagamento": t.codFpg ? catalogoFormas.get(t.codFpg) ?? `Forma ${t.codFpg}` : "",
    "Valor original": t.valorOriginal,
    "Valor em aberto": t.valorAberto,
    "Situação": t.pago ? "Pago" : "Não pago",
    "Dossiê incluso": dossieDe(t)?.arquivoPath ? "Sim" : "Não",
  }));
  linhas.push({
    "Título": "TOTAL",
    "Fornecedor": "", "Status revisão": "", "Revisado por": "", "Centro de custo": "", "Vencto programado": "", "Forma de pagamento": "",
    "Valor original": titulos.reduce((s, t) => s + t.valorOriginal, 0),
    "Valor em aberto": titulos.reduce((s, t) => s + t.valorAberto, 0),
    "Situação": `${titulos.length} título(s)`,
    "Dossiê incluso": "",
  });
  const ws = XLSX.utils.json_to_sheet(linhas);
  ws["!cols"] = [
    { wch: 14 }, { wch: 38 }, { wch: 20 }, { wch: 20 }, { wch: 22 },
    { wch: 16 }, { wch: 24 }, { wch: 16 }, { wch: 16 }, { wch: 12 }, { wch: 14 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Selecionados p_ pagamento");
  const excelBuffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;

  // ---------- ZIP: Excel + dossiês ----------
  const zip = new JSZip();
  const hoje = new Date().toISOString().slice(0, 10);
  zip.file(`Relatorio_Selecionados_${hoje}.xlsx`, excelBuffer);

  const semDossie: string[] = [];
  for (const t of titulos) {
    const dossie = dossieDe(t);
    if (!dossie?.arquivoPath) {
      semDossie.push(`${t.numTit} — ${t.fornecedorNome ?? "fornecedor código " + t.codFor} — ${dossie?.motivo || "sem dossiê gerado"}`);
      continue;
    }
    try {
      const bytes = await lerPdfDoDossie(dossie); // com os anexos do "Editar dossiê"
      const nomeSeguro = t.numTit.replace(/[\\/:*?"<>|]/g, "_");
      zip.file(`dossies/${nomeSeguro}.pdf`, bytes);
    } catch {
      semDossie.push(`${t.numTit} — ${t.fornecedorNome ?? "fornecedor código " + t.codFor} — arquivo do dossiê não encontrado em disco`);
    }
  }
  if (semDossie.length > 0) {
    zip.file(
      "titulos_sem_dossie.txt",
      `${semDossie.length} de ${titulos.length} título(s) NÃO têm dossiê incluso neste pacote:\n\n${semDossie.join("\n")}`
    );
  }

  const zipBuffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  return new NextResponse(new Uint8Array(zipBuffer), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="Pagamento_Selecionados_${hoje}.zip"`,
      "Content-Length": String(zipBuffer.length),
    },
  });
}

