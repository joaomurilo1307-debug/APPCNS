// Links da resposta do assistente: so' viram link clicavel os caminhos INTERNOS que levam a uma tela conhecida do app.
// Texto que o modelo escreva com endereco externo, "//", "javascript:" ou tela fora do catalogo fica como texto puro (defesa contra
// instrucao escondida em dado do Senior que tente levar a pessoa para fora do app). PURO.
import { TELAS } from "./telas";

export type Trecho = { tipo: "texto"; valor: string } | { tipo: "link"; valor: string; href: string };

export function caminhoPermitido(href: string): boolean {
  if (!href.startsWith("/") || href.startsWith("//") || /[\\\u0000-\u001f\s]/.test(href)) return false;
  const base = href.split(/[?#]/)[0];
  return TELAS.some((t) => base === t.caminho || (t.id === "contratos" && /^\/contratos\/\d{1,10}$/.test(base)));
}

export function partirTexto(texto: string): Trecho[] {
  const saida: Trecho[] = [];
  const re = /\[([^\]\n]{1,80})\]\(([^)\s]{1,400})\)/g;
  let ultimo = 0;
  for (const m of texto.matchAll(re)) {
    const i = m.index ?? 0;
    if (!caminhoPermitido(m[2])) continue;
    if (i > ultimo) saida.push({ tipo: "texto", valor: texto.slice(ultimo, i) });
    saida.push({ tipo: "link", valor: m[1], href: m[2] });
    ultimo = i + m[0].length;
  }
  if (ultimo < texto.length) saida.push({ tipo: "texto", valor: texto.slice(ultimo) });
  return saida;
}
