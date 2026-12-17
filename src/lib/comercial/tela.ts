// Comercial: do registro do banco para o que a tela recebe (e o caminho de volta no PATCH). Sem regra de negocio: so' conversao.

import type { ComercialContrato, ComercialProposta } from "@prisma/client";
import { dataIso, textoLongo, type Mudanca } from "./regras";
import type { ContratoTela, PropostaLeve } from "./tipos";

/** O que a lista traz (sem os textos longos: esses so' vem ao abrir a proposta). */
export const SELECAO_LEVE = {
  id: true,
  numero: true,
  ano: true,
  cliente: true,
  objeto: true,
  contato: true,
  responsavel: true,
  setor: true,
  valor: true,
  status: true,
  dataSolicitacao: true,
  dataEnvio: true,
  dataStatus: true,
  motivo: true,
  origem: true,
  atualizadoEm: true,
} as const;

type LinhaLeve = Pick<ComercialProposta, keyof typeof SELECAO_LEVE>;

export function propostaLeve(p: LinhaLeve): PropostaLeve {
  return {
    id: p.id,
    numero: p.numero,
    ano: p.ano,
    cliente: p.cliente,
    objeto: p.objeto,
    contato: p.contato,
    responsavel: p.responsavel,
    setor: p.setor,
    valor: p.valor,
    status: p.status,
    dataSolicitacao: dataIso(p.dataSolicitacao) || null,
    dataEnvio: dataIso(p.dataEnvio) || null,
    dataStatus: dataIso(p.dataStatus) || null,
    motivo: p.motivo,
    origem: p.origem,
    atualizadoEm: p.atualizadoEm.toISOString(),
  };
}

export function contratoTela(c: ComercialContrato): ContratoTela {
  return {
    id: c.id,
    identificacao: c.identificacao,
    item: c.item,
    emissao: dataIso(c.emissao) || null,
    vigenciaFim: dataIso(c.vigenciaFim) || null,
    area: c.area,
    objeto: c.objeto,
    cliente: c.cliente,
    contrato: c.contrato,
    distribuicao: c.distribuicao,
    gerente: c.gerente,
    fisicoNaPasta: c.fisicoNaPasta,
    digitalNaPasta: c.digitalNaPasta,
    artPrincipal: c.artPrincipal,
    artEquipe: c.artEquipe,
    dataLimiteReajuste: dataIso(c.dataLimiteReajuste) || null,
    statusReajuste: c.statusReajuste,
    controleAtualizacao: dataIso(c.controleAtualizacao) || null,
    observacao: c.observacao,
    origem: c.origem,
    atualizadoEm: c.atualizadoEm.toISOString(),
  };
}

export const CAMPOS_PROPOSTA = ["numero", "cliente", "objeto", "contato", "referencia", "responsavel", "setor", "valor", "status", "dataSolicitacao", "dataEnvio", "dataStatus", "motivo", "observacao"] as const;
export const LONGOS_PROPOSTA = ["referencia", "observacao"] as const;
export const CAMPOS_CONTRATO = ["identificacao", "item", "emissao", "vigenciaFim", "area", "objeto", "cliente", "contrato", "distribuicao", "gerente", "fisicoNaPasta", "digitalNaPasta", "artPrincipal", "artEquipe", "dataLimiteReajuste", "statusReajuste", "controleAtualizacao", "observacao"] as const;
export const LONGOS_CONTRATO = ["objeto", "observacao"] as const;

/** So' os campos conhecidos que vieram no corpo (o resto e' descartado). */
export function apenasCampos(corpo: unknown, campos: ReadonlyArray<string>): Record<string, unknown> {
  const saida: Record<string, unknown> = {};
  if (!corpo || typeof corpo !== "object") return saida;
  for (const c of campos) if (Object.prototype.hasOwnProperty.call(corpo, c)) saida[c] = (corpo as Record<string, unknown>)[c];
  return saida;
}

/** A proposta do banco no formato que o validador entende (datas em AAAA-MM-DD, valor como numero). */
export function propostaParaEntrada(p: ComercialProposta): Record<string, unknown> {
  return {
    numero: p.numero,
    cliente: p.cliente,
    objeto: p.objeto,
    contato: p.contato,
    referencia: p.referencia,
    responsavel: p.responsavel,
    setor: p.setor,
    valor: p.valor,
    status: p.status,
    dataSolicitacao: dataIso(p.dataSolicitacao),
    dataEnvio: dataIso(p.dataEnvio),
    dataStatus: dataIso(p.dataStatus),
    motivo: p.motivo,
    observacao: p.observacao,
  };
}

export function contratoParaEntrada(c: ComercialContrato): Record<string, unknown> {
  return {
    identificacao: c.identificacao,
    item: c.item,
    emissao: dataIso(c.emissao),
    vigenciaFim: dataIso(c.vigenciaFim),
    area: c.area,
    objeto: c.objeto,
    cliente: c.cliente,
    contrato: c.contrato,
    distribuicao: c.distribuicao,
    gerente: c.gerente,
    fisicoNaPasta: c.fisicoNaPasta,
    digitalNaPasta: c.digitalNaPasta,
    artPrincipal: c.artPrincipal,
    artEquipe: c.artEquipe,
    dataLimiteReajuste: dataIso(c.dataLimiteReajuste),
    statusReajuste: c.statusReajuste,
    controleAtualizacao: dataIso(c.controleAtualizacao),
    observacao: c.observacao,
  };
}

/** O JSON gravado em notasMensais, so' com texto. */
export function lerNotas(json: unknown): Record<string, string> {
  const saida: Record<string, string> = {};
  if (!json || typeof json !== "object" || Array.isArray(json)) return saida;
  for (const [k, v] of Object.entries(json as Record<string, unknown>)) if (typeof v === "string" && v.trim()) saida[k] = v;
  return saida;
}

/** Nota do acompanhamento mensal enviada junto com a edicao: { mes: "2026-12" ou "antes", texto }. null = nao veio. */
export function lerNotaMes(v: unknown): { ok: true; mes: string; texto: string | null } | { ok: false; erro: string } | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== "object") return { ok: false, erro: "A nota do mês veio em formato inválido." };
  const o = v as Record<string, unknown>;
  const mes = String(o.mes ?? "");
  if (!/^(antes|\d{4}-(0[1-9]|1[0-2]))$/.test(mes)) return { ok: false, erro: "O mês da nota é inválido." };
  return { ok: true, mes, texto: textoLongo(o.texto, 4000) };
}

/** As mudancas gravadas na auditoria (metadata em JSON) de volta para a tela. */
export function lerMudancas(metadata: string | null): Mudanca[] {
  if (!metadata) return [];
  try {
    const j = JSON.parse(metadata) as { mudancas?: unknown };
    if (!Array.isArray(j.mudancas)) return [];
    return j.mudancas
      .filter((m): m is Record<string, unknown> => !!m && typeof m === "object")
      .map((m) => ({ campo: String(m.campo ?? ""), antes: m.antes === null || m.antes === undefined ? null : String(m.antes), depois: m.depois === null || m.depois === undefined ? null : String(m.depois) }))
      .filter((m) => m.campo);
  } catch {
    return [];
  }
}
