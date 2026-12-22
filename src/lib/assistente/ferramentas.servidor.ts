// Liga as ferramentas ao app REAL: quem a pessoa e' vem da sessao (next-auth); as leituras sao as ROTAS do proprio app, chamadas com o cookie dela.
// Assim valem exatamente as mesmas protecoes das telas (escopo de centros, filtros, modulos). O modelo nunca informa usuario, papel nem acesso.
// Rotas reutilizadas (todas GET): /api/resultado-operacional, /api/custos-conta, /api/medicao, /api/comercial.
// NAO reutilizadas de proposito: /api/contratos (cria fichas de contrato ao ser lido) e qualquer rota de custo de pessoal, PJ ou timesheet.
// Plano B se o servidor nao conseguir chamar o proprio endereco interno: ASSISTENTE_URL_INTERNA (ex.: o dominio publico do app).
import { prisma } from "@/lib/prisma";
import { modulosDoUsuario } from "@/lib/acesso/servidor";
import { hojeBR } from "@/lib/financeiro/alertas";
import type { ConfigAssistente } from "./config";
import type { Deps, RotaId } from "./ferramentas";
import type { DbCota } from "./cota";

const ROTAS: Record<RotaId, string> = {
  resultado: "/api/resultado-operacional",
  custos: "/api/custos-conta",
  medicao: "/api/medicao",
  comercial: "/api/comercial",
};

const TEMPO_MAXIMO_MS = 45_000;

export async function depsDaSessao(req: Request, usuario: { id: string; role: string }, cfg: ConfigAssistente, signal?: AbortSignal): Promise<Deps> {
  const modulos = new Set<string>(await modulosDoUsuario(usuario));
  const cookie = req.headers.get("cookie") ?? "";
  return {
    modulos,
    hoje: () => hojeBR(),
    chamar: async (rota, query) => {
      const qs = query && Object.keys(query).length ? "?" + new URLSearchParams(query).toString() : "";
      // cancela se a pessoa fechou a aba (signal) ou se passou do tempo
      const ctl = new AbortController();
      const cancelar = () => ctl.abort();
      if (signal?.aborted) ctl.abort();
      signal?.addEventListener("abort", cancelar, { once: true });
      const relogio = setTimeout(cancelar, TEMPO_MAXIMO_MS);
      try {
        const r = await fetch(cfg.urlInterna + ROTAS[rota] + qs, { method: "GET", headers: { cookie }, cache: "no-store", signal: ctl.signal });
        let corpo: any = null;
        if (r.ok) { try { corpo = await r.json(); } catch { corpo = null; } }
        return { status: r.status, corpo };
      } finally {
        clearTimeout(relogio);
        signal?.removeEventListener("abort", cancelar);
      }
    },
  };
}

export function dbCotaPrisma(): DbCota {
  return {
    perguntasDesde: (userId, desde) => prisma.auditLog.count({ where: { userId, action: "assistente.pergunta", createdAt: { gte: desde } } }),
    perguntasDoMesDesde: (desde) => prisma.auditLog.count({ where: { action: "assistente.pergunta", createdAt: { gte: desde } } }),
  };
}