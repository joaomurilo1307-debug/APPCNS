// Nome do centro de custo nas telas de custo (campo "contrato" de CustoContaFinanceira).
//
// Regra geral (nao mudou): mantem o nome que ja esta na tela, porque alguns sao apelidos de proposito (ex.: "MRN CT 3687 LT");
// centro novo usa a descricao do Senior.
//
// Excecao (17/12/2026): o nome guardado do 1120 era "ADM ECC MRN" e o do 1130 era "ADM Geral (brindes/diversos)", herdados da carga
// antiga do Rito e trocados. No cadastro do Senior (E044CCU) o 1120 e' ADM DIRETORIA e o 1130 e' ADM ECC MRN. Com o nome trocado, os
// custos e as OCs da diretoria apareciam sob o nome do ECC. Os valores sempre estiveram no codigo certo; so' o nome estava errado.
// Para estes dois vale sempre o nome oficial abaixo (o mesmo de src/lib/areas.ts).
export const NOME_OFICIAL_DO_CENTRO: ReadonlyMap<string, string> = new Map([
  ["1120", "ADM DIRETORIA"],
  ["1130", "ADM ECC MRN"],
]);

export function nomeDoCentroNaTela(codccu: string, guardado: string | null | undefined, descricaoSenior: string | null | undefined): string {
  const oficial = NOME_OFICIAL_DO_CENTRO.get(codccu);
  if (oficial) return oficial;
  if (guardado) return guardado;
  const desc = (descricaoSenior ?? "").trim();
  return desc ? `${codccu} - ${desc}` : `CCU ${codccu}`;
}
