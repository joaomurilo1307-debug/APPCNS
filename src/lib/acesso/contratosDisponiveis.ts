import { CENTROS } from "../areas";

// Contratos (centros de custo) que a tela de acesso (Usuarios > Novo usuario / Acesso) oferece para marcar.
// Antes a lista vinha so' dos centros que ja tem custo lido do Senior: contrato novo, ainda sem custo lancado, nao aparecia e nao dava para liberar
// (09/12/2026: 40 dos 107 centros do Senior faltavam). Agora soma tres fontes, sem repetir: custo lido do Senior, ficha de contrato cadastrada e a
// lista oficial por area (src/lib/areas.ts). A ordem de preferencia do nome e' essa mesma, para nao mudar o nome do que ja aparecia.
// 10/12/2026 ("temos novos CC, o sistema precisa se adequar a tudo, principalmente as telas de cadastro"): a quarta fonte sao os centros de custo lidos
// DIRETO do Senior (E044CCU, src/lib/acesso/centrosDoSenior.ts). Centro criado hoje no Senior aparece para marcar na hora, sem custo lancado e sem alguem
// acrescentar em areas.ts. Fica por ultimo: nunca muda o nome de quem ja aparecia por uma das tres primeiras fontes.
const limpar = (codccu: string, nome: string) => nome.replace(new RegExp(`^${codccu}\\s*-\\s*`), "").trim() || nome;

export type CentroLido = { codccu: string; nome: string };

/**
 * Le a resposta do Senior (E044CCU: CODCCU, DESCCU, ANASIN) e devolve so' os centros ANALITICOS, de codigo numerico e com nome, sem repetir.
 * O sintetico (ANASIN = S) e' so' agrupador de contas: nao e' contrato nem centro para liberar a ninguem.
 */
export function lerCentrosDoSenior(linhas: ReadonlyArray<Record<string, string | undefined>>): CentroLido[] {
  const vistos = new Set<string>();
  const saida: CentroLido[] = [];
  for (const l of linhas) {
    const codccu = String(l.CODCCU ?? "").trim();
    const nome = String(l.DESCCU ?? "").trim();
    const tipo = String(l.ANASIN ?? "").trim().toUpperCase();
    if (!/^\d{1,9}$/.test(codccu) || !nome || tipo === "S" || vistos.has(codccu)) continue;
    vistos.add(codccu);
    saida.push({ codccu, nome });
  }
  return saida;
}

export function nomesDosCentros(
  comCusto: ReadonlyArray<{ codccu: string; contrato: string }>,
  fichas: ReadonlyArray<{ codccu: string; nome: string }>,
  doSenior: ReadonlyArray<CentroLido> = [],
): Map<string, string> {
  const nomes = new Map<string, string>();
  for (const c of comCusto) if (!nomes.has(c.codccu)) nomes.set(c.codccu, limpar(c.codccu, c.contrato));
  for (const c of fichas) if (!nomes.has(c.codccu)) nomes.set(c.codccu, limpar(c.codccu, c.nome));
  for (const c of CENTROS) if (!nomes.has(c.ccu)) nomes.set(c.ccu, c.nome);
  for (const c of doSenior) if (!nomes.has(c.codccu)) nomes.set(c.codccu, limpar(c.codccu, c.nome));
  return nomes;
}
