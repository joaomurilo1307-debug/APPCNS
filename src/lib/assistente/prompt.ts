// Prompt de sistema do assistente: cabecalho + SKILL do CNS1 (com as ferramentas reais no lugar do "modo ao vivo") + manuais 01 a 07.
// Conteudo conceitual, sem valor real, nome de pessoa nem segredo (o repositorio e' publico). Tudo fixo = cabe no cache de prompt.
import { CONHECIMENTO } from "./conhecimento";
import { CABECALHO_DO_SISTEMA } from "./laco";

let guardado: string | null = null;

export function montarSistema(): string {
  if (guardado) return guardado;
  guardado = [CABECALHO_DO_SISTEMA, ...CONHECIMENTO.map((c) => `\n\n=== ${c.nome} ===\n\n${c.texto}`)].join("");
  return guardado;
}
