// Carteira de projetos: regras PURAS (sem banco, sem React). Quem manda no andamento e' o Projeto do app: com projeto ligado, a situacao do item e'
// LIDA do projeto (estadoDoItem); sem projeto, vale o que a coordenacao registrou. Os testes usam dados INVENTADOS (tests/carteira.test.ts).

import {
  CAMPOS_ALTERAVEIS, ETAPAS, HORIZONTES, LIMITE_NOME, LIMITE_TEXTO, PRIORIDADES, ROTULO_ETAPA, ROTULO_PRIORIDADE, ROTULO_SITUACAO, ROTULO_TIPO, SITUACOES, TIPOS,
  type AlteracaoItem, type Etapa, type ItemCarteira, type LeituraProjeto, type PadroesCarteira, type Prioridade, type StatusProjeto,
} from "./tipos";

export type ResultadoValidacao<T> = { ok: true; dados: T } | { ok: false; erros: string[] };

// ---------------------------------------------------------------------------------------------------- texto e datas

export function semAcento(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/** minusculas, sem acento e com espacos simples: para comparar nomes e palavras */
export function chaveTexto(s: unknown): string {
  return typeof s === "string" ? semAcento(s).toLowerCase().replace(/\s+/g, " ").trim() : "";
}

/** "aaaa-mm-dd" que existe no calendario, ou null. Aceita Date (dia UTC), "aaaa-mm-dd" e "aaaa-mm-ddThh:mm...". */
export function dataIso(valor: unknown): string | null {
  if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? null : valor.toISOString().slice(0, 10);
  if (typeof valor !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/.exec(valor.trim());
  if (!m) return null;
  const a = Number(m[1]);
  const mes = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(a, mes - 1, d));
  if (dt.getUTCFullYear() !== a || dt.getUTCMonth() !== mes - 1 || dt.getUTCDate() !== d) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

/** meia-noite UTC do dia (a coluna e' @db.Date) */
export function paraData(iso: string | null | undefined): Date | null {
  const d = dataIso(iso ?? null);
  return d ? new Date(`${d}T00:00:00.000Z`) : null;
}

export function diasEntre(deIso: string, ateIso: string): number {
  return Math.round((Date.parse(`${ateIso}T00:00:00Z`) - Date.parse(`${deIso}T00:00:00Z`)) / 86_400_000);
}

/** o dia de hoje no relogio de quem esta olhando (aaaa-mm-dd) */
export function hojeLocal(agora: Date = new Date()): string {
  const z = (n: number) => String(n).padStart(2, "0");
  return `${agora.getFullYear()}-${z(agora.getMonth() + 1)}-${z(agora.getDate())}`;
}

export function dataBr(iso: string | null | undefined): string {
  const d = dataIso(iso ?? null);
  return d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "";
}

export function diaMes(iso: string | null | undefined): string {
  const d = dataIso(iso ?? null);
  return d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "";
}

// ---------------------------------------------------------------------------------------------------- leitura de vocabulario (aceita o codigo ou o rotulo da planilha)

export const chaveEnum = (v: unknown) => chaveTexto(v).replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").toUpperCase();

function lerLista<T extends string>(v: unknown, lista: ReadonlyArray<T>): T | null {
  const k = chaveEnum(v);
  return (lista as ReadonlyArray<string>).includes(k) ? (k as T) : null;
}

export const lerTipo = (v: unknown) => lerLista(v, TIPOS);
export const lerPrioridade = (v: unknown) => lerLista(v, PRIORIDADES);
export const lerEtapa = (v: unknown) => lerLista(v, ETAPAS);
export const lerSituacao = (v: unknown) => lerLista(v, SITUACOES);
export const lerHorizonte = (v: unknown) => lerLista(v, HORIZONTES);

// ---------------------------------------------------------------------------------------------------- estado do item (o projeto manda quando esta ligado)

export type EstadoDoItem = {
  etapa: Etapa;
  concluido: boolean;
  standby: boolean;
  atrasado: boolean;
  emRisco: boolean;
  bloqueado: boolean;
  /** true = a situacao veio do projeto ligado */
  doProjeto: boolean;
};

type EntradaEstado = Pick<ItemCarteira, "etapa" | "standby" | "situacao" | "prazo">;

export function prazoEfetivo(item: Pick<ItemCarteira, "prazo">, projeto?: Pick<LeituraProjeto, "fim"> | null): string | null {
  return item.prazo ?? projeto?.fim ?? null;
}

export function estadoDoItem(item: EntradaEstado, projeto: LeituraProjeto | null | undefined, hoje: string): EstadoDoItem {
  if (projeto) {
    const concluido = projeto.status === "CONCLUIDO";
    const prazo = prazoEfetivo(item, projeto);
    const vencido = !concluido && !!prazo && prazo < hoje;
    let etapa: Etapa;
    if (concluido) etapa = "CONCLUIDO";
    else if (projeto.status === "PLANEJADO") etapa = "NAO_INICIADO";
    else if (projeto.status === "EM_ANDAMENTO") etapa = item.etapa === "EM_FINALIZACAO" ? "EM_FINALIZACAO" : "EM_ANDAMENTO";
    else etapa = item.etapa === "CONCLUIDO" || item.etapa === "NAO_INICIADO" ? "EM_ANDAMENTO" : item.etapa; // pausado
    return {
      etapa,
      concluido,
      standby: projeto.status === "PAUSADO",
      atrasado: !concluido && (projeto.saude.nivel === "ATRASADO" || vencido),
      emRisco: !concluido && projeto.saude.nivel === "ATENCAO",
      bloqueado: !concluido && projeto.bloqueadas > 0,
      doProjeto: true,
    };
  }
  const concluido = item.etapa === "CONCLUIDO";
  const vencido = !concluido && !!item.prazo && item.prazo < hoje;
  return {
    etapa: item.etapa,
    concluido,
    standby: !concluido && item.standby,
    atrasado: !concluido && (item.situacao === "ATRASADO" || vencido),
    emRisco: !concluido && item.situacao === "EM_RISCO",
    bloqueado: !concluido && item.situacao === "BLOQUEADO",
    doProjeto: false,
  };
}

/** ativo = em execucao ou na fila do portfolio: tem horizonte, nao esta em duvida, nao concluiu, nao esta em stand by, nao foi arquivado */
export function eAtivo(item: Pick<ItemCarteira, "horizonte" | "duvida" | "arquivado">, estado: EstadoDoItem): boolean {
  return !item.arquivado && !item.duvida && !!item.horizonte && !estado.concluido && !estado.standby;
}

// ---------------------------------------------------------------------------------------------------- funil de pendencias (Ações) e contagens (Hoje)

export type FiltroId = "todos" | "duvida" | "atrasados" | "passo" | "bloqueados" | "triagem" | "semResponsavel" | "semPrazo" | "semProximoPasso" | "levar" | "standby";

export type Contexto = { item: ItemCarteira; estado: EstadoDoItem; projeto: LeituraProjeto | undefined; ativo: boolean; hoje: string };

export const FILTROS: ReadonlyArray<{ id: FiltroId; rotulo: string; testa: (c: Contexto) => boolean }> = [
  { id: "todos", rotulo: "Todos", testa: (c) => !c.estado.concluido },
  { id: "duvida", rotulo: "Em dúvida", testa: (c) => !c.estado.concluido && c.item.duvida },
  { id: "atrasados", rotulo: "Atrasados", testa: (c) => c.estado.atrasado },
  { id: "passo", rotulo: "Passo atrasado", testa: (c) => c.ativo && !!c.item.proximoPassoData && c.item.proximoPassoData < c.hoje },
  { id: "bloqueados", rotulo: "Bloqueados", testa: (c) => c.estado.bloqueado },
  { id: "triagem", rotulo: "Sem horizonte", testa: (c) => !c.estado.concluido && !c.item.horizonte && !c.item.duvida },
  { id: "semResponsavel", rotulo: "Sem responsável", testa: (c) => c.ativo && !c.item.responsavelId },
  { id: "semPrazo", rotulo: "Sem prazo", testa: (c) => c.ativo && !prazoEfetivo(c.item, c.projeto) },
  { id: "semProximoPasso", rotulo: "Sem próximo passo", testa: (c) => c.ativo && !c.item.proximoPasso },
  { id: "levar", rotulo: "Levar ao app", testa: (c) => c.ativo && c.item.tipo === "PROJETO" && !c.item.projectId },
  { id: "standby", rotulo: "Stand by", testa: (c) => !c.estado.concluido && c.estado.standby && !c.item.duvida },
];

export function montarContextos(itens: ReadonlyArray<ItemCarteira>, projetos: Readonly<Record<string, LeituraProjeto>>, hoje: string): Contexto[] {
  return itens
    .filter((i) => !i.arquivado)
    .map((item) => {
      const projeto = item.projectId ? projetos[item.projectId] : undefined;
      const estado = estadoDoItem(item, projeto, hoje);
      return { item, estado, projeto, ativo: eAtivo(item, estado), hoje };
    });
}

export type Contagens = {
  total: number;
  concluidos: number;
  ativos: number;
  emAndamento: number;
  standby: number;
  atrasados: number;
  bloqueados: number;
  emRisco: number;
  duvida: number;
  triagem: number;
  semResponsavel: number;
  semPrazo: number;
  semProximoPasso: number;
  passoAtrasado: number;
  semPrioridade: number;
  paraLevar: number;
  ligados: number;
  arquivados: number;
  filtros: Record<FiltroId, number>;
};

export function contagens(itens: ReadonlyArray<ItemCarteira>, projetos: Readonly<Record<string, LeituraProjeto>>, hoje: string): Contagens {
  const ctx = montarContextos(itens, projetos, hoje);
  const filtros = {} as Record<FiltroId, number>;
  for (const f of FILTROS) filtros[f.id] = ctx.filter(f.testa).length;
  const abertos = ctx.filter((c) => !c.estado.concluido);
  const ativos = ctx.filter((c) => c.ativo);
  return {
    total: ctx.length,
    concluidos: ctx.length - abertos.length,
    ativos: ativos.length,
    emAndamento: abertos.filter((c) => !c.estado.standby && (c.estado.etapa === "EM_ANDAMENTO" || c.estado.etapa === "EM_FINALIZACAO")).length,
    standby: filtros.standby,
    atrasados: filtros.atrasados,
    bloqueados: filtros.bloqueados,
    emRisco: abertos.filter((c) => c.estado.emRisco).length,
    duvida: filtros.duvida,
    triagem: filtros.triagem,
    semResponsavel: filtros.semResponsavel,
    semPrazo: filtros.semPrazo,
    semProximoPasso: filtros.semProximoPasso,
    passoAtrasado: filtros.passo,
    semPrioridade: ativos.filter((c) => !c.item.prioridade).length,
    paraLevar: filtros.levar,
    ligados: ctx.filter((c) => !!c.item.projectId).length,
    arquivados: itens.filter((i) => i.arquivado).length,
    filtros,
  };
}

// ---------------------------------------------------------------------------------------------------- ordem, pontuacao e prioridade sugerida

export const rankPrioridade = (p: Prioridade | null): number => (p === "ALTA" ? 0 : p === "MEDIA" ? 1 : p === "BAIXA" ? 2 : 3);

export function compararItens(a: Pick<ItemCarteira, "prioridade" | "ordem" | "numero">, b: Pick<ItemCarteira, "prioridade" | "ordem" | "numero">): number {
  return rankPrioridade(a.prioridade) - rankPrioridade(b.prioridade) || a.ordem - b.ordem || a.numero - b.numero;
}

/** 0 a 100: impacto 40%, urgencia 30%, risco 15% e facilidade (6 - esforco) 15%; precisa dos quatro criterios */
export function pontuacao(i: Pick<ItemCarteira, "impacto" | "urgencia" | "esforco" | "risco">): number | null {
  const { impacto, urgencia, esforco, risco } = i;
  if (impacto == null || urgencia == null || esforco == null || risco == null) return null;
  return Math.round((40 * impacto + 30 * urgencia + 15 * risco + 15 * (6 - esforco)) / 5);
}

export function prioridadeSugerida(pontos: number | null): Prioridade | null {
  if (pontos == null) return null;
  return pontos >= 70 ? "ALTA" : pontos >= 50 ? "MEDIA" : "BAIXA";
}

export function numeroSeguinte(numeros: ReadonlyArray<number>): number {
  return numeros.reduce((m, n) => (n > m ? n : m), 0) + 1;
}

export function ordemSeguinte(ordens: ReadonlyArray<number>): number {
  return ordens.reduce((m, n) => (n > m ? n : m), 0) + 10;
}

// ---------------------------------------------------------------------------------------------------- validacao do que a tela envia

const TEXTOS: ReadonlyArray<readonly [keyof AlteracaoItem, number, string]> = [
  ["nomeCompleto", 300, "O nome completo"],
  ["area", 80, "A área"],
  ["tema", 80, "O tema"],
  ["proximoPasso", 300, "O próximo passo"],
  ["precisa", LIMITE_TEXTO, "O campo \"o que precisa\""],
  ["resultadoEsperado", LIMITE_TEXTO, "O resultado esperado"],
  ["observacao", LIMITE_TEXTO, "A observação"],
  ["onde", 300, "O campo \"onde está o trabalho\""],
  ["bloqueio", 300, "O bloqueio"],
];
const BOOLEANOS: ReadonlyArray<readonly [keyof AlteracaoItem, string]> = [["standby", "Stand by"], ["duvida", "Em dúvida"], ["arquivado", "Arquivado"]];
const DATAS: ReadonlyArray<readonly [keyof AlteracaoItem, string]> = [["prazo", "O prazo"], ["proximoPassoData", "A data do próximo passo"]];
const CRITERIOS: ReadonlyArray<readonly [keyof AlteracaoItem, string]> = [["impacto", "Impacto"], ["urgencia", "Urgência"], ["esforco", "Esforço"], ["risco", "Risco"]];

const aparar = (v: string) => v.replace(/\s+/g, " ").trim();

export function validarAlteracao(entrada: unknown): ResultadoValidacao<AlteracaoItem> {
  if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) return { ok: false, erros: ["Envie os campos que mudaram."] };
  const e = entrada as Record<string, unknown>;
  const dados: Record<string, unknown> = {};
  const erros: string[] = [];
  const tem = (k: string) => Object.prototype.hasOwnProperty.call(e, k);

  const desconhecidos = Object.keys(e).filter((k) => !(CAMPOS_ALTERAVEIS as ReadonlyArray<string>).includes(k));
  if (desconhecidos.length) erros.push(`Campo não permitido: ${desconhecidos.join(", ")}.`);

  if (tem("nome")) {
    const t = typeof e.nome === "string" ? aparar(e.nome) : "";
    if (!t) erros.push("O nome não pode ficar vazio.");
    else if (t.length > LIMITE_NOME) erros.push(`O nome passa de ${LIMITE_NOME} letras.`);
    else dados.nome = t;
  }

  for (const [campo, max, rotulo] of TEXTOS) {
    if (!tem(campo)) continue;
    const v = e[campo];
    if (v === null) dados[campo] = null;
    else if (typeof v !== "string") erros.push(`${rotulo}: texto inválido.`);
    else {
      // texto longo guarda as quebras de linha; os curtos viram uma linha so'
      const t = max > 400 ? v.replace(/\r\n/g, "\n").trim() : aparar(v);
      if (t.length > max) erros.push(`${rotulo} passa de ${max} letras.`);
      else dados[campo] = t || null;
    }
  }

  for (const [campo, rotulo] of BOOLEANOS) {
    if (!tem(campo)) continue;
    if (typeof e[campo] === "boolean") dados[campo] = e[campo];
    else erros.push(`${rotulo}: use verdadeiro ou falso.`);
  }

  for (const [campo, rotulo] of DATAS) {
    if (!tem(campo)) continue;
    const v = e[campo];
    if (v === null || v === "") dados[campo] = null;
    else if (dataIso(v) && typeof v === "string") dados[campo] = dataIso(v);
    else erros.push(`${rotulo}: data inválida (use aaaa-mm-dd).`);
  }

  for (const [campo, rotulo] of CRITERIOS) {
    if (!tem(campo)) continue;
    const v = e[campo];
    if (v === null) dados[campo] = null;
    else if (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5) dados[campo] = v;
    else erros.push(`${rotulo}: use um número de 1 a 5.`);
  }

  if (tem("tipo")) {
    const v = lerTipo(e.tipo);
    if (v) dados.tipo = v;
    else erros.push("Tipo inválido.");
  }
  if (tem("etapa")) {
    const v = lerEtapa(e.etapa);
    if (v) dados.etapa = v;
    else erros.push("Etapa inválida.");
  }
  if (tem("horizonte")) {
    if (e.horizonte === null || e.horizonte === "") dados.horizonte = null;
    else {
      const v = lerHorizonte(e.horizonte);
      if (v) dados.horizonte = v;
      else erros.push("Horizonte inválido (use H1, H2 ou H3).");
    }
  }
  if (tem("prioridade")) {
    if (e.prioridade === null || e.prioridade === "") dados.prioridade = null;
    else {
      const v = lerPrioridade(e.prioridade);
      if (v) dados.prioridade = v;
      else erros.push("Prioridade inválida.");
    }
  }
  if (tem("situacao")) {
    if (e.situacao === null || e.situacao === "") dados.situacao = null;
    else {
      const v = lerSituacao(e.situacao);
      if (v) dados.situacao = v;
      else erros.push("Situação inválida.");
    }
  }
  if (tem("responsavelId")) {
    const v = e.responsavelId;
    if (v === null || v === "") dados.responsavelId = null;
    else if (typeof v === "string" && v.length <= 60 && /^[A-Za-z0-9_-]+$/.test(v)) dados.responsavelId = v;
    else erros.push("Responsável inválido.");
  }

  return erros.length ? { ok: false, erros } : { ok: true, dados: dados as AlteracaoItem };
}

export function validarNovoItem(entrada: unknown): ResultadoValidacao<AlteracaoItem & { nome: string }> {
  const r = validarAlteracao(entrada);
  if (!r.ok) return r;
  const nome = r.dados.nome;
  if (!nome) return { ok: false, erros: ["Informe o nome do item."] };
  return { ok: true, dados: { ...r.dados, nome } };
}

/** Consequencias que valem sempre (as mesmas da Central): classificar tira da duvida; concluir tira do stand by e da situacao manual. */
export function aplicarEfeitos(atual: Pick<ItemCarteira, "etapa" | "standby">, dados: AlteracaoItem): AlteracaoItem {
  const r: AlteracaoItem = { ...dados };
  if (r.horizonte && r.duvida === undefined) r.duvida = false;
  if (r.etapa === "CONCLUIDO") {
    r.standby = false;
    r.situacao = null;
  }
  if (r.standby === true && (r.etapa ?? atual.etapa) === "CONCLUIDO") r.standby = false;
  return r;
}

// ---------------------------------------------------------------------------------------------------- historico

export type Mudanca = { campo: string; de: string | null; para: string | null };

const ROTULO_CAMPO: Partial<Record<keyof AlteracaoItem, string>> = {
  nome: "nome",
  tipo: "tipo",
  tema: "tema",
  horizonte: "horizonte",
  prioridade: "prioridade",
  etapa: "etapa",
  situacao: "situação",
  standby: "stand by",
  duvida: "dúvida",
  arquivado: "arquivado",
  responsavelId: "responsável",
  prazo: "prazo",
  proximoPasso: "próximo passo",
  proximoPassoData: "data do próximo passo",
  precisa: "o que precisa",
};

function valorLegivel(campo: keyof AlteracaoItem, v: unknown, nomePessoa: (id: string) => string | null): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "boolean") return v ? "sim" : "não";
  const s = String(v);
  switch (campo) {
    case "tipo": return ROTULO_TIPO[s as keyof typeof ROTULO_TIPO] ?? s;
    case "prioridade": return ROTULO_PRIORIDADE[s as Prioridade] ?? s;
    case "etapa": return ROTULO_ETAPA[s as Etapa] ?? s;
    case "situacao": return ROTULO_SITUACAO[s as keyof typeof ROTULO_SITUACAO] ?? s;
    case "responsavelId": return nomePessoa(s) ?? "(pessoa removida)";
    case "prazo":
    case "proximoPassoData": return dataBr(s) || s;
    default: return s.length > 600 ? `${s.slice(0, 597)}...` : s;
  }
}

