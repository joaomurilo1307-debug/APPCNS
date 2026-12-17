import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { negarSemModulo, podeEditarModulo } from "@/lib/acesso/servidor";
import { SELECAO_LEVE, contratoTela, propostaLeve } from "@/lib/comercial/tela";
import type { CargaComercial } from "@/lib/comercial/tipos";

// Modulo Comercial (restrito "comercial"): devolve de uma vez as propostas (sem os textos longos) e os documentos externos dos contratos.
// Criar e corrigir: /api/comercial/propostas e /api/comercial/contratos. Carga inicial das planilhas: /api/comercial/importar (so' ADMIN).
export async function GET() {
  const session = await getServerSession(authOptions);
  const usuario = session?.user as any;
  const negado = await negarSemModulo(usuario, "comercial");
  if (negado) return negado;

  const [propostas, contratos, editar] = await Promise.all([
    prisma.comercialProposta.findMany({ select: SELECAO_LEVE, orderBy: [{ ano: "desc" }, { sequencia: "desc" }, { numero: "desc" }] }),
    prisma.comercialContrato.findMany({ orderBy: [{ identificacao: "asc" }, { emissao: "asc" }] }),
    podeEditarModulo(usuario, "comercial"),
  ]);
  const corpo: CargaComercial = { editar, ehAdmin: usuario?.role === "ADMIN", propostas: propostas.map(propostaLeve), contratos: contratos.map(contratoTela) };
  return NextResponse.json(corpo);
}
