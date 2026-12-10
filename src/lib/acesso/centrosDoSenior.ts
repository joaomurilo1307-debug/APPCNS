import { consultarSenior } from "@/lib/senior/getDbInfo";
import { lerCentrosDoSenior, type CentroLido } from "./contratosDisponiveis";

// Centros de custo lidos DIRETO do Senior (E044CCU da empresa 1, so' LEITURA, a mesma consulta que o motor de custos ja faz) para as telas de
// cadastro de acesso (Novo usuario e Acesso) enxergarem centro novo no mesmo dia, sem esperar custo lancado nem alguem acrescentar em
// src/lib/areas.ts. Nunca trava a tela: espera no maximo ESPERA_MS; se o Senior falhar ou demorar, segue com o que ja foi lido antes
// (ou so' com a lista da casa). Guarda o resultado por 10 minutos e nunca dispara duas leituras ao mesmo tempo.
const VALIDADE_MS = 10 * 60_000;
const ESPERA_MS = 8_000;

let guardado: { ate: number; itens: CentroLido[] } | null = null;
let lendo: Promise<CentroLido[]> | null = null;

function ler(): Promise<CentroLido[]> {
  if (!lendo) {
    lendo = consultarSenior("SELECT CODCCU, DESCCU, ANASIN FROM E044CCU WHERE CODEMP=1", { timeoutMs: 30_000 })
      .then((linhas) => {
        const itens = lerCentrosDoSenior(linhas);
        guardado = { ate: Date.now() + VALIDADE_MS, itens };
        return itens;
      })
      .finally(() => {
        lendo = null;
      });
  }
  return lendo;
}

export async function centrosDoSenior(): Promise<CentroLido[]> {
  if (guardado && guardado.ate > Date.now()) return guardado.itens;
  try {
    return await Promise.race([
      ler(),
      new Promise<CentroLido[]>((_, rejeitar) => setTimeout(() => rejeitar(new Error("O Senior demorou para responder")), ESPERA_MS)),
    ]);
  } catch {
    return guardado?.itens ?? [];
  }
}