/** O que mudou de verdade entre o item atual e o que chegou (so' os campos que entram no historico). */
export function mudancas(antes: Readonly<Record<string, unknown>>, dados: AlteracaoItem, nomePessoa: (id: string) => string | null): Mudanca[] {
  const saida: Mudanca[] = [];
  for (const campo of Object.keys(ROTULO_CAMPO) as Array<keyof AlteracaoItem>) {
    if (!Object.prototype.hasOwnProperty.call(dados, campo)) continue;
    const de = valorLegivel(campo, antes[campo], nomePessoa);
    const para = valorLegivel(campo, dados[campo], nomePessoa);
    if (de !== para) saida.push({ campo: ROTULO_CAMPO[campo] as string, de, para });
  }
  return saida;
}

// ---------------------------------------------------------------------------------------------------- ligacao com o projeto do app

export function statusDoProjetoParaItem(item: Pick<ItemCarteira, "etapa" | "standby">): StatusProjeto {
  if (item.etapa === "CONCLUIDO") return "CONCLUIDO";
  if (item.standby) return "PAUSADO";
  return item.etapa === "EM_ANDAMENTO" || item.etapa === "EM_FINALIZACAO" ? "EM_ANDAMENTO" : "PLANEJADO";
}

export function descricaoDoProjeto(item: Pick<ItemCarteira, "numero" | "nome" | "nomeCompleto" | "resultadoEsperado" | "precisa">): string {
  const linhas: string[] = [];
  if (item.nomeCompleto && chaveTexto(item.nomeCompleto) !== chaveTexto(item.nome)) linhas.push(item.nomeCompleto);
  if (item.resultadoEsperado) linhas.push(`Resultado esperado: ${item.resultadoEsperado}`);
  if (item.precisa) linhas.push(`Precisa de: ${item.precisa}`);
  linhas.push(`Origem: Carteira de projetos, item nº ${item.numero}.`);
  return linhas.join("\n");
}

