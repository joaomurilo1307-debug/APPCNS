// Metas do Rito de Gestao (PURO: sem banco e sem Next, para testar). Uma ficha por ano, gravada em `Configuracao` (chave `rito_gestao:metas:<ano>`):
//   - por area (Engenharia e Ambiental): faturamento do mes (R$) e margem operacional do mes (fracao: 0,12 = 12%);
//   - da empresa: custo ADM do mes (R$).
// O resultado operacional e o lucro da meta NAO sao digitados: saem destes numeros (ver calculos.ts). Nenhum valor real mora no codigo: a diretoria digita na tela.

import { z } from "zod";

export const AREAS_DO_RITO = ["ENGENHARIA", "AMBIENTAL"] as const;
export type AreaDoRito = (typeof AREAS_DO_RITO)[number];
export const ROTULO_AREA_RITO: Record<AreaDoRito, string> = { ENGENHARIA: "Engenharia", AMBIENTAL: "Ambiental" };

/** A competencia e o custo de pessoal so' sao confiaveis de 2026 em diante; o limite de cima evita erro de digitacao. */
export const ANO_MINIMO = 2026;
export const ANO_MAXIMO = 2040;

export type MetasDaArea = { faturamento: number[]; margem: number[] };
export type MetasDoAno = { ano: number; areas: Record<AreaDoRito, MetasDaArea>; custoAdm: number[] };
export type MetasGravadas = MetasDoAno & { atualizadoEm: string | null; atualizadoPor: string | null };

export const chaveDasMetas = (ano: number): string => `rito_gestao:metas:${ano}`;
export const anoValido = (ano: unknown): ano is number => typeof ano === "number" && Number.isInteger(ano) && ano >= ANO_MINIMO && ano <= ANO_MAXIMO;

const zeros = (): number[] => Array.from({ length: 12 }, () => 0);

export function metasVazias(ano: number): MetasDoAno {
  return { ano, areas: { ENGENHARIA: { faturamento: zeros(), margem: zeros() }, AMBIENTAL: { faturamento: zeros(), margem: zeros() } }, custoAdm: zeros() };
}

/** Ha alguma meta cadastrada no ano? (tudo zero = ainda nao cadastrada) */
export const metasPreenchidas = (m: MetasDoAno): boolean =>
  [...m.custoAdm, ...AREAS_DO_RITO.flatMap((a) => [...m.areas[a].faturamento, ...m.areas[a].margem])].some((v) => v !== 0);

// ------------------------------------------------------------------------------------------------ validacao (a mesma na gravacao e na leitura)

const dinheiro = z.number().min(0, "Valor negativo").max(1e12, "Valor grande demais").transform((v) => Math.round(v * 100) / 100);
const margem = z.number().min(-1, "Margem fora de -100% a 100%").max(1, "Margem fora de -100% a 100%").transform((v) => Math.round(v * 10000) / 10000);
const dozeValores = z.array(dinheiro).length(12, "Sao 12 meses");
const dozeMargens = z.array(margem).length(12, "Sao 12 meses");
const daArea = z.object({ faturamento: dozeValores, margem: dozeMargens });

export const esquemaDasMetas = z.object({
  ano: z.number().int("Ano invalido").min(ANO_MINIMO, `Ano a partir de ${ANO_MINIMO}`).max(ANO_MAXIMO, `Ano ate ${ANO_MAXIMO}`),
  areas: z.object({ ENGENHARIA: daArea, AMBIENTAL: daArea }),
  custoAdm: dozeValores,
});

export type ValidacaoMetas = { ok: true; metas: MetasDoAno } | { ok: false; erro: string };

/** Confere e normaliza (centavos; margem com 4 casas). Nunca lanca: o erro vem em texto para a tela e para a rota. */
export function validarMetas(entrada: unknown): ValidacaoMetas {
  const r = esquemaDasMetas.safeParse(entrada);
  if (r.success) return { ok: true, metas: r.data };
  const p = r.error.issues[0];
  const onde = p && p.path.length ? ` (${p.path.map(String).join(" > ")})` : "";
  return { ok: false, erro: `${p ? p.message : "Metas invalidas"}${onde}` };
}

/** Le o que esta gravado. Valor ausente, quebrado ou de outro ano = metas vazias (a tela avisa que nao ha meta; nada quebra). */
export function lerMetasGravadas(valor: string | null | undefined, ano: number): MetasGravadas {
  const vazia: MetasGravadas = { ...metasVazias(ano), atualizadoEm: null, atualizadoPor: null };
  if (!valor) return vazia;
  try {
    const bruto: unknown = JSON.parse(valor);
    const v = validarMetas(bruto);
    if (!v.ok || v.metas.ano !== ano) return vazia;
    const extra = (bruto && typeof bruto === "object" ? bruto : {}) as Record<string, unknown>;
    return { ...v.metas, atualizadoEm: typeof extra.atualizadoEm === "string" ? extra.atualizadoEm : null, atualizadoPor: typeof extra.atualizadoPor === "string" ? extra.atualizadoPor : null };
  } catch {
    return vazia;
  }
}

/** Texto que vai para `Configuracao.valor` (quem e quando ficam junto das metas). */
export const serializarMetas = (metas: MetasDoAno, atualizadoEm: string, atualizadoPor: string | null): string => JSON.stringify({ versao: 1, ...metas, atualizadoEm, atualizadoPor });

// ------------------------------------------------------------------------------------------------ digitacao em portugues

/**
 * Le um numero digitado em portugues: "1.234.567,89", "1234567,89", "1234567.89", "R$ 2.000,00", "12,5%". Vazio ou invalido = null.
 * Ponto sozinho so' e' milhar quando forma grupos de tres digitos ("1.234" = 1234; "1.5" = 1,5).
 */
export function lerNumeroBR(texto: string): number | null {
  let t = texto.replace(/R\$/gi, "").replace(/%/g, "").replace(/\s/g, "");
  if (t === "" || !/^-?[\d.,]+$/.test(t)) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Numero para mostrar num campo de digitacao: zero vira campo vazio; sem simbolo de moeda nem de percentual. */
export const numeroParaCampo = (v: number, casas = 2): string => (v === 0 ? "" : v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas }));
