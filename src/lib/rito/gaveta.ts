// Rito de Gestao, gaveta do contrato: as partes PURAS (sem React) de abrir um contrato e de escolher o periodo, para ficarem testaveis.

import { CENTROS_JUNTOS } from "../resultado/calculo";

/** A linha de CONTRATO que o codigo abre: o proprio centro ou, para o 210 e o 230, a linha 210+230 (so' se ela existir). ADM e codigo desconhecido nao abrem nada. */
export function linhaDoCcu<T extends { codccu: string; tipo: string }>(linhas: ReadonlyArray<T>, ccu: string | null | undefined): T | null {
  if (!ccu) return null;
  const contratos = linhas.filter((l) => l.tipo === "CONTRATO");
  return contratos.find((l) => l.codccu === ccu) ?? contratos.find((l) => l.codccu === CENTROS_JUNTOS.codigo && (CENTROS_JUNTOS.partes as readonly string[]).includes(ccu)) ?? null;
}

/** Indices (em `meses`) do ano escolhido, de janeiro ate o mes de referencia (0 a 11); so' os meses que existem em `meses`. Mes de referencia invalido = nenhum mes. */
export function indicesDoAnoAteOMes(meses: ReadonlyArray<string>, ano: number, mesRef: number): number[] {
  const ate = Math.min(Math.max(Math.trunc(mesRef), 0), 11);
  const out: number[] = [];
  meses.forEach((m, i) => {
    if (m.startsWith(`${ano}-`) && Number(m.slice(5, 7)) - 1 <= ate) out.push(i);
  });
  return out;
}
