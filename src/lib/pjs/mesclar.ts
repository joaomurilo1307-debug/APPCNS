// Mescla do PJ da sede com o custo do Senior (PURO, sem banco). O mesmo PJ nao pode contar duas vezes:
// - o custo dele entra em PESSOAL, nos centros de custo que o DP indicou (aba PJs);
// - a nota dele no Senior (contas de honorario: Servicos Terceiros PJ/PF e as "R - ..." delas) sai de CUSTOS no Resultado Operacional, nos meses em que o DP lancou a pessoa.
// A ligacao pessoa -> fornecedor e' o CODIGO do fornecedor no Senior (E095FOR.CODFOR), cadastrado pelo DP em "Pessoas e fornecedor no Senior".
// Pessoa sem fornecedor ligado nao tem nota descontada (e a tela avisa): nunca se adivinha por nome.
// "Meses em que o DP lancou a pessoa" = do primeiro ao ultimo mes lancado para ela; fora dessa faixa a nota continua em Custos
// (nao existe lancamento do DP para ela ali, entao nada conta duas vezes).

import type { ContratoCusto, MesValor } from "../custos/agregacao";
import { codigoPeloNome, espelhoReembolsavel } from "../custos/planoContas";

/**
 * Contas do plano financeiro do Senior onde cai o honorario de uma pessoa da sede paga fora do CLT: "Servicos Terceiros PJ" (84) e "Servicos Terceiros PF" (83),
 * mais os espelhos reembolsaveis "R - ..." dessas duas (o Senior passou a usar o plano R em 10/2026; o espelho sai do proprio plano, nao e' digitado).
 * O criterio e' o FORNECEDOR ligado a pessoa (ele e' a pessoa); a conta so' separa o honorario dos reembolsos e demais gastos do mesmo fornecedor, que ficam em Custos.
 */
export const CONTA_PJ_SEDE = 84;
export const CONTA_PF_SEDE = 83;
const CONTAS_DE_HONORARIO: number[] = [];
for (const c of [CONTA_PJ_SEDE, CONTA_PF_SEDE]) {
  CONTAS_DE_HONORARIO.push(c);
  const espelho = espelhoReembolsavel(c);
  if (espelho !== null) CONTAS_DE_HONORARIO.push(espelho);
}
/** O rotulo da conta (como o custo guarda, tolerante a acento e caixa) e' uma conta de honorario de PJ/PF da sede? */
export function ehContaPjSede(rotulo: string): boolean {
  const cod = codigoPeloNome(rotulo);
  return cod !== null && CONTAS_DE_HONORARIO.includes(cod);
}
export const MAX_FORNECEDORES_POR_PESSOA = 10;

