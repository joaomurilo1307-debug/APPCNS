// Comercial (17/12/2026): regras PURAS (sem banco, sem React) do acompanhamento das propostas e dos documentos externos dos contratos.
// Os dados (propostas, clientes, contratos) vivem so' no banco; aqui ficam apenas as regras: normalizar o que vem da planilha, validar
// o que a tela envia e calcular a vigencia. Testado em tests/comercial.test.ts com dados inventados.

export const STATUS_PROPOSTA = ["SIM", "NÃO", "EM ANDAMENTO", "COTAÇÃO", "CANCELADO", "SUSPENSO", "NÃO ENVIADA", "ADITIVO"] as const;
export type StatusProposta = (typeof STATUS_PROPOSTA)[number];
/** Linha antiga da planilha sem status: entra assim e a pessoa escolhe o status certo quando for editar. */
export const SEM_STATUS = "SEM STATUS";

/** Os cinco status que entram no indicador "contratos fechados x propostas apresentadas" (FOR 7.0.28, aba Dados da planilha). */
export const STATUS_DO_INDICADOR: ReadonlyArray<string> = ["SIM", "NÃO", "EM ANDAMENTO", "CANCELADO", "SUSPENSO"];
/** Meta do indicador: pelo menos 12% do valor apresentado vira contrato fechado, por ano. */
export const META_FECHAMENTO = 0.12;

export const SETORES = ["AMB", "CIV"] as const;
export type Setor = (typeof SETORES)[number];
export const ROTULO_SETOR: Record<string, string> = { AMB: "Ambiental", CIV: "Civil" };

export const RESPOSTAS_DOC = ["Sim", "Não", "Com pendência"] as const;

/** Nomes como na aba "Total Anual" da planilha. */
export const ROTULO_STATUS: Record<string, string> = {
  SIM: "Ganhamos",
  "NÃO": "Não ganhamos",
  "EM ANDAMENTO": "Em andamento",
  "COTAÇÃO": "Cotação",
  CANCELADO: "Cancelado",
  SUSPENSO: "Suspenso",
  "NÃO ENVIADA": "Não enviada",
  ADITIVO: "Aditivo",
  "SEM STATUS": "Sem status",
};

export type ResultadoValidacao<T> = { ok: true; dados: T } | { ok: false; erros: string[] };

// ----------------------------------------------------------------------------------------------------------------------------------
// Texto e numero
// ----------------------------------------------------------------------------------------------------------------------------------

export function semAcento(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/** Chave para comparar textos: sem acento, maiusculo, espacos simples. */
export function chaveTexto(v: unknown): string {
  return semAcento(String(v ?? "")).toUpperCase().replace(/\s+/g, " ").trim();
}

/** Texto de uma linha so': espacos simples, vazio vira null, corta no limite. */
export function textoCurto(v: unknown, max = 300): string | null {
  if (v === null || v === undefined) return null;
  const t = String(v).replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
}

/** Texto longo (observacao): mantem as quebras de linha. */
export function textoLongo(v: unknown, max = 4000): string | null {
  if (v === null || v === undefined) return null;
  const t = String(v).replace(/\r\n/g, "\n").trim();
  return t ? t.slice(0, max) : null;
}

/** Numero digitado ou da planilha. Texto no padrao pt-BR: "1.234,56" -> 1234.56. Devolve null se nao for numero. */
export function numeroBr(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let t = String(v).replace(/R\$/gi, "").replace(/\s+/g, "");
  if (!t) return null;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d+,\d+$/.test(t)) t = t.replace(",", ".");
  else if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const POR_CHAVE_STATUS = new Map<string, StatusProposta>();
for (const s of STATUS_PROPOSTA) POR_CHAVE_STATUS.set(chaveTexto(s), s);

/** "nao", "Não", "NAO ENVIADA"... -> o status oficial; null se nao for nenhum. */
export function normalizarStatus(v: unknown): StatusProposta | null {
  return POR_CHAVE_STATUS.get(chaveTexto(v)) ?? null;
}

// ----------------------------------------------------------------------------------------------------------------------------------
// Datas (so' o dia: guardadas ao meio-dia UTC para o dia nao andar com o fuso)
// ----------------------------------------------------------------------------------------------------------------------------------

const DIA_MS = 86_400_000;

export function diaUtc(ano: number, mes: number, dia: number): Date | null {
  if (!Number.isInteger(ano) || !Number.isInteger(mes) || !Number.isInteger(dia)) return null;
  if (ano < 1990 || ano > 2100 || mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const d = new Date(Date.UTC(ano, mes - 1, dia, 12));
  return d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia ? d : null;
}

/** Aceita Date, numero de serie do Excel, "2026-01-06" e "06/01/2026". Qualquer outra coisa -> null. */
export function paraData(v: unknown): Date | null {
  if (v === null || v === undefined || v === "") return null;
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    return diaUtc(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  }
  if (typeof v === "number") {
    if (!Number.isFinite(v) || v < 20000 || v > 80000) return null;
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * DIA_MS);
    return diaUtc(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  const t = String(v).trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return diaUtc(Number(m[1]), Number(m[2]), Number(m[3]));
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})$/);
  if (m) {
    const a = Number(m[3]);
    return diaUtc(a < 100 ? 2000 + a : a, Number(m[2]), Number(m[1]));
  }
  return null;
}

