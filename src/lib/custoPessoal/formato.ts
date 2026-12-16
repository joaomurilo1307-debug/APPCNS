// Formatacao de nomes e rotulos da tela de custo de pessoal (PURO).

const MINUSCULAS = new Set(["de", "da", "do", "dos", "das", "e"]);

/** "MARIA DA SILVA" -> "Maria da Silva" (o Senior guarda tudo em maiuscula). */
export function nomeBonito(s: string | null | undefined): string {
  if (!s) return "";
  return s
    .replace(/�/g, "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((p, i) => (i > 0 && MINUSCULAS.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(" ");
}

/** Parcela do custo da pessoa num centro quando o timesheet dividiu o custo: 0,4 -> "40%", 0,004 -> "<1%". */
export function percentualTimesheet(pct: number): string {
  const p = Math.round(pct * 100);
  return p <= 0 && pct > 0 ? "<1%" : `${p}%`;
}

/** Pessoas de um centro (equivalentes: quem divide o custo entre contratos conta a parcela): inteiro quando for inteiro, senao uma casa ("2,5"). */
export function pessoasTexto(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** Situacao atual no Senior com a data, quando nao e' "Trabalhando". */
export function situacaoTexto(situacao: string | null | undefined, data: string | null | undefined): string {
  if (!situacao || situacao === "Trabalhando") return "";
  return data ? `${situacao} desde ${data}` : situacao;
}

/** Tom do selo de situacao: ferias e afastamentos em amarelo, desligamento em vermelho. */
export function tomDaSituacao(situacao: string | null | undefined): "neutro" | "aviso" | "alerta" {
  if (!situacao || situacao === "Trabalhando") return "neutro";
  return situacao === "Demitido" || situacao === "Distrato PJ" || situacao === "Aposentadoria por invalidez" ? "alerta" : "aviso";
}
