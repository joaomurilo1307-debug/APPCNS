import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import * as XLSX from "xlsx";
import type { Prisma } from "@prisma/client";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/auditLog";
import { negarSemEdicao } from "@/lib/acesso/servidor";
import { lerContratos, lerPropostas, resumirPropostas, type ContratoImportado, type PropostaImportada } from "@/lib/comercial/importar";
import { indicadoresContratos } from "@/lib/comercial/indicadores";
import { dataIso, hojeBr } from "@/lib/comercial/regras";
import type { ContratoTela } from "@/lib/comercial/tipos";

// Carga inicial das duas planilhas (so' o ADMIN): "Controle de propostas" e "Lista 7.5 de documentos externos dos contratos".
// Em duas etapas: sem confirmar so' le o arquivo e devolve a conferencia (quantas linhas, quanto por status), sem gravar nada;
// com confirmar=1 grava. Se ja' ha' registros, so' recarrega com substituir=1 e so' quando ninguem editou nada no modulo
// (a recarga apaga a carga anterior inteira e grava a nova). O arquivo e' lido como dados: nenhuma macro e' executada.
const LIMITE_BYTES = 15 * 1024 * 1024;
const LIMITE_LINHAS = 50_000;
const LOTE = 300;

function paraContratoTela(c: ContratoImportado, i: number): ContratoTela {
  return {
    id: `previa-${i}`,
    identificacao: c.identificacao,
    item: c.item,
    emissao: dataIso(c.emissao) || null,
    vigenciaFim: dataIso(c.vigenciaFim) || null,
    area: c.area,
    objeto: c.objeto,
    cliente: c.cliente,
    contrato: c.contrato,
    distribuicao: c.distribuicao,
    gerente: c.gerente,
    fisicoNaPasta: c.fisicoNaPasta,
    digitalNaPasta: c.digitalNaPasta,
    artPrincipal: c.artPrincipal,
    artEquipe: c.artEquipe,
    dataLimiteReajuste: dataIso(c.dataLimiteReajuste) || null,
    statusReajuste: c.statusReajuste,
    controleAtualizacao: dataIso(c.controleAtualizacao) || null,
    observacao: c.observacao,
    origem: "planilha",
    atualizadoEm: new Date().toISOString(),
  };
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  const usuario = session?.user as any;
  const negado = await negarSemEdicao(usuario, "comercial");
  if (negado) return negado;
  if (usuario?.role !== "ADMIN") return NextResponse.json({ error: "Só o administrador faz a carga inicial das planilhas." }, { status: 403 });

  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  const tipo = String(form?.get("tipo") ?? "");
  const confirmar = String(form?.get("confirmar") ?? "") === "1";
  const substituir = String(form?.get("substituir") ?? "") === "1";
  if (tipo !== "propostas" && tipo !== "contratos") return NextResponse.json({ error: "Informe o tipo da planilha (propostas ou contratos)." }, { status: 422 });
  if (!arquivo || typeof arquivo !== "object" || !("arrayBuffer" in arquivo)) return NextResponse.json({ error: "Envie o arquivo da planilha." }, { status: 422 });
  const file = arquivo as File;
  if (file.size > LIMITE_BYTES) return NextResponse.json({ error: "O arquivo passa de 15 MB." }, { status: 413 });

  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(Buffer.from(await file.arrayBuffer()), { type: "buffer" });
  } catch {
    return NextResponse.json({ error: "Não consegui abrir o arquivo. Envie a planilha em Excel (.xlsx ou .xlsm)." }, { status: 422 });
  }

  // procura, nas abas, a primeira que tenha o cabecalho certo
  let propostas: PropostaImportada[] | null = null;
  let contratos: ContratoImportado[] | null = null;
  let avisos: string[] = [];
  let ignoradas = 0;
  const motivos: string[] = [];
  for (const nome of wb.SheetNames) {
    const folha = wb.Sheets[nome];
    if (!folha) continue;
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(folha, { header: 1, raw: true, defval: null, blankrows: false });
    if (aoa.length > LIMITE_LINHAS) continue;
    if (tipo === "propostas") {
      const t = lerPropostas(aoa);
      if (t.ok) {
        propostas = t.linhas;
        avisos = t.avisos;
        ignoradas = t.ignoradas;
        break;
      }
      motivos.push(`${nome}: ${t.erro}`);
    } else {
      const t = lerContratos(aoa);
      if (t.ok) {
        contratos = t.linhas;
        avisos = t.avisos;
        ignoradas = t.ignoradas;
        break;
      }
      motivos.push(`${nome}: ${t.erro}`);
    }
  }
  if (!propostas && !contratos) return NextResponse.json({ error: "Nenhuma aba do arquivo tem o formato esperado.", detalhes: motivos.slice(0, 5) }, { status: 422 });

  const [total, mexidas] =
    tipo === "propostas"
      ? await Promise.all([prisma.comercialProposta.count(), prisma.comercialProposta.count({ where: { OR: [{ editado: true }, { origem: "modulo" }] } })])
      : await Promise.all([prisma.comercialContrato.count(), prisma.comercialContrato.count({ where: { OR: [{ editado: true }, { origem: "modulo" }] } })]);

  const linhas = propostas ? propostas.length : contratos ? contratos.length : 0;
  const resumo = propostas ? resumirPropostas(propostas) : indicadoresContratos((contratos ?? []).map(paraContratoTela), hojeBr());
  const base = { tipo, arquivo: file.name, linhas, ignoradas, avisos, resumo, existentes: { total, mexidas } };

  if (!confirmar) return NextResponse.json({ ok: true, previa: true, ...base });

  if (total > 0 && !substituir) return NextResponse.json({ error: "Já existem registros. Para recarregar, confirme a substituição.", ...base }, { status: 409 });
  if (total > 0 && mexidas > 0) return NextResponse.json({ error: "Alguém já editou ou criou registros no módulo: a recarga foi bloqueada para não perder esse trabalho.", ...base }, { status: 409 });

  const operacoes: Prisma.PrismaPromise<Prisma.BatchPayload>[] = [];
  if (propostas) {
    if (total > 0) operacoes.push(prisma.comercialProposta.deleteMany({}));
    for (let i = 0; i < propostas.length; i += LOTE) {
      operacoes.push(prisma.comercialProposta.createMany({ data: propostas.slice(i, i + LOTE).map((l) => ({ ...l, origem: "planilha", criadoPor: usuario.id })) }));
    }
  } else if (contratos) {
    if (total > 0) operacoes.push(prisma.comercialContrato.deleteMany({}));
    for (let i = 0; i < contratos.length; i += LOTE) {
      operacoes.push(prisma.comercialContrato.createMany({ data: contratos.slice(i, i + LOTE).map((l) => ({ ...l, origem: "planilha", criadoPor: usuario.id })) }));
    }
  }
  await prisma.$transaction(operacoes);
  await logAudit({ userId: usuario.id, action: "comercial.importar", entityType: tipo === "propostas" ? "ComercialProposta" : "ComercialContrato", metadata: { tipo, arquivo: file.name, linhas, substituiu: total > 0 } });
  return NextResponse.json({ ok: true, gravadas: linhas, ...base, existentes: { total: linhas, mexidas: 0 } });
}
