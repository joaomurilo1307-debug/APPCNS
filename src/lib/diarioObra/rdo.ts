// Diario de Obra SVPM: o RDO de topografia (modelo "DIARIO DE OBRA TOPOGRAFIA", IT 1.3, identificacao DOTP, revisao 02) preenchido no sistema.
// Um relatorio por dia. Este arquivo e' PURO (sem banco): tipos, relatorio em branco, limpeza do que chega da tela e datas. Testado em
// tests/diario-obra-svpm.test.ts.

export type Tempo = "BOM" | "CHUVA_FRACA" | "CHUVA_FORTE";
export type CotaUsada = "LOCAL" | "ORTOMETRICA" | "ELIPSOIDAL";

export const TEMPOS: ReadonlyArray<{ valor: Tempo; rotulo: string }> = [
  { valor: "BOM", rotulo: "Bom" },
  { valor: "CHUVA_FRACA", rotulo: "Chuva fraca" },
  { valor: "CHUVA_FORTE", rotulo: "Chuva forte" },
];

export const COTAS_USADAS: ReadonlyArray<{ valor: CotaUsada; rotulo: string }> = [
  { valor: "LOCAL", rotulo: "Local" },
  { valor: "ORTOMETRICA", rotulo: "Ortométrica" },
  { valor: "ELIPSOIDAL", rotulo: "Elipsoidal" },
];

export type MembroEquipe = { nome: string; funcao: string; horasNormais: string; horasExtras: string };
export type PontoTopografico = { nome: string; este: string; norte: string; cota: string; datum: string; fuso: string };

export type Rdo = {
  folha: string;
  cliente: string;
  obra: string;
  empresa: string;
  tempoManha: Tempo | "";
  tempoTarde: Tempo | "";
  inicioEfetivo: string;
  fimEfetivo: string;
  equipe: MembroEquipe[];
  localTrabalho: string;
  atividades: string;
  marcos: PontoTopografico[];
  cotaUsada: CotaUsada | "";
  pontosApoio: PontoTopografico[];
  ocorrencias: string;
  horasNaoTrabalhadas: string;
  motivoHorasNaoTrab: string;
  observacoes: string;
  /** assinatura desenhada (PNG em data URL) ou "" */
  assinaturaConsominasImg: string;
  assinaturaClienteImg: string;
};

export const LIMITES = { textoCurto: 200, textoLongo: 10_000, linhasPorLista: 50, assinaturaBytes: 400_000 };

export const membroVazio = (): MembroEquipe => ({ nome: "", funcao: "", horasNormais: "", horasExtras: "" });
export const pontoVazio = (): PontoTopografico => ({ nome: "", este: "", norte: "", cota: "", datum: "", fuso: "" });

/** Relatorio em branco, com as linhas que a folha de papel ja traz (5 da equipe, 2 marcos, 3 pontos de apoio). */
export function rdoVazio(): Rdo {
  return {
    folha: "",
    cliente: "",
    obra: "",
    empresa: "",
    tempoManha: "",
    tempoTarde: "",
    inicioEfetivo: "",
    fimEfetivo: "",
    equipe: Array.from({ length: 5 }, membroVazio),
    localTrabalho: "",
    atividades: "",
    marcos: Array.from({ length: 2 }, pontoVazio),
    cotaUsada: "",
    pontosApoio: Array.from({ length: 3 }, pontoVazio),
    ocorrencias: "",
    horasNaoTrabalhadas: "",
    motivoHorasNaoTrab: "",
    observacoes: "",
    assinaturaConsominasImg: "",
    assinaturaClienteImg: "",
  };
}

const curto = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, LIMITES.textoCurto) : "");
// texto longo: mantem as quebras de linha, tira so' os espacos das pontas
const longo = (v: unknown) => (typeof v === "string" ? v.replace(/\r\n/g, "\n").trim().slice(0, LIMITES.textoLongo) : "");
const umDe = <T extends string>(v: unknown, validos: ReadonlyArray<{ valor: T }>): T | "" => (validos.some((x) => x.valor === v) ? (v as T) : "");

