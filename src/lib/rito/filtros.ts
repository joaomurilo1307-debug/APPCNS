// Rito de Gestao: os filtros de calculo, lidos do endereco com os MESMOS nomes, valores e padroes do Resultado Operacional (de forma que o mesmo endereco vale nas duas telas e os numeros
// batem). PURO. Periodo (ano e mes de referencia) e' proprio do Rito e fica na tela; aqui so' o que muda a conta.
//
//   vis    = ENGENHARIA | AMBIENTAL (sem = empresa)        cli = cliente             rec = bruta (sem = liquida)      tipo = proprio | reembolsavel (sem = todos)
//   base   = competencia (sem = data de pagamento)         pes = 0 (sem = com pessoal)   imp = 0 (sem = impostos nos contratos)   rad = 0 (sem = com rateio ADM)   junto = 0 (sem = 210+230 juntos)

import type { BaseMes, TipoCusto } from "../custos/agregacao";

export type AreaDoFiltro = "todas" | "ENGENHARIA" | "AMBIENTAL";

export type FiltrosDoRito = {
  area: AreaDoFiltro;
  /** Cliente pedido no endereco; quem confere se ele existe e' a tela (a lista de clientes vem dos contratos). */
  cliente: string;
  liquida: boolean;
  tipo: TipoCusto;
  base: BaseMes;
  comPessoal: boolean;
  impNosContratos: boolean;
  rateioAdmNos: boolean;
  juntar: boolean;
};

export type FonteDeParametros = { get(nome: string): string | null };
export type ContextoDosFiltros = {
  /** O Senior ja trouxe o custo por competencia; sem isso a base so' pode ser a data de pagamento. */
  temCompetencia: boolean;
  /** Acesso ao custo de pessoal (restrito). */
  podePessoal: boolean;
};

export function lerFiltros(p: FonteDeParametros, c: ContextoDosFiltros): FiltrosDoRito {
  const vis = p.get("vis");
  const tipo = p.get("tipo");
  return {
    area: vis === "ENGENHARIA" || vis === "AMBIENTAL" ? vis : "todas",
    cliente: p.get("cli") ?? "",
    liquida: p.get("rec") !== "bruta",
    tipo: tipo === "proprio" || tipo === "reembolsavel" ? tipo : "todos",
    base: p.get("base") === "competencia" && c.temCompetencia ? "competencia" : "pagamento",
    comPessoal: c.podePessoal && p.get("pes") !== "0",
    impNosContratos: p.get("imp") !== "0",
    rateioAdmNos: p.get("rad") !== "0",
    juntar: p.get("junto") !== "0",
  };
}

export type QuaisControlesAparecem = {
  podePessoal: boolean;
  mostrarImpostos: boolean;
  mostrarRateioAdm: boolean;
  mostrarJuntar: boolean;
  temCompetencia: boolean;
  /** Ano ou mes de referencia diferentes do padrao. */
  periodoAlterado: boolean;
};

/** O que foge do padrao, com os mesmos nomes do selo "N filtros alterados" do Resultado Operacional. So' conta o que a tela mostra para essa pessoa. */
export function filtrosAlterados(f: FiltrosDoRito, clienteValido: string, q: QuaisControlesAparecem): string[] {
  const lista: string[] = [];
  if (q.periodoAlterado) lista.push("Período");
  if (f.area !== "todas") lista.push("Visão");
  if (clienteValido) lista.push("Cliente");
  if (!f.liquida) lista.push("Receita bruta");
  if (f.tipo !== "todos") lista.push(f.tipo === "proprio" ? "Custos próprios" : "Custos reembolsáveis");
  if (q.temCompetencia && f.base === "competencia") lista.push("Custo por competência");
  if (q.podePessoal && !f.comPessoal) lista.push("Antes do pessoal");
  if (q.mostrarImpostos && !f.impNosContratos) lista.push("Impostos onde foram lançados");
  if (q.mostrarRateioAdm && !f.rateioAdmNos) lista.push("Sem rateio ADM");
  if (q.mostrarJuntar && !f.juntar) lista.push("210 e 230 separados");
  return lista;
}

/** Os parametros que "restauram o padrao" (todos os filtros de calculo, o periodo fica de fora). */
export const PARAMETROS_DE_CALCULO = ["vis", "cli", "rec", "tipo", "base", "pes", "imp", "rad", "junto"] as const;