export function prioridadeDaTarefa(p: Prioridade | null): "BAIXA" | "MEDIA" | "ALTA" {
  return p === "ALTA" ? "ALTA" : p === "BAIXA" ? "BAIXA" : "MEDIA";
}

const PALAVRAS_VAZIAS = new Set(["a", "o", "as", "os", "de", "da", "do", "das", "dos", "e", "em", "no", "na", "nos", "nas", "com", "para", "por", "pelo", "pela", "um", "uma", "ao", "aos", "que", "se"]);

export function palavras(s: string): string[] {
  return chaveTexto(s).replace(/[^a-z0-9 ]+/g, " ").split(" ").filter((p) => p && !PALAVRAS_VAZIAS.has(p));
}

/** 0 a 1: palavras em comum sobre a media geometrica do tamanho dos dois nomes */
export function similaridade(a: string, b: string): number {
  const A = new Set(palavras(a));
  const B = new Set(palavras(b));
  if (A.size === 0 || B.size === 0) return 0;
  let comum = 0;
  A.forEach((p) => {
    if (B.has(p)) comum++;
  });
  return comum / Math.sqrt(A.size * B.size);
}

/** Projetos do app que parecem ser este item (compara o nome e o nome completo), do mais parecido ao menos. */
export function sugerirProjetos<T extends { id: string; name: string }>(
  item: Pick<ItemCarteira, "nome" | "nomeCompleto">,
  projetos: ReadonlyArray<T>,
  minimo = 0.5,
  limite = 5,
): Array<{ projeto: T; pontos: number }> {
  return projetos
    .map((projeto) => ({ projeto, pontos: Math.max(similaridade(item.nome, projeto.name), item.nomeCompleto ? similaridade(item.nomeCompleto, projeto.name) : 0) }))
    .filter((x) => x.pontos >= minimo)
    .sort((a, b) => b.pontos - a.pontos || a.projeto.name.localeCompare(b.projeto.name, "pt-BR"))
    .slice(0, limite);
}

