// Parte com banco da mescla do PJ da sede (so' servidor): le os lancamentos do DP, as pessoas definidas e as notas do Senior JA sincronizadas (so' leitura local; nunca
// consulta o Senior). A regra em si esta em mesclar.ts (pura e testada).

import { prisma as prismaReal } from "@/lib/prisma";
import { COMPETENCIA_FISCAL_ATIVA } from "@/lib/custos/competenciaDaPlanilha";
import { codigoPeloNome, nomeConta } from "@/lib/custos/planoContas";
import { CONTA_PJ_SEDE, chaveFornecedor, chavePessoa, faixasDasPessoas, notasPjADescontar, type AjusteNotaPj, type NotaDoSenior } from "./mesclar";

/** A conta 84 (Servicos Terceiros PJ) pelo rotulo que o custo guarda (o nome oficial do plano; tolerante a acento e caixa). */
export function ehContaPjSede(rotulo: string): boolean {
  const oficial = nomeConta(CONTA_PJ_SEDE);
  return (!!oficial && chavePessoa(rotulo) === chavePessoa(oficial)) || codigoPeloNome(rotulo) === CONTA_PJ_SEDE;
}

export type MesclaPj = { ajustes: AjusteNotaPj[]; fornecedoresLigados: number; notasLidas: number };

/** O que sai de Custos por causa dos PJ da sede (ver mesclar.ts). Sem pessoa ligada a fornecedor ou sem lancamento do DP, nao sai nada. */
export async function ajustesDeNotasPj(db: typeof prismaReal): Promise<MesclaPj> {
  const [linhas, pessoas] = await Promise.all([
    db.pjCustoMes.findMany({ select: { competencia: true, pessoa: true } }),
    db.pjPessoa.findMany({ where: { ativo: true }, select: { chave: true, codFors: true } }),
  ]);
  const pessoaDoFornecedor = new Map<string, string>();
  for (const p of pessoas) for (const c of p.codFors) pessoaDoFornecedor.set(chaveFornecedor(c), p.chave);
  if (pessoaDoFornecedor.size === 0 || linhas.length === 0) return { ajustes: [], fornecedoresLigados: pessoaDoFornecedor.size, notasLidas: 0 };

  const faixas = faixasDasPessoas(linhas.map((l) => ({ mes: l.competencia.toISOString().slice(0, 7), pessoa: l.pessoa })));
  const detalhe = await db.custoFinanceiroDetalhe.findMany({
    where: { codFor: { in: Array.from(pessoaDoFornecedor.keys()) } },
    select: { codccu: true, contaFinanceira: true, competencia: true, competenciaNota: true, codFor: true, valorRateado: true },
  });
  const notas: NotaDoSenior[] = detalhe.map((d) => ({
    codccu: d.codccu,
    conta: d.contaFinanceira,
    codFor: d.codFor,
    mesPagamento: d.competencia.toISOString().slice(0, 7),
    mesNota: d.competenciaNota ? d.competenciaNota.toISOString().slice(0, 7) : null,
    valor: d.valorRateado,
  }));
  const ajustes = notasPjADescontar({ faixas, pessoaDoFornecedor, notas, ehContaPj: ehContaPjSede, competenciaFiscalAtiva: COMPETENCIA_FISCAL_ATIVA });
  return { ajustes, fornecedoresLigados: pessoaDoFornecedor.size, notasLidas: notas.length };
}
