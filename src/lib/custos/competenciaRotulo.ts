// Competencia da nota no Senior: E501TCP.USU_COMFIS, a coluna "Comp.Operac" do relatorio 702 -- e' a data que diz a que mes a compra
// pertence, mesmo que a parcela so' seja paga meses depois. Aparece junto do vencimento nas telas de titulo e de OC.

/** De onde veio a data: "senior" = o proprio titulo (data inteira); "detalhe" = competencia da nota ja apurada no custo (so' o mes). */
export type OrigemCompetencia = "senior" | "detalhe";

/** "dd/mm/aaaa" quando o Senior informou a data inteira; "mm/aaaa" quando so' se conhece o mes; "—" sem competencia. */
export function rotuloCompetencia(iso: string | null | undefined, origem?: OrigemCompetencia | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ""));
  if (!m) return "—";
  return origem === "detalhe" ? `${m[2]}/${m[1]}` : `${m[3]}/${m[2]}/${m[1]}`;
}

/** "dd/mm/aaaa" de uma data ISO (sem converter fuso: so' reordena o texto); vazio ou invalido = "—". */
export function dataCurta(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "—";
}