/** "7:5" -> "07:05"; vazio ou invalido -> "". Aceita 00:00 a 23:59. */
export function hora(v: unknown): string {
  const m = /^(\d{1,2}):(\d{1,2})$/.exec(curto(v));
  if (!m) return "";
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return "";
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

/** Assinatura desenhada: so' aceita PNG em data URL (o que o quadro da tela gera) e ate' ~400 KB; o resto vira "". */
export function assinaturaPng(v: unknown): string {
  if (typeof v !== "string" || v.length > LIMITES.assinaturaBytes) return "";
  return /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(v) ? v : "";
}

function lista<T>(v: unknown, limpar: (x: any) => T, vazia: (x: T) => boolean): T[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, LIMITES.linhasPorLista).map((x) => limpar(x && typeof x === "object" ? x : {})).filter((x) => !vazia(x));
}

const limparMembro = (x: any): MembroEquipe => ({ nome: curto(x.nome), funcao: curto(x.funcao), horasNormais: curto(x.horasNormais), horasExtras: curto(x.horasExtras) });
const limparPonto = (x: any): PontoTopografico => ({ nome: curto(x.nome), este: curto(x.este), norte: curto(x.norte), cota: curto(x.cota), datum: curto(x.datum), fuso: curto(x.fuso) });
const semValor = (x: Record<string, string>) => Object.values(x).every((v) => !v);

/** Limpa o que a tela mandou: corta tamanhos, descarta linhas totalmente vazias e valores fora das opcoes. Nunca lanca. */
export function normalizarRdo(entrada: unknown): Rdo {
  const e: any = entrada && typeof entrada === "object" ? entrada : {};
  return {
    folha: curto(e.folha),
    cliente: curto(e.cliente),
    obra: curto(e.obra),
    empresa: curto(e.empresa),
    tempoManha: umDe(e.tempoManha, TEMPOS),
    tempoTarde: umDe(e.tempoTarde, TEMPOS),
    inicioEfetivo: hora(e.inicioEfetivo),
    fimEfetivo: hora(e.fimEfetivo),
    equipe: lista(e.equipe, limparMembro, semValor),
    localTrabalho: longo(e.localTrabalho),
    atividades: longo(e.atividades),
    marcos: lista(e.marcos, limparPonto, semValor),
    cotaUsada: umDe(e.cotaUsada, COTAS_USADAS),
    pontosApoio: lista(e.pontosApoio, limparPonto, semValor),
    ocorrencias: longo(e.ocorrencias),
    horasNaoTrabalhadas: hora(e.horasNaoTrabalhadas),
    motivoHorasNaoTrab: longo(e.motivoHorasNaoTrab),
    observacoes: longo(e.observacoes),
    assinaturaConsominasImg: assinaturaPng(e.assinaturaConsominasImg),
    assinaturaClienteImg: assinaturaPng(e.assinaturaClienteImg),
  };
}

/** Problemas que impedem salvar (mensagens prontas para a tela). Hoje: fim antes do inicio. */
export function problemasDoRdo(r: Rdo): string[] {
  const erros: string[] = [];
  if (r.inicioEfetivo && r.fimEfetivo && r.fimEfetivo <= r.inicioEfetivo) erros.push("O fim efetivo precisa ser depois do início efetivo.");
  return erros;
}

/** O relatorio tem algo preenchido alem do cabecalho? (o calendario marca "em branco" quem so' tem cliente/obra/empresa copiados) */
export function rdoTemConteudo(r: Rdo): boolean {
  const { folha: _f, cliente: _c, obra: _o, empresa: _e, ...resto } = r;
  return Object.values(resto).some((v) => (Array.isArray(v) ? v.length > 0 : !!v));
}

/** Os dois relatorios dizem a mesma coisa? (compara ja' limpos: linhas vazias e espacos nao contam) */
export const mesmoRdo = (a: unknown, b: unknown): boolean => JSON.stringify(normalizarRdo(a)) === JSON.stringify(normalizarRdo(b));

/**
 * Gravar por cima apagaria o trabalho de outra pessoa? `base` = a versao (atualizadoEm) que a tela tinha quando comecou a editar; null = "nao
 * havia relatorio"; undefined = quem chamou nao informou (nao confere). Nao e' conflito: mesma versao, conteudo igual (reenvio de algo que ja
 * chegou) ou relatorio que so' existe porque uma foto foi anexada antes.
 */
