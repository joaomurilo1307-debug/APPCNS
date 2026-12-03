"use client";

// Linhas do contrato no Senior (E160CVS) com o medido de cada mes (itens dos pedidos, por competencia): o outro lado da comparacao linha a linha com o
// P0 de receita (src/lib/p0/casarReceita.ts). Le /api/medicao/[numCtr] de cada contrato do centro de custo; so' le, nao altera nada.

import { useEffect, useState } from "react";
import { linhasMedidasDaResposta, type LinhaDaResposta, type LinhaMedida } from "@/lib/p0/casarReceita";

export type LinhasMedidas = {
  carregando: boolean;
  /** nenhum contrato pode ser lido */
  erro: string | null;
  /** contratos que nao puderam ser lidos (os demais entram na comparacao) */
  avisos: string[];
  /** id = "numero do contrato/linha" */
  linhas: LinhaMedida[];
  /** primeiro mes que o Senior devolveu (a consulta limita o periodo a 48 meses): os meses antes dele nao foram lidos */
  lidoDesde: string | null;
};

const SEM_LINHAS: LinhaMedida[] = [];
const PARADO: LinhasMedidas = { carregando: false, erro: null, avisos: [], linhas: SEM_LINHAS, lidoDesde: null };
const SEPARADOR = "\n";

type Leitura = { numCtr: string; linhas: LinhaMedida[]; desde: string | null } | { numCtr: string; erro: string };

/**
 * Lê as linhas medidas dos contratos (`numCtrs`) de `de` a `ate` ("aaaa-mm"). Sem contrato ou com o periodo invertido nao le nada (carregando = false,
 * sem linhas). Um contrato que falha nao derruba os outros: vira aviso; so' quando todos falham o resultado e' um erro.
 */
export function useLinhasMedidas(numCtrs: ReadonlyArray<string>, de: string, ate: string): LinhasMedidas {
  const contratos = numCtrs.join(SEPARADOR);
  const chave = contratos && de && ate && de <= ate ? `${contratos}|${de}|${ate}` : "";
  const [lido, setLido] = useState<{ chave: string; dados: Omit<LinhasMedidas, "carregando"> } | null>(null);

  useEffect(() => {
    if (!chave) return;
    const controller = new AbortController();
    const lista = contratos.split(SEPARADOR);

    (async () => {
      const leituras: Leitura[] = await Promise.all(
        lista.map(async (numCtr): Promise<Leitura> => {
          try {
            const r = await fetch(`/api/medicao/${encodeURIComponent(numCtr)}?${new URLSearchParams({ de, ate })}`, { cache: "no-store", signal: controller.signal });
            const j = await r.json().catch(() => ({}));
            if (!r.ok) return { numCtr, erro: typeof j.error === "string" ? j.error : "não foi possível ler as linhas" };
            const linhas = linhasMedidasDaResposta((j.linhas ?? []) as LinhaDaResposta[]).map((l) => ({ ...l, id: `${numCtr}/${l.id}` }));
            return { numCtr, linhas, desde: typeof j.periodo?.de === "string" ? j.periodo.de : null };
          } catch {
            return { numCtr, erro: "não foi possível ler as linhas" };
          }
        })
      );
      if (controller.signal.aborted) return;

      const lidas = leituras.flatMap((x) => ("linhas" in x ? [x] : []));
      const falhas = leituras.flatMap((x) => ("erro" in x ? [x] : []));
      const desdes = lidas.map((x) => x.desde).filter((d): d is string => d !== null);
      setLido({
        chave,
        dados:
          lidas.length === 0
            ? { erro: falhas[0]?.erro ?? "Não foi possível ler as linhas do contrato no Senior.", avisos: [], linhas: SEM_LINHAS, lidoDesde: null }
            : {
                erro: null,
                avisos: falhas.map((f) => `${f.numCtr} (${f.erro})`),
                linhas: lidas.flatMap((x) => x.linhas),
                lidoDesde: desdes.length > 0 ? desdes.reduce((a, b) => (a > b ? a : b)) : null,
              },
      });
    })();

    return () => controller.abort();
  }, [chave, contratos, de, ate]);

  if (!chave) return PARADO;
  if (lido?.chave !== chave) return { ...PARADO, carregando: true };
  return { carregando: false, ...lido.dados };
}