const centavos = (v: number) => Math.round(v * 100) / 100;
const texto = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/** Chave estavel do nome: sem acento, minusculo e com espacos simples ("Fulana  de Tal" = "fulana de tal"). */
export function chavePessoa(nome: string): string {
  return nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Codigo do fornecedor sem zeros a esquerda ("0625473" -> "625473"); o que nao for numero fica como veio. */
export function chaveFornecedor(codigo: string | number): string {
  const t = String(codigo).trim();
  return /^\d+$/.test(t) ? String(Number(t)) : t;
}

// ---------------------------------------------------------------- pessoas definidas (cadastro do DP)

export type EntradaPessoaPj = { nome?: unknown; razaoSocial?: unknown; codFors?: unknown; ativo?: unknown };
export type DadosPessoaPj = { nome: string; chave: string; razaoSocial: string | null; codFors: string[]; ativo: boolean };
export type ResultadoPessoaPj = { ok: true; dados: DadosPessoaPj } | { ok: false; erros: string[] };
/** Uma pessoa definida como a tela e as rotas a enxergam. */
export type PessoaPjTela = { id: string; nome: string; razaoSocial: string | null; codFors: string[]; ativo: boolean };

/** "625473, 713440" (ou uma lista) -> codigos sem repeticao; null se algum nao for um codigo valido (so' digitos, ate 9). Vazio = sem fornecedor. */
export function lerCodigosFornecedor(bruto: unknown): string[] | null {
  let partes: string[];
  if (Array.isArray(bruto)) partes = bruto.map((x) => (typeof x === "number" ? String(x) : texto(x)));
  else if (typeof bruto === "string") partes = bruto.split(/[\s,;]+/);
  else if (bruto === undefined || bruto === null) partes = [];
  else return null;
  const saida: string[] = [];
  for (const p of partes) {
    if (p === "") continue;
    if (!/^\d{1,9}$/.test(p)) return null;
    const c = chaveFornecedor(p);
    if (!saida.includes(c)) saida.push(c);
  }
  return saida;
}

/** Confere uma pessoa definida (nome, razao social e codigo(s) do fornecedor no Senior). Devolve todos os erros de uma vez, em portugues. */
export function validarPessoaPj(e: EntradaPessoaPj): ResultadoPessoaPj {
  const erros: string[] = [];
  const nome = texto(e.nome);
  if (nome.length < 2) erros.push("Informe o nome da pessoa.");
  if (nome.length > 120) erros.push("Nome da pessoa muito longo (máximo 120 caracteres).");
  const razaoSocial = texto(e.razaoSocial);
  if (razaoSocial.length > 160) erros.push("Razão social muito longa (máximo 160 caracteres).");
  const codFors = lerCodigosFornecedor(e.codFors);
  if (codFors === null) erros.push("Código do fornecedor inválido: use só números do Senior (até 9 dígitos), separados por vírgula.");
  else if (codFors.length > MAX_FORNECEDORES_POR_PESSOA) erros.push(`Fornecedores demais para uma pessoa (máximo ${MAX_FORNECEDORES_POR_PESSOA}).`);
  if (erros.length) return { ok: false, erros };
  return { ok: true, dados: { nome, chave: chavePessoa(nome), razaoSocial: razaoSocial || null, codFors: codFors ?? [], ativo: e.ativo !== false } };
}

/** Um fornecedor so' pode estar ligado a UMA pessoa (senao a mesma nota sairia do custo duas vezes). Devolve os codigos ja usados por outra pessoa. */
export function fornecedoresEmConflito(codFors: ReadonlyArray<string>, outras: ReadonlyArray<{ chave: string; codFors: ReadonlyArray<string> }>, chaveDestaPessoa: string): string[] {
  const usados = new Set<string>();
  for (const o of outras) if (o.chave !== chaveDestaPessoa) for (const c of o.codFors) usados.add(chaveFornecedor(c));
  return codFors.map(chaveFornecedor).filter((c) => usados.has(c));
}

// ---------------------------------------------------------------- quais notas do Senior saem de Custos

export type FaixaDeMeses = { de: string; ate: string };
/** Uma nota (rateio de baixa) do Senior ja sincronizada: o centro, a conta (rotulo), o fornecedor, o mes do pagamento e o mes de competencia da nota (aaaa-mm). */
export type NotaDoSenior = { codccu: string; conta: string; codFor: string; mesPagamento: string; mesNota: string | null; valor: number };
/** Valor a tirar de uma conta de um centro, num mes, em cada base do custo (data de pagamento ou competencia da nota). */
export type AjusteNotaPj = { codccu: string; conta: string; base: "pagamento" | "competencia"; mes: string; valor: number };

/** Primeiro e ultimo mes lancado pelo DP para cada pessoa (chave do nome -> faixa de meses aaaa-mm). */
export function faixasDasPessoas(linhas: ReadonlyArray<{ mes: string; pessoa: string }>): Map<string, FaixaDeMeses> {
  const faixas = new Map<string, FaixaDeMeses>();
  for (const l of linhas) {
    const chave = chavePessoa(l.pessoa);
    const f = faixas.get(chave);
    if (!f) faixas.set(chave, { de: l.mes, ate: l.mes });
    else {
      if (l.mes < f.de) f.de = l.mes;
      if (l.mes > f.ate) f.ate = l.mes;
    }
  }
  return faixas;
}

export type EntradaDosAjustes = {
  faixas: ReadonlyMap<string, FaixaDeMeses>;
  /** codigo do fornecedor (sem zeros a esquerda) -> chave do nome da pessoa */
  pessoaDoFornecedor: ReadonlyMap<string, string>;
  notas: ReadonlyArray<NotaDoSenior>;
  ehContaPj: (conta: string) => boolean;
  competenciaFiscalAtiva: boolean;
};

/**
 * As notas que saem de Custos: so' as da conta do PJ, de um fornecedor LIGADO a uma pessoa, e so' as cuja competencia cai na faixa de meses que o DP lancou para
 * essa pessoa. A nota sai inteira (todas as baixas dela), na base de pagamento (mes de cada baixa) e na de competencia (mes da nota), do mesmo jeito que a tela
 * de custos monta as duas series.
 */
export function notasPjADescontar(e: EntradaDosAjustes): AjusteNotaPj[] {
  const soma = new Map<string, AjusteNotaPj>();
  const somar = (codccu: string, conta: string, base: AjusteNotaPj["base"], mes: string, valor: number) => {
    const k = `${codccu}|${conta}|${base}|${mes}`;
    const a = soma.get(k);
    if (a) a.valor += valor;
    else soma.set(k, { codccu, conta, base, mes, valor });
  };
  for (const n of e.notas) {
    const chave = e.pessoaDoFornecedor.get(chaveFornecedor(n.codFor));
    if (!chave || !e.ehContaPj(n.conta)) continue;
    const faixa = e.faixas.get(chave);
    if (!faixa) continue;
    const mesDaNota = n.mesNota ?? n.mesPagamento;
    if (mesDaNota < faixa.de || mesDaNota > faixa.ate) continue;
    somar(n.codccu, n.conta, "pagamento", n.mesPagamento, n.valor);
    somar(n.codccu, n.conta, "competencia", e.competenciaFiscalAtiva && n.mesNota ? n.mesNota : n.mesPagamento, n.valor);
  }
  return Array.from(soma.values())
    .map((a) => ({ ...a, valor: centavos(a.valor) }))
    .filter((a) => a.valor !== 0)
    .sort((a, b) => a.mes.localeCompare(b.mes) || a.codccu.localeCompare(b.codccu) || a.conta.localeCompare(b.conta) || a.base.localeCompare(b.base));
}

// ---------------------------------------------------------------- tirar as notas do custo que a tela de custos entrega

const somaValores = (xs: ReadonlyArray<AjusteNotaPj>) => xs.reduce((s, a) => s + a.valor, 0);

function descontarMeses(meses: ReadonlyArray<MesValor>, ajustes: ReadonlyArray<AjusteNotaPj>): MesValor[] {
  const porMes = new Map<string, number>();
  for (const a of ajustes) porMes.set(a.mes, (porMes.get(a.mes) ?? 0) + a.valor);
  return meses.map((m) => {
    const d = porMes.get(m.competencia.slice(0, 7));
    return d ? { ...m, valor: centavos(m.valor - d) } : { ...m };
  });
}

/**
 * Devolve os contratos com as notas dos PJ da sede retiradas das series (pagamento e competencia) e dos totais. Nao altera a entrada. Sem ajustes, devolve a propria lista.
 * So' mexe na conta e no centro de cada ajuste; o resto fica identico (os filtros de tipo, grupo e base da tela continuam valendo sobre o resultado).
 */
export function descontarNotasPj(contratos: ReadonlyArray<ContratoCusto>, ajustes: ReadonlyArray<AjusteNotaPj>): ContratoCusto[] {
  if (ajustes.length === 0) return contratos as ContratoCusto[];
  const por = new Map<string, AjusteNotaPj[]>();
  for (const a of ajustes) {
    const k = `${a.codccu}|${a.conta}`;
    const lista = por.get(k);
    if (lista) lista.push(a);
    else por.set(k, [a]);
  }
  return contratos.map((c) => {
    let saiu = 0;
    const contas = c.contas.map((x) => {
      const lista = por.get(`${c.codccu}|${x.contaFinanceira}`);
      if (!lista) return x;
      const pagamento = lista.filter((a) => a.base === "pagamento");
      const competencia = lista.filter((a) => a.base === "competencia");
      const desconto = somaValores(pagamento);
      saiu += desconto;
      const nova: typeof x = { ...x, total: centavos(x.total - desconto), meses: descontarMeses(x.meses, pagamento) };
      if (x.mesesCompetencia) nova.mesesCompetencia = descontarMeses(x.mesesCompetencia, competencia);
      return nova;
    });
    return saiu === 0 ? c : { ...c, contas, totalGeral: centavos(c.totalGeral - saiu) };
  });
}