/** Na carga da Central: a pessoa cujo PRIMEIRO nome e' a chave (ex.: "ana"); so' se for uma so', senao quem decide e' o admin. */
export function sugerirUsuario(chave: string, usuarios: ReadonlyArray<{ id: string; name: string }>): string | null {
  const k = chaveTexto(chave);
  if (!k) return null;
  const achados = usuarios.filter((u) => chaveTexto(u.name).split(" ")[0] === k);
  return achados.length === 1 ? achados[0].id : null;
}

// ---------------------------------------------------------------------------------------------------- padroes do "Virar projeto" (guardados em Configuracao, nao no codigo)

export const CHAVE_PADROES = "carteira.padroes";
export const PADROES_VAZIOS: PadroesCarteira = { codccu: null, teamId: null, nucleoId: null };

export function lerPadroes(bruto: string | null | undefined): PadroesCarteira {
  if (!bruto) return { ...PADROES_VAZIOS };
  try {
    const j = JSON.parse(bruto) as Record<string, unknown>;
    const s = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 60) : null);
    const ccu = s(j.codccu);
    return { codccu: ccu && /^\d+$/.test(ccu) ? ccu : null, teamId: s(j.teamId), nucleoId: s(j.nucleoId) };
  } catch {
    return { ...PADROES_VAZIOS };
  }
}

export function validarPadroes(entrada: unknown): ResultadoValidacao<PadroesCarteira> {
  if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) return { ok: false, erros: ["Envie os padrões."] };
  const e = entrada as Record<string, unknown>;
  const erros: string[] = [];
  const id = (v: unknown, rotulo: string): string | null => {
    if (v === null || v === undefined || v === "") return null;
    if (typeof v === "string" && v.length <= 60 && /^[A-Za-z0-9_-]+$/.test(v)) return v;
    erros.push(`${rotulo} inválido.`);
    return null;
  };
  const ccuBruto = e.codccu;
  let codccu: string | null = null;
  if (ccuBruto !== null && ccuBruto !== undefined && ccuBruto !== "") {
    if (typeof ccuBruto === "string" && /^\d{1,12}$/.test(ccuBruto.trim())) codccu = ccuBruto.trim();
    else erros.push("O centro de custo deve ter só números.");
  }
  const dados: PadroesCarteira = { codccu, teamId: id(e.teamId, "A equipe"), nucleoId: id(e.nucleoId, "O núcleo") };
  return erros.length ? { ok: false, erros } : { ok: true, dados };
}
