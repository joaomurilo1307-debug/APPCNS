import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { randomUUID } from "crypto";
import Anthropic from "@anthropic-ai/sdk";
import { authOptions } from "@/lib/auth";
import { logAudit } from "@/lib/auditLog";
import { podeAcessarModulo } from "@/lib/acesso/servidor";
import { configurado, lerConfig } from "@/lib/assistente/config";
import { dbCotaPrisma, depsDaSessao } from "@/lib/assistente/ferramentas.servidor";
import { verificarCota } from "@/lib/assistente/cota";
import { normalizarMensagens } from "@/lib/assistente/entrada";
import { conversar, type EventoDaConversa } from "@/lib/assistente/laco";
import { montarSistema } from "@/lib/assistente/prompt";

// Assistente CNS1 dentro do app (fase 1). So' leitura. Modulo restrito "assistente", liberado pessoa a pessoa (Usuarios > Acesso).
// GET  = estado para a tela (configurado? quantas perguntas restam hoje?). Nunca devolve chave nem modelo.
// POST = uma pergunta; a resposta vem em NDJSON (uma linha JSON por evento: texto, consultando, ferramenta, fim, erro).
// A chave (ANTHROPIC_API_KEY) e o modelo (ASSISTENTE_MODELO) ficam so' no servidor. Sem eles, ou com ASSISTENTE_LIGADO diferente de "1": "assistente nao configurado".
// Se a pessoa fecha a aba, o stream e' cancelado e a chamada a API e as leituras internas sao abortadas (para de gastar).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function entrada() {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user?.id) return { erro: NextResponse.json({ error: "Não autenticado" }, { status: 401 }) } as const;
  if (!(await podeAcessarModulo(user, "assistente"))) return { erro: NextResponse.json({ error: "Sem permissão para este módulo" }, { status: 403 }) } as const;
  return { user: { id: String(user.id), role: String(user.role) } } as const;
}

export async function GET() {
  const e = await entrada();
  if ("erro" in e) return e.erro;
  const cfg = lerConfig(process.env);
  if (!configurado(cfg)) return NextResponse.json({ configurado: false });
  const cota = await verificarCota(dbCotaPrisma(), e.user.id, cfg, new Date());
  return NextResponse.json({ configurado: true, restantesHoje: cota.ok ? cota.restantesHoje : 0, limiteDia: cfg.limiteDia });
}

export async function POST(req: Request) {
  const e = await entrada();
  if ("erro" in e) return e.erro;
  const cfg = lerConfig(process.env);
  if (!configurado(cfg)) return NextResponse.json({ codigo: "nao_configurado", error: "Assistente não configurado." }, { status: 503 });

  const lido = normalizarMensagens(await req.json().catch(() => null));
  if (!lido.ok) return NextResponse.json({ error: lido.erro }, { status: 400 });
  const mensagens = lido.mensagens;

  const cota = await verificarCota(dbCotaPrisma(), e.user.id, cfg, new Date());
  if (!cota.ok) {
    await logAudit({ userId: e.user.id, action: "assistente.cota", entityType: "Assistente", metadata: { motivo: cota.motivo } });
    return NextResponse.json({ codigo: "cota", error: cota.mensagem }, { status: 429 });
  }

  const conversaId = randomUUID();
  await logAudit({ userId: e.user.id, action: "assistente.pergunta", entityType: "Assistente", entityId: conversaId, metadata: { modelo: cfg.modelo, pergunta: mensagens[mensagens.length - 1].content.slice(0, 500), mensagensNoHistorico: mensagens.length } });

  const parar = new AbortController();
  const deps = await depsDaSessao(req, e.user, cfg, parar.signal);
  const cliente = new Anthropic({ apiKey: cfg.chave!, maxRetries: 2, timeout: 180_000 });
  const enc = new TextEncoder();

  const corpo = new ReadableStream({
    async start(controller) {
      const emitir = (ev: EventoDaConversa) => { try { controller.enqueue(enc.encode(JSON.stringify(ev) + "\n")); } catch { /* cliente saiu */ } };
      try {
        const uso = await conversar({
          cliente: cliente as any,
          config: cfg,
          sistema: montarSistema(),
          historico: mensagens,
          deps,
          emitir,
          signal: parar.signal,
          auditar: (acao, dados) => logAudit({ userId: e.user.id, action: acao, entityType: "Assistente", entityId: conversaId, metadata: dados }),
        });
        await logAudit({ userId: e.user.id, action: "assistente.resposta", entityType: "Assistente", entityId: conversaId, metadata: { modelo: cfg.modelo, cancelada: parar.signal.aborted, ...uso } });
      } catch {
        emitir({ t: "erro", codigo: "desconhecido", mensagem: "Algo deu errado ao responder. Tente de novo; se repetir, avise o time de Sistemas." });
      } finally {
        try { controller.close(); } catch { /* ja fechado */ }
      }
    },
    cancel() {
      // a pessoa fechou a aba ou saiu da tela: aborta a chamada a API e as leituras internas
      parar.abort();
    },
  });
  return new Response(corpo, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
