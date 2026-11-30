// Anexos de UMA OC pela tela "Minhas OCs" e pelas telas de aprovacao (pedido da Renata, 30/11/2026).
//
// Quem anexa: a pessoa que EMITIU a OC na Senior (AprovacaoSenior.criadorCod = um dos CODUSU vinculados a ela, ver vinculoSenior.ts)
// e o time financeiro (Conferencia de OC / Programacao de Pagamento, que ja anexava pelo "Editar dossie").
// Quem ve: alem desses, quem ja pode abrir a OC no Painel geral (podeAbrirOC) e quem tem a OC pendente na Senior com o proprio login
// do ERP (tela "Minhas aprovacoes de OC", que le ao vivo e nao depende do vinculo).
//
// Os anexos sao os MESMOS do dossie (DossieAnexo): entram no fim do PDF do dossie. Como o dossie so' e' gerado depois que a OC vira
// titulo, a OC que ainda nao tem dossie ganha um registro vazio (status AGUARDANDO_GERACAO, sem PDF) so' para guardar os anexos.
// A geracao automatica (lib/dossie/automatico.ts) trata esse registro como "registro sem PDF" -> gera; e salvarDossie faz upsert pela
// mesma chave "OC|filial|numero", entao os anexos continuam ligados ao dossie quando o PDF nasce.

import { prisma } from "@/lib/prisma";
import { decifrar } from "@/lib/segredo";
import { consultarSenior } from "@/lib/senior/getDbInfo";
import { COD_EMP } from "@/lib/senior/ocsConferencia";
import { listarPendentes } from "@/lib/senior/aprovarOc";
import { chaveDaOc } from "@/lib/dossie/salvar";
import { escopoAprovacoesOC, podeAbrirOC } from "./aprovacoesOc";
import { podeAcessarModulo, podeEditarModulo, type UsuarioDaSessao } from "./servidor";
import { codigosDoSenior } from "./vinculoSenior";

export type AcessoAnexosOc = {
  ver: boolean;
  incluir: boolean;
  /** financeiro remove qualquer anexo; o emissor so' os que ele mesmo incluiu */
  removerQualquer: boolean;
};

const OC_SELECT = { id: true, numOcp: true, codFil: true, criadorCod: true, codccu: true, rateioDetalhe: true, fornecedorNome: true, valor: true } as const;

export const numeroDeOcValido = (n: string) => /^\d{1,9}$/.test(n);

/** A pessoa emitiu esta OC? (criador na Senior entre os CODUSU vinculados a ela) */
export function emitiu(criadorCod: string | null | undefined, meusCodigos: ReadonlyArray<string>): boolean {
  const c = (criadorCod ?? "").trim();
  return !!c && c !== "0" && meusCodigos.some((m) => m.trim() === c);
}

/** A OC esta pendente para a pessoa na Senior, com o login ERP dela (mesma checagem da rota de detalhe da tela de aprovacao). */
async function pendenteParaMimNaSenior(userId: string, numOcp: string): Promise<boolean> {
  const d = await prisma.user.findUnique({ where: { id: userId }, select: { erpUsuario: true, erpSenhaCifrada: true } });
  if (!d?.erpUsuario || !d.erpSenhaCifrada) return false;
  try {
    const pendentes = await listarPendentes({ usuario: d.erpUsuario, senha: decifrar(d.erpSenhaCifrada) });
    return pendentes.some((o) => String(o.numero) === numOcp);
  } catch {
    return false;
  }
}

export async function acessoAosAnexosDaOc(usuario: UsuarioDaSessao, numOcp: string): Promise<AcessoAnexosOc> {
  const nada = { ver: false, incluir: false, removerQualquer: false };
  if (!numeroDeOcValido(numOcp)) return nada;

  const [conferencia, programacao] = await Promise.all([podeAcessarModulo(usuario, "conferencia_oc"), podeAcessarModulo(usuario, "programacao_pagamento")]);
  if (conferencia || programacao) return { ver: true, incluir: true, removerQualquer: true };

  const oc = await prisma.aprovacaoSenior.findUnique({ where: { numOcp }, select: OC_SELECT });
  if (oc && (await podeEditarModulo(usuario, "minhas_ocs")) && emitiu(oc.criadorCod, await codigosDoSenior(usuario.id))) {
    return { ver: true, incluir: true, removerQualquer: false };
  }
  if (oc && (await podeAbrirOC(usuario, await escopoAprovacoesOC(usuario), oc))) return { ...nada, ver: true };
  if ((await podeAcessarModulo(usuario, "aprovacoes_oc")) || (await podeAcessarModulo(usuario, "aprovacoes_oc_todas"))) {
    if (await pendenteParaMimNaSenior(usuario.id, numOcp)) return { ...nada, ver: true };
  }
  return nada;
}

/** Dossie (registro mais recente) desta OC, com ou sem PDF; null = ainda nao tem. */
export function dossieDaOc(numOcp: string) {
  return prisma.dossieOC.findFirst({ where: { numOcp, chave: { startsWith: "OC|" } }, orderBy: { atualizadoEm: "desc" }, select: { id: true, arquivoPath: true } });
}

/** Filial da OC: a gravada na base sincronizada, senao a da Senior (E420OCP). Erro = mensagem para a tela. */
async function filialDaOc(numOcp: string, gravada: string | null | undefined): Promise<string> {
  if (gravada?.trim()) return gravada.trim();
  const linhas = await consultarSenior(`SELECT CODFIL FROM E420OCP WHERE CODEMP = ${COD_EMP} AND NUMOCP = ${Number(numOcp)}`);
  const filiais = [...new Set(linhas.map((l) => String(Number((l.CODFIL ?? "").trim()) || "")).filter(Boolean))];
  if (filiais.length === 0) throw new Error(`OC ${numOcp} não encontrada na Senior.`);
  if (filiais.length > 1) throw new Error(`A OC ${numOcp} existe em mais de uma filial (${filiais.join(", ")}). Peça ao financeiro para anexar pelo dossiê.`);
  return filiais[0];
}

/** Dossie onde guardar os anexos; cria o registro vazio (AGUARDANDO_GERACAO) quando a OC ainda nao tem dossie. */
export async function dossieParaAnexar(numOcp: string): Promise<{ id: string }> {
  const existente = await dossieDaOc(numOcp);
  if (existente) return existente;
  const oc = await prisma.aprovacaoSenior.findUnique({ where: { numOcp }, select: { codFil: true, fornecedorCodigo: true, fornecedorNome: true, valor: true, previsaoPagamento: true } });
  const codFil = await filialDaOc(numOcp, oc?.codFil);
  return prisma.dossieOC.upsert({
    where: { chave: chaveDaOc(codFil, numOcp) },
    update: {},
    create: {
      chave: chaveDaOc(codFil, numOcp),
      numOcp,
      codFil,
      codFor: oc?.fornecedorCodigo ?? null,
      titulos: [],
      fornecedorNome: oc?.fornecedorNome ?? null,
      valorTotal: oc?.valor ?? null,
      vencimento: oc?.previsaoPagamento ?? null,
      status: "AGUARDANDO_GERACAO",
      motivo: "Anexos incluídos antes da geração do dossiê (tela Minhas OCs). O PDF é gerado quando a OC virar título.",
      origem: "APPCNS_ANEXO",
    },
    select: { id: true },
  });
}