/** "2026-01-06" (o que o campo de data da tela usa); vazio se nao houver data. */
export function dataIso(v: Date | string | null | undefined): string {
  if (!v) return "";
  const d = paraData(v);
  return d ? d.toISOString().slice(0, 10) : "";
}

/** O dia de hoje no Brasil (ao meio-dia UTC). */
export function hojeBr(agora: Date = new Date()): Date {
  const txt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
  return paraData(txt) ?? diaUtc(agora.getUTCFullYear(), agora.getUTCMonth() + 1, agora.getUTCDate()) ?? agora;
}

export type SituacaoVigencia = { situacao: "VIGENTE" | "FINALIZADO" | "SEM VIGÊNCIA"; dias: number | null; alerta: boolean };

/** Mesma regra da planilha: vigencia antes de hoje = FINALIZADO; senao VIGENTE, e alerta quando faltam 30 dias ou menos. */
export function situacaoVigencia(vigenciaFim: Date | string | null | undefined, hoje: Date, limiteAlerta = 30): SituacaoVigencia {
  const fim = paraData(vigenciaFim ?? null);
  const h = paraData(hoje);
  if (!fim || !h) return { situacao: "SEM VIGÊNCIA", dias: null, alerta: false };
  const dias = Math.round((fim.getTime() - h.getTime()) / DIA_MS);
  if (dias < 0) return { situacao: "FINALIZADO", dias: null, alerta: false };
  return { situacao: "VIGENTE", dias, alerta: dias <= limiteAlerta };
}

// ----------------------------------------------------------------------------------------------------------------------------------
// Numero e nome da proposta
// ----------------------------------------------------------------------------------------------------------------------------------

export function normalizarNumero(v: unknown): string {
  return String(v ?? "").replace(/\s+/g, " ").trim().toUpperCase();
}

/** "PR 096 2026", "PR 001/2016", "PR 17/2020", "PR 001/2016_AD01" -> sequencia e ano. */
export function partesDoNumero(numero: string): { sequencia: number | null; ano: number | null } {
  const m = normalizarNumero(numero).match(/^P[RT]\s*0*(\d{1,4})\s*[/ ]\s*(\d{4}|\d{2})(?!\d)/);
  if (!m) return { sequencia: null, ano: null };
  const a = Number(m[2]);
  return { sequencia: Number(m[1]), ano: a < 100 ? 2000 + a : a };
}

/** Aditivo no nome ou no numero: "... - AD 02", "... - AD03", "... - 3º AD", "PR 001/2016_AD01", "Termo aditivo". */
export function ehAditivo(texto: string | null | undefined): boolean {
  if (!texto) return false;
  return /(?:^|[^A-Za-z])AD\s?\d{1,2}(?!\d)|\d\s?[º°o]\s?AD\b|\bADITIVO\b/i.test(texto);
}

const ANO_MIN = 2000;
const ANO_MAX = 2100;

/**
 * Ano em que a proposta conta no indicador. Em regra e' o ano do numero ("PR 096 2026"), mas a planilha apura o ano pelo BLOCO de linhas
 * (nao pelo numero da proposta), entao:
 *  - numero sem ano plausivel (erro de digitacao, ex.: 2219): vale o ano da data de solicitacao ou o das linhas ao redor;
 *  - numero com 2 anos ou mais de diferenca da data de solicitacao: vale a data (o numero foi digitado errado);
 *  - aditivo: conta no ano em que foi pedido (data) ou, sem data, no ano das linhas ao redor; nao no do contrato original.
 * Devolve null quando nao ha nenhuma pista.
 */
export function anoDaProposta(e: { anoNumero: number | null; anoData: number | null; aditivo: boolean; anoVizinho: number | null }): number | null {
  const num = e.anoNumero !== null && e.anoNumero >= ANO_MIN && e.anoNumero <= ANO_MAX ? e.anoNumero : null;
  const data = e.anoData !== null && e.anoData >= ANO_MIN && e.anoData <= ANO_MAX ? e.anoData : null;
  if (e.aditivo) return data ?? e.anoVizinho ?? num;
  if (num === null) return data ?? e.anoVizinho;
  if (data !== null && Math.abs(data - num) >= 2) return data;
  return num;
}