// ------------------------------------------------------------------------------------------------ filtros guardados entre uma tela e outra

/** O que o Rito guarda quando a pessoa sai da tela e volta: a aba, o periodo e os filtros de calculo. A gaveta aberta (contrato, composicao) e' de um momento so' e fica de fora. */
export const PARAMETROS_SALVOS: ReadonlyArray<string> = ["aba", "ano", "mes", ...PARAMETROS_DE_CALCULO];
export const CHAVE_DOS_FILTROS_SALVOS = "rito-de-gestao:filtros:v1";
const TAMANHO_MAXIMO_DO_VALOR = 120;
type Armazem = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Os filtros conhecidos do Rito que estao no endereco, na ordem fixa, como texto "a=1&b=2" (so' valores curtos). Vazio = nada para guardar. */
export function filtrosParaGuardar(p: FonteDeParametros): string {
  const q = new URLSearchParams();
  for (const k of PARAMETROS_SALVOS) {
    const v = p.get(k);
    if (v !== null && v !== "" && v.length <= TAMANHO_MAXIMO_DO_VALOR) q.set(k, v);
  }
  return q.toString();
}

/** O texto guardado vira so' as chaves conhecidas, com valor curto; texto vazio, estranho ou adulterado vira null (nada a restaurar). Os valores continuam passando pela leitura normal dos filtros. */
export function filtrosGuardados(texto: string | null | undefined): Record<string, string> | null {
  if (typeof texto !== "string" || texto === "" || texto.length > 2000) return null;
  const q = new URLSearchParams(texto);
  const saida: Record<string, string> = {};
  for (const k of PARAMETROS_SALVOS) {
    const v = q.get(k);
    if (v !== null && v !== "" && v.length <= TAMANHO_MAXIMO_DO_VALOR) saida[k] = v;
  }
  return Object.keys(saida).length > 0 ? saida : null;
}

/** O endereco ja traz algum filtro do Rito (link compartilhado, botao voltar do navegador): ele manda e nada e' restaurado. */
export function enderecoTemFiltros(p: FonteDeParametros): boolean {
  return PARAMETROS_SALVOS.some((k) => (p.get(k) ?? "") !== "");
}

/** Le os filtros guardados; com o armazenamento bloqueado (navegacao privada, politica da empresa) ou com erro, nao restaura nada. */
export function lerFiltrosGuardados(armazem: Armazem | null): Record<string, string> | null {
  try {
    return armazem ? filtrosGuardados(armazem.getItem(CHAVE_DOS_FILTROS_SALVOS)) : null;
  } catch {
    return null;
  }
}

/** Guarda os filtros (texto vazio apaga o que estava guardado). Com o armazenamento bloqueado os filtros so' nao ficam guardados: a tela continua funcionando. */
export function guardarFiltros(armazem: Armazem | null, texto: string): void {
  try {
    if (!armazem) return;
    if (texto) armazem.setItem(CHAVE_DOS_FILTROS_SALVOS, texto);
    else armazem.removeItem(CHAVE_DOS_FILTROS_SALVOS);
  } catch {
    // armazenamento bloqueado: nada a fazer
  }
}

/**
 * O endereco do Resultado Operacional com os mesmos criterios e o mesmo periodo (de janeiro ao mes de referencia): e' onde se confere o numero do Rito.
 * Na receita bruta do Rito as retencoes entram em Impostos e o resultado e' o da receita liquida; o Resultado Operacional abre entao na receita liquida (sem `rec`), onde o resultado operacional e o
 * lucro sao os mesmos (e a receita bruta e as retencoes aparecem nos cartoes dele).
 */
export function enderecoDoResultadoOperacional(f: FiltrosDoRito, clienteValido: string, de: string, ate: string): string {
  const q = new URLSearchParams();
  if (de) q.set("de", de);
  if (ate) q.set("ate", ate);
  if (f.area !== "todas") q.set("vis", f.area);
  if (clienteValido) q.set("cli", clienteValido);
  if (f.tipo !== "todos") q.set("tipo", f.tipo);
  if (f.base === "competencia") q.set("base", "competencia");
  if (!f.comPessoal) q.set("pes", "0");
  if (!f.impNosContratos) q.set("imp", "0");
  if (!f.rateioAdmNos) q.set("rad", "0");
  if (!f.juntar) q.set("junto", "0");
  const texto = q.toString();
  return `/resultado-operacional${texto ? `?${texto}` : ""}`;
}
