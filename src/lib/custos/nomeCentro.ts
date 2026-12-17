// Nome do centro de custo nas telas de custo (campo "contrato" de CustoContaFinanceira) e na lista de contratos (Contrato.nome).
//
// Regra (17/12/2026): vale o nome do cadastro do Senior (E044CCU), o mesmo que as outras fontes usam para achar o centro. Antes valia "o que ja esta na
// tela", e a carga antiga do Rito deixou nomes trocados ou diferentes do Senior: o 1120, que e' ADM DIRETORIA, aparecia como "ADM ECC MRN"; o 1130, que e'
// ADM ECC MRN, como "ADM Geral (brindes/diversos)"; "ADM Frota", "ADM Diversos" etc. Unica excecao: 210 e 230, que a diretoria mandou chamar de outro
// jeito em 28/10/2026 (nomesDeExibicao.ts). Sem descricao do Senior para o centro, fica o nome que ja estava gravado.
import type { prisma as prismaReal } from "@/lib/prisma";
import { NOMES_DE_EXIBICAO } from "../contratos/nomesDeExibicao";

/**
 * A descricao do Senior as vezes vem suja: o travessao do Windows chega como caractere de controle (U+0096, caso do 102415, que ficava com um
 * caractere invisivel no lugar do hifen) e ha espacos repetidos (102455). Troca o travessao por hifen, tira os demais controles e junta os espacos.
 */
export function limparNomeDoSenior(nome: string): string {
  return nome
    .replace(/[\u0096\u0097]/g, "-")
    .replace(/[\u0080-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Nome oficial do centro: o de exibicao da diretoria (210 e 230) ou a descricao do cadastro do Senior (limpa); null = nao ha como saber. */
export function nomeOficialDoCentro(codccu: string, descricaoSenior: string | null | undefined): string | null {
  const exibicao = NOMES_DE_EXIBICAO[codccu];
  if (exibicao) return exibicao;
  const desc = limparNomeDoSenior(descricaoSenior ?? "");
  return desc || null;
}

/** Nome gravado nos custos: o oficial; se nao houver, o que ja estava gravado; por fim "CCU n". */
export function nomeDoCentroNaTela(codccu: string, guardado: string | null | undefined, descricaoSenior: string | null | undefined): string {
  return nomeOficialDoCentro(codccu, descricaoSenior) ?? (guardado || `CCU ${codccu}`);
}

export type ContratoParaNome = { id: string; codccu: string; nome: string; createdAt: Date; updatedAt: Date };
const MARGEM_DE_EDICAO_MS = 2000;

/**
 * Contratos cujo nome deve passar a ser o oficial: so' os que o administrador nunca editou (updatedAt igual a createdAt, margem de 2 s) e cujo nome difere.
 * Quem mexeu na ficha (inclui 210 e 230) fica como esta. A data de edicao volta igual: renomear sozinho nao conta como edicao do administrador.
 */
export function nomesDeContratoATrocar(contratos: ReadonlyArray<ContratoParaNome>, oficial: (codccu: string) => string | null): { id: string; nome: string; updatedAt: Date }[] {
  const trocas: { id: string; nome: string; updatedAt: Date }[] = [];
  for (const c of contratos) {
    if (c.updatedAt.getTime() - c.createdAt.getTime() > MARGEM_DE_EDICAO_MS) continue;
    const certo = oficial(c.codccu);
    if (certo && certo !== c.nome) trocas.push({ id: c.id, nome: certo, updatedAt: c.updatedAt });
  }
  return trocas;
}

export async function alinharNomesDosContratos(db: typeof prismaReal, oficial: (codccu: string) => string | null): Promise<number> {
  const contratos = await db.contrato.findMany({ select: { id: true, codccu: true, nome: true, createdAt: true, updatedAt: true } });
  const trocas = nomesDeContratoATrocar(contratos, oficial);
  for (const t of trocas) await db.contrato.update({ where: { id: t.id }, data: { nome: t.nome, updatedAt: t.updatedAt } });
  return trocas.length;
}