/** "PR 007 2026 - CLIENTE - OBJETO" -> cliente e objeto. */
export function partesDoNome(nome: unknown): { cliente: string | null; objeto: string | null } {
  const t = String(nome ?? "").replace(/\s+/g, " ").trim();
  if (!t) return { cliente: null, objeto: null };
  const partes = t.split(" - ");
  if (partes.length < 2) return { cliente: null, objeto: null };
  return { cliente: textoCurto(partes[1], 200), objeto: textoCurto(partes.slice(2).join(" - "), 300) };
}

/** Proximo numero livre do ano: "PR 097 2026" depois de "PR 096 2026". */
export function proximoNumero(ano: number, existentes: ReadonlyArray<string>): string {
  let maior = 0;
  for (const n of existentes) {
    const p = partesDoNumero(n);
    if (p.ano === ano && p.sequencia !== null && p.sequencia > maior) maior = p.sequencia;
  }
  return `PR ${String(maior + 1).padStart(3, "0")} ${ano}`;
}

/** "AP/ PRISCILLA" e "AP" contam como AP; vazio vira "—". */
export function responsavelPrincipal(r: string | null | undefined): string {
  const p = String(r ?? "").split("/")[0].replace(/\s+/g, " ").trim().toUpperCase();
  return p || "—";
}

// ----------------------------------------------------------------------------------------------------------------------------------
// Validacao do que a tela envia
// ----------------------------------------------------------------------------------------------------------------------------------

export type DadosProposta = {
  numero: string;
  ano: number;
  sequencia: number | null;
  cliente: string | null;
  objeto: string | null;
  contato: string | null;
  referencia: string | null;
  responsavel: string | null;
  setor: Setor | null;
  valor: number | null;
  status: StatusProposta;
  dataSolicitacao: Date | null;
  dataEnvio: Date | null;
  dataStatus: Date | null;
  motivo: string | null;
  observacao: string | null;
};

function lerData(e: Record<string, unknown>, campo: string, rotulo: string, erros: string[]): Date | null {
  const v = e[campo];
  if (v === null || v === undefined || String(v).trim() === "") return null;
  const d = paraData(v);
  if (!d) erros.push(`A data de ${rotulo} é inválida.`);
  return d;
}

function lerSetor(v: unknown, erros: string[]): Setor | null {
  const t = chaveTexto(v);
  if (!t) return null;
  if (t === "AMB" || t === "CIV") return t;
  erros.push("O setor deve ser AMB (ambiental) ou CIV (civil).");
  return null;
}

export function validarProposta(e: Record<string, unknown>): ResultadoValidacao<DadosProposta> {
  const erros: string[] = [];
  const numero = normalizarNumero(e.numero);
  if (!numero) erros.push("Informe o número da proposta.");
  else if (numero.length > 40) erros.push("O número da proposta é muito longo.");
  const status = normalizarStatus(e.status);
  if (!status) erros.push("Escolha um status válido.");
  const setor = lerSetor(e.setor, erros);
  let valor: number | null = null;
  if (e.valor !== null && e.valor !== undefined && String(e.valor).trim() !== "") {
    valor = numeroBr(e.valor);
    if (valor === null || valor < 0) {
      erros.push("O valor é inválido (use um número maior ou igual a zero).");
      valor = null;
    }
  }
  const dataSolicitacao = lerData(e, "dataSolicitacao", "solicitação", erros);
  const dataEnvio = lerData(e, "dataEnvio", "envio", erros);
  const dataStatus = lerData(e, "dataStatus", "mudança de status", erros);
  if (dataSolicitacao && dataEnvio && dataEnvio.getTime() < dataSolicitacao.getTime()) erros.push("O envio não pode ser antes da solicitação.");
  if (erros.length) return { ok: false, erros };
  const partes = partesDoNumero(numero);
  const ano = anoDaProposta({ anoNumero: partes.ano, anoData: dataSolicitacao ? dataSolicitacao.getUTCFullYear() : null, aditivo: ehAditivo(numero), anoVizinho: null }) ?? hojeBr().getUTCFullYear();
  return {
    ok: true,
    dados: {
      numero,
      ano,
      sequencia: partes.sequencia,
      cliente: textoCurto(e.cliente, 200),
      objeto: textoCurto(e.objeto, 300),
      contato: textoCurto(e.contato, 200),
      referencia: textoLongo(e.referencia, 4000),
      responsavel: textoCurto(e.responsavel, 80),
      setor,
      valor,
      status: status as StatusProposta,
      dataSolicitacao,
      dataEnvio,
      dataStatus,
      motivo: textoCurto(e.motivo, 300),
      observacao: textoLongo(e.observacao, 4000),
    },
  };
}