export function conflitoDeVersao(atual: { atualizadoEm: string; rdo: Rdo } | null, base: string | null | undefined, novo: Rdo): boolean {
  if (!atual || base === undefined || atual.atualizadoEm === base) return false;
  return !mesmoRdo(atual.rdo, {}) && !mesmoRdo(atual.rdo, novo);
}

/** Total de horas trabalhadas no dia (fim - inicio) em "HH:MM"; "" se faltar um dos dois. */
export function duracao(inicio: string, fim: string): string {
  if (!inicio || !fim || fim <= inicio) return "";
  const min = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  const d = min(fim) - min(inicio);
  return `${String(Math.floor(d / 60)).padStart(2, "0")}:${String(d % 60).padStart(2, "0")}`;
}

// ---------------------------------------------------------------- datas (sempre "AAAA-MM-DD", sem fuso: o dia do diario e' o dia do calendario)

/** "AAAA-MM-DD" valido (o dia existe)? */
export function dataValida(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [a, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d));
  return a >= 2000 && a <= 2100 && dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** "AAAA-MM" valido? */
export function mesValido(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s) && dataValida(`${s}-01`);
}

/** "AAAA-MM-DD" -> Date a meia-noite UTC (como o Postgres guarda @db.Date). */
export const dataParaBanco = (s: string) => new Date(`${s}T00:00:00.000Z`);
/** Date do banco (@db.Date) -> "AAAA-MM-DD". */
export const dataDoBanco = (d: Date) => d.toISOString().slice(0, 10);

/** Primeiro dia do mes e primeiro dia do mes seguinte, para o filtro do calendario. */
export function limitesDoMes(mes: string): { de: Date; ate: Date } {
  const [a, m] = mes.split("-").map(Number);
  return { de: new Date(Date.UTC(a, m - 1, 1)), ate: new Date(Date.UTC(a, m, 1)) };
}

/** As semanas do mes para o calendario (domingo a sabado); null = celula fora do mes. */
export function semanasDoMes(mes: string): (string | null)[][] {
  const [a, m] = mes.split("-").map(Number);
  const primeiro = new Date(Date.UTC(a, m - 1, 1));
  const dias = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const celulas: (string | null)[] = Array.from({ length: primeiro.getUTCDay() }, () => null);
  for (let d = 1; d <= dias; d++) celulas.push(`${mes}-${String(d).padStart(2, "0")}`);
  while (celulas.length % 7) celulas.push(null);
  const semanas: (string | null)[][] = [];
  for (let i = 0; i < celulas.length; i += 7) semanas.push(celulas.slice(i, i + 7));
  return semanas;
}

/** "2026-12" + n meses. */
export function somarMeses(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Converte a linha do banco no formato da tela (Json invalido vira lista vazia). */
export function rdoDoBanco(linha: Record<string, any>): Rdo {
  return normalizarRdo(Object.fromEntries(Object.entries(linha).map(([k, v]) => [k, v ?? ""])));
}

/** O que gravar no banco a partir do relatorio limpo (vazio vira null). */
export function rdoParaBanco(r: Rdo) {
  const n = (s: string) => s || null;
  return {
    folha: n(r.folha),
    cliente: n(r.cliente),
    obra: n(r.obra),
    empresa: n(r.empresa),
    tempoManha: n(r.tempoManha),
    tempoTarde: n(r.tempoTarde),
    inicioEfetivo: n(r.inicioEfetivo),
    fimEfetivo: n(r.fimEfetivo),
    equipe: r.equipe,
    localTrabalho: n(r.localTrabalho),
    atividades: n(r.atividades),
    marcos: r.marcos,
    cotaUsada: n(r.cotaUsada),
    pontosApoio: r.pontosApoio,
    ocorrencias: n(r.ocorrencias),
    horasNaoTrabalhadas: n(r.horasNaoTrabalhadas),
    motivoHorasNaoTrab: n(r.motivoHorasNaoTrab),
    observacoes: n(r.observacoes),
    // materialRecebido e as assinaturas digitadas (assinaturaConsominas/assinaturaCliente) sairam da tela em 18/12/2026: nao sao regravadas,
    // o que ja estava no banco fica como estava.
    assinaturaConsominasImg: n(r.assinaturaConsominasImg),
    assinaturaClienteImg: n(r.assinaturaClienteImg),
  };
}
