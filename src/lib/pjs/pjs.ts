// Prestadores PJ (PURO, sem banco): validacao do lancamento do DP, leitura de valor em reais e soma por centro de custo e mes.
// O PJ NAO vem do Senior: e' dado digitado pelo DP (muda de mes a mes) e o custo cai no centro de custo que o DP indicar. Aparece em Custo de pessoal,
// nunca no Ao vivo nem no Custo por Centro de Custo.

export const MES_PJ = /^\d{4}-(0[1-9]|1[0-2])$/;
export const VALOR_MAXIMO_PJ = 10000000;

export type DadosPj = { mes: string; pessoa: string; fornecedor: string | null; codccu: string; valor: number; referencia: string | null; semNota: boolean };
export type EntradaPj = { mes?: unknown; pessoa?: unknown; fornecedor?: unknown; codccu?: unknown; valor?: unknown; referencia?: unknown; semNota?: unknown };
export type ResultadoPj = { ok: true; dados: DadosPj } | { ok: false; erros: string[] };
/** Um lancamento como a tela e as rotas o enxergam (mes = aaaa-mm). */
export type LinhaPjTela = { id: string; mes: string; pessoa: string; fornecedor: string | null; codccu: string; valor: number; referencia: string | null; semNota: boolean };
export type CelulaPj = { valor: number; pessoas: number };
export type LinhaPjCentroMes = { codccu: string; mes: string; pessoas: number; valor: number };

export const centavosPj = (v: number) => Math.round(v * 100) / 100;

const texto = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/** "1.234,56", "R$ 1234,56", "10.000" ou "1234.56" -> numero; vazio ou invalido -> null. */
export function lerValorPj(bruto: string | number | null | undefined): number | null {
  if (typeof bruto === "number") return Number.isFinite(bruto) ? bruto : null;
  let s = (bruto ?? "").replace(/R\$/gi, "").replace(/\s/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Confere um lancamento (pessoa, fornecedor, valor e centro de custo do mes). Devolve todos os erros de uma vez, em portugues. */
export function validarEntradaPj(e: EntradaPj): ResultadoPj {
  const erros: string[] = [];
  const mes = texto(e.mes);
  if (!MES_PJ.test(mes)) erros.push("Mês inválido (use aaaa-mm).");
  const pessoa = texto(e.pessoa);
  if (pessoa.length < 2) erros.push("Informe o nome da pessoa.");
  if (pessoa.length > 120) erros.push("Nome da pessoa muito longo (máximo 120 caracteres).");
  const fornecedor = texto(e.fornecedor);
  if (fornecedor.length > 160) erros.push("Fornecedor muito longo (máximo 160 caracteres).");
  const codccu = texto(e.codccu);
  if (!/^\d{1,9}$/.test(codccu)) erros.push("Informe o centro de custo pelo código numérico do sistema (ex.: 102295).");
  const valor = typeof e.valor === "string" || typeof e.valor === "number" ? lerValorPj(e.valor) : null;
  if (valor === null) erros.push("Informe o valor do mês.");
  else if (valor < 0) erros.push("O valor não pode ser negativo.");
  else if (valor > VALOR_MAXIMO_PJ) erros.push("Valor acima do limite aceito.");
  const referencia = texto(e.referencia);
  if (referencia.length > 200) erros.push("Referência muito longa (máximo 200 caracteres).");
  if (erros.length) return { ok: false, erros };
  return { ok: true, dados: { mes, pessoa, fornecedor: fornecedor || null, codccu, valor: centavosPj(valor as number), referencia: referencia || null, semNota: e.semNota === true } };
}

/** O mes anterior a "aaaa-mm" (2026-01 -> 2025-12). */
export function mesAnteriorPj(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 7);
}

/** Soma por centro de custo e mes. `pessoas` = pessoas distintas (a mesma pessoa em duas linhas do mesmo centro conta uma vez). */
export function pjPorCentroEMes(linhas: ReadonlyArray<{ codccu: string; mes: string; pessoa: string; valor: number }>): Map<string, Map<string, CelulaPj>> {
  const soma = new Map<string, Map<string, { valor: number; pessoas: Set<string> }>>();
  for (const l of linhas) {
    const porMes = soma.get(l.codccu) ?? new Map<string, { valor: number; pessoas: Set<string> }>();
    const c = porMes.get(l.mes) ?? { valor: 0, pessoas: new Set<string>() };
    c.valor += l.valor;
    c.pessoas.add(l.pessoa.toLowerCase());
    porMes.set(l.mes, c);
    soma.set(l.codccu, porMes);
  }
  const saida = new Map<string, Map<string, CelulaPj>>();
  soma.forEach((porMes, codccu) => {
    const m = new Map<string, CelulaPj>();
    porMes.forEach((c, mes) => m.set(mes, { valor: centavosPj(c.valor), pessoas: c.pessoas.size }));
    saida.set(codccu, m);
  });
  return saida;
}

/** O mesmo mapa em lista (e' o que a API entrega a tela), em ordem fixa. */
export function pjEmLinhas(mapa: ReadonlyMap<string, ReadonlyMap<string, CelulaPj>>): LinhaPjCentroMes[] {
  const saida: LinhaPjCentroMes[] = [];
  mapa.forEach((porMes, codccu) => porMes.forEach((c, mes) => saida.push({ codccu, mes, pessoas: c.pessoas, valor: c.valor })));
  return saida.sort((a, b) => a.mes.localeCompare(b.mes) || a.codccu.localeCompare(b.codccu));
}

/** A lista da API de volta em mapa (centro -> mes -> celula). */
export function pjDeLinhas(linhas: ReadonlyArray<LinhaPjCentroMes>): Map<string, Map<string, CelulaPj>> {
  const mapa = new Map<string, Map<string, CelulaPj>>();
  for (const l of linhas) {
    const porMes = mapa.get(l.codccu) ?? new Map<string, CelulaPj>();
    porMes.set(l.mes, { valor: l.valor, pessoas: l.pessoas });
    mapa.set(l.codccu, porMes);
  }
  return mapa;
}