export type DadosContrato = {
  identificacao: string;
  item: string;
  emissao: Date | null;
  vigenciaFim: Date | null;
  area: Setor | null;
  objeto: string | null;
  cliente: string | null;
  contrato: string | null;
  distribuicao: string | null;
  gerente: string | null;
  fisicoNaPasta: string | null;
  digitalNaPasta: string | null;
  artPrincipal: string | null;
  artEquipe: string | null;
  dataLimiteReajuste: Date | null;
  statusReajuste: string | null;
  controleAtualizacao: Date | null;
  observacao: string | null;
};

/** "sim" -> "Sim", "nao" -> "Não", "com pendencia" -> "Com pendência"; o resto vira null. */
export function respostaDoc(v: unknown): string | null {
  const k = chaveTexto(v);
  if (k === "SIM") return "Sim";
  if (k === "NAO") return "Não";
  if (k === "COM PENDENCIA") return "Com pendência";
  return null;
}

export function validarContrato(e: Record<string, unknown>): ResultadoValidacao<DadosContrato> {
  const erros: string[] = [];
  const identificacao = textoCurto(e.identificacao, 160);
  if (!identificacao) erros.push("Informe a identificação do documento.");
  const item = textoCurto(e.item, 80);
  if (!item) erros.push("Informe o item (contrato inicial, termo aditivo...).");
  const area = lerSetor(e.area, erros);
  const emissao = lerData(e, "emissao", "emissão", erros);
  const vigenciaFim = lerData(e, "vigenciaFim", "fim da vigência", erros);
  const dataLimiteReajuste = lerData(e, "dataLimiteReajuste", "limite do reajuste", erros);
  const controleAtualizacao = lerData(e, "controleAtualizacao", "controle de atualização", erros);
  if (emissao && vigenciaFim && vigenciaFim.getTime() < emissao.getTime()) erros.push("A vigência termina antes da emissão.");
  const doc = (campo: string, rotulo: string): string | null => {
    const v = e[campo];
    if (v === null || v === undefined || String(v).trim() === "") return null;
    const r = respostaDoc(v);
    if (!r) erros.push(`${rotulo}: escolha Sim, Não ou Com pendência.`);
    return r;
  };
  const fisicoNaPasta = doc("fisicoNaPasta", "Contrato físico na pasta");
  const digitalNaPasta = doc("digitalNaPasta", "Contrato digital na pasta");
  const artPrincipal = doc("artPrincipal", "ART principal");
  const artEquipe = doc("artEquipe", "ART da equipe");
  if (erros.length) return { ok: false, erros };
  return {
    ok: true,
    dados: {
      identificacao: identificacao as string,
      item: item as string,
      emissao,
      vigenciaFim,
      area,
      objeto: textoLongo(e.objeto, 2000),
      cliente: textoCurto(e.cliente, 200),
      contrato: textoCurto(e.contrato, 120),
      distribuicao: textoCurto(e.distribuicao, 120),
      gerente: textoCurto(e.gerente, 120),
      fisicoNaPasta,
      digitalNaPasta,
      artPrincipal,
      artEquipe,
      dataLimiteReajuste,
      statusReajuste: textoCurto(e.statusReajuste, 160),
      controleAtualizacao,
      observacao: textoLongo(e.observacao, 4000),
    },
  };
}

// ----------------------------------------------------------------------------------------------------------------------------------
// Historico: o que mudou entre duas versoes (vai para a auditoria)
// ----------------------------------------------------------------------------------------------------------------------------------

export type Mudanca = { campo: string; antes: string | null; depois: string | null };

/** Compara campo a campo. Nos campos longos so' registra que mudou (o texto nao vai para a auditoria). */
export function mudancasEntre(antes: Record<string, unknown>, depois: Record<string, unknown>, campos: ReadonlyArray<string>, longos: ReadonlyArray<string> = []): Mudanca[] {
  const txt = (v: unknown) => (v === null || v === undefined ? "" : String(v));
  const saida: Mudanca[] = [];
  for (const campo of campos) {
    if (txt(antes[campo]) === txt(depois[campo])) continue;
    saida.push(longos.includes(campo) ? { campo, antes: null, depois: null } : { campo, antes: txt(antes[campo]) || null, depois: txt(depois[campo]) || null });
  }
  return saida;
}
