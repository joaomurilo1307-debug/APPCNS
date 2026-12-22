import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";

// Ponte com o Painel do Nucleo de Inovacao (Artifact do claude.ai). O painel decide o que entra e em que ordem; o app executa.
// Sistema externo, sem sessao: protegido so' por chave compartilhada no cabecalho `x-inovacao-key` (mesmo padrao do /api/inventario/submeter).
// Sem INOVACAO_API_KEY no servidor, as rotas ficam DESLIGADAS (401). Nada aqui apaga projeto, mexe em tarefa existente ou amplia acesso.
// Tudo que e' dado da empresa (centro de custo, equipe, nucleo, e-mail do responsavel) vem de variavel de ambiente: o repositorio e' publico.

export type ConfigInovacao = { chave: string; codccu: string; teamId: string; nucleoId: string | null; ownerEmail: string };

export function lerConfig(env: Record<string, string | undefined>): { ok: true; config: ConfigInovacao } | { ok: false; faltando: string[] } {
  const obrig = ["INOVACAO_API_KEY", "INOVACAO_CODCCU", "INOVACAO_TEAM_ID", "INOVACAO_OWNER_EMAIL"];
  const faltando = obrig.filter((k) => !env[k]?.trim());
  if (faltando.length) return { ok: false, faltando };
  return {
    ok: true,
    config: {
      chave: env.INOVACAO_API_KEY!.trim(),
      codccu: env.INOVACAO_CODCCU!.trim(),
      teamId: env.INOVACAO_TEAM_ID!.trim(),
      nucleoId: env.INOVACAO_NUCLEO_ID?.trim() || null,
      ownerEmail: env.INOVACAO_OWNER_EMAIL!.trim(),
    },
  };
}

// Comparacao em tempo constante (hash dos dois lados para igualar o tamanho). Sem chave esperada, ninguem entra.
export function chaveValida(recebida: string | null | undefined, esperada: string | null | undefined): boolean {
  const e = (esperada ?? "").trim();
  if (!e || !recebida) return false;
  const a = createHash("sha256").update(recebida).digest();
  const b = createHash("sha256").update(e).digest();
  return timingSafeEqual(a, b);
}

export type Autorizacao = { ok: true; config: ConfigInovacao } | { ok: false; status: number; erro: string };

export function autorizar(chaveRecebida: string | null, env: Record<string, string | undefined>): Autorizacao {
  if (!chaveValida(chaveRecebida, env.INOVACAO_API_KEY)) return { ok: false, status: 401, erro: "nao autorizado" };
  const cfg = lerConfig(env);
  if (!cfg.ok) return { ok: false, status: 503, erro: "configuracao incompleta no servidor: " + cfg.faltando.join(", ") };
  return { ok: true, config: cfg.config };
}

export const ORIGEM_RE = /^inovacao:[A-Za-z0-9_-]{1,40}$/;
const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;

// "AAAA-MM-DD" -> Date ao meio-dia UTC (nao muda de dia em nenhum fuso). Data impossivel (30/02) devolve null.
export function parseData(s: string | null | undefined): Date | null {
  if (!s || !DATA_RE.test(s)) return null;
  const d = new Date(`${s}T12:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return null;
  return d;
}

const dataOpc = z.string().refine((s) => parseData(s) !== null, "data invalida (use AAAA-MM-DD)");

export const criarSchema = z.object({
  origem: z.string().regex(ORIGEM_RE, "origem invalida (use inovacao:<id>)"),
  nome: z.string().trim().min(2).max(150),
  descricao: z.string().max(5000).optional(),
  horizonte: z.enum(["H1", "H2", "H3"]).nullable().optional(),
  status: z.enum(["PLANEJADO", "EM_ANDAMENTO", "PAUSADO", "CONCLUIDO"]).optional(),
  prazo: dataOpc.nullable().optional(),
  responsavelEmail: z.string().email().nullable().optional(),
  primeiraTarefa: z.object({ titulo: z.string().trim().min(2).max(200), data: dataOpc.nullable().optional() }).nullable().optional(),
});

export const ajustarSchema = z
  .object({ horizonte: z.enum(["H1", "H2", "H3"]).nullable().optional(), standby: z.boolean().optional() })
  .refine((v) => v.horizonte !== undefined || v.standby !== undefined, "informe horizonte ou standby");

export type TarefaResumo = { status: string; dueDate: Date | null };

export function resumirTarefas(tarefas: TarefaResumo[], hoje: Date) {
  const total = tarefas.length;
  const feitas = tarefas.filter((t) => t.status === "FEITO").length;
  const fazendo = tarefas.filter((t) => t.status === "FAZENDO").length;
  const bloqueadas = tarefas.filter((t) => t.status === "BLOQUEADO").length;
  const atrasadas = tarefas.filter((t) => t.status !== "FEITO" && t.dueDate && t.dueDate.getTime() < hoje.getTime()).length;
  return { total, feitas, fazendo, bloqueadas, atrasadas, percentual: total ? Math.round((feitas / total) * 100) : 0 };
}

// Ao tirar do stand by: volta para EM_ANDAMENTO se alguma tarefa ja' saiu do "a fazer"; senao, PLANEJADO.
export function statusAoRetomar(temTarefaIniciada: boolean): "EM_ANDAMENTO" | "PLANEJADO" {
  return temTarefaIniciada ? "EM_ANDAMENTO" : "PLANEJADO";
}

export const dataCurta = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
