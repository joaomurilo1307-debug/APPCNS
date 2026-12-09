import { CENTROS } from "../areas";

// Contratos (centros de custo) que a tela de acesso (Usuarios > Novo usuario / Acesso) oferece para marcar.
// Antes a lista vinha so' dos centros que ja tem custo lido do Senior: contrato novo, ainda sem custo lancado, nao aparecia e nao dava para liberar
// (09/12/2026: 40 dos 107 centros do Senior faltavam). Agora soma tres fontes, sem repetir: custo lido do Senior, ficha de contrato cadastrada e a
// lista oficial por area (src/lib/areas.ts). A ordem de preferencia do nome e' essa mesma, para nao mudar o nome do que ja aparecia.
const limpar = (codccu: string, nome: string) => nome.replace(new RegExp(`^${codccu}\\s*-\\s*`), "").trim() || nome;

export function nomesDosCentros(
  comCusto: ReadonlyArray<{ codccu: string; contrato: string }>,
  fichas: ReadonlyArray<{ codccu: string; nome: string }>,
): Map<string, string> {
  const nomes = new Map<string, string>();
  for (const c of comCusto) if (!nomes.has(c.codccu)) nomes.set(c.codccu, limpar(c.codccu, c.contrato));
  for (const c of fichas) if (!nomes.has(c.codccu)) nomes.set(c.codccu, limpar(c.codccu, c.nome));
  for (const c of CENTROS) if (!nomes.has(c.ccu)) nomes.set(c.ccu, c.nome);
  return nomes;
}
