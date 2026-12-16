// Ponte entre o banco e a tela dos PJ (so' servidor): o mes "aaaa-mm" <-> a data do dia 1 e o lancamento como a tela o enxerga.

import type { PjCustoMes, PjPessoa } from "@prisma/client";
import type { PessoaPjTela } from "./mesclar";
import type { LinhaPjTela } from "./pjs";

export const mesDaCompetencia = (d: Date): string => d.toISOString().slice(0, 7);
export const dataDoMes = (mes: string): Date => new Date(`${mes}-01T00:00:00.000Z`);

export function paraTela(l: PjCustoMes): LinhaPjTela {
  return { id: l.id, mes: mesDaCompetencia(l.competencia), pessoa: l.pessoa, fornecedor: l.fornecedor, codccu: l.codccu, valor: l.valor, referencia: l.referencia, semNota: l.semNota };
}

export function paraTelaPessoa(p: PjPessoa): PessoaPjTela {
  return { id: p.id, nome: p.nome, razaoSocial: p.razaoSocial, codFors: p.codFors, ativo: p.ativo };
}
