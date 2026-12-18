// Cadastros do Diario de Obra SVPM (18/12/2026): as listas de escolha da tela (cliente, obra, empresa, pessoas da equipe e funcoes).
// PURO (sem banco). O relatorio guarda o texto escolhido; desativar um cadastro so' o tira das listas, os relatorios antigos nao mudam.

export type TipoCadastro = "CLIENTE" | "OBRA" | "EMPRESA" | "PESSOA" | "FUNCAO";

export const TIPOS_CADASTRO: ReadonlyArray<{ valor: TipoCadastro; rotulo: string; plural: string; ajuda: string }> = [
  { valor: "CLIENTE", rotulo: "Cliente", plural: "Clientes", ajuda: "Clientes que aparecem na lista do campo Cliente." },
  { valor: "OBRA", rotulo: "Obra", plural: "Obras", ajuda: "Obras/contratos que aparecem na lista do campo Obra." },
  { valor: "EMPRESA", rotulo: "Empresa", plural: "Empresas", ajuda: "Empresas que aparecem na lista do campo Empresa." },
  { valor: "PESSOA", rotulo: "Pessoa da equipe", plural: "Equipe", ajuda: "Nome completo de quem trabalha na obra. A função padrão já vem preenchida ao escolher a pessoa." },
  { valor: "FUNCAO", rotulo: "Função", plural: "Funções", ajuda: "Funções da equipe (topógrafo, auxiliar, nivelador…)." },
];

export type Cadastro = { id: string; tipo: TipoCadastro; nome: string; funcao: string };
export type Cadastros = Record<TipoCadastro, Cadastro[]>;

export const tipoValido = (v: unknown): v is TipoCadastro => TIPOS_CADASTRO.some((t) => t.valor === v);

export const cadastrosVazios = (): Cadastros => ({ CLIENTE: [], OBRA: [], EMPRESA: [], PESSOA: [], FUNCAO: [] });

/** Agrupa as linhas do banco por tipo, em ordem alfabetica (pt-BR). */
export function agruparCadastros(linhas: ReadonlyArray<{ id: string; tipo: string; nome: string; funcao: string | null }>): Cadastros {
  const g = cadastrosVazios();
  for (const l of linhas) if (tipoValido(l.tipo)) g[l.tipo].push({ id: l.id, tipo: l.tipo, nome: l.nome, funcao: l.funcao ?? "" });
  for (const t of Object.keys(g) as TipoCadastro[]) g[t].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  return g;
}

/** Limpa o que a tela mandou para cadastrar. Erro = mensagem pronta. */
export function lerCadastro(entrada: unknown): { ok: true; tipo: TipoCadastro; nome: string; funcao: string | null } | { ok: false; erro: string } {
  const e: any = entrada && typeof entrada === "object" ? entrada : {};
  if (!tipoValido(e.tipo)) return { ok: false, erro: "Tipo de cadastro inválido." };
  const nome = typeof e.nome === "string" ? e.nome.replace(/\s+/g, " ").trim().slice(0, 200) : "";
  if (nome.length < 2) return { ok: false, erro: "Digite o nome (mínimo 2 letras)." };
  const funcao = e.tipo === "PESSOA" && typeof e.funcao === "string" ? e.funcao.replace(/\s+/g, " ").trim().slice(0, 200) || null : null;
  return { ok: true, tipo: e.tipo, nome, funcao };
}

/**
 * As opcoes de uma lista: os cadastros ativos e, se o relatorio ja tem um valor que nao esta mais no cadastro (desativado ou digitado antes
 * das listas existirem), esse valor tambem, para nao sumir da tela.
 */
export function opcoesComAtual(cadastros: ReadonlyArray<{ nome: string }>, atual: string): { nome: string; foraDoCadastro: boolean }[] {
  const opcoes = cadastros.map((c) => ({ nome: c.nome, foraDoCadastro: false }));
  if (atual && !cadastros.some((c) => c.nome === atual)) opcoes.unshift({ nome: atual, foraDoCadastro: true });
  return opcoes;
}
