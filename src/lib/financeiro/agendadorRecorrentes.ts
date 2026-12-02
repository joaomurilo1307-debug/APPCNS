// Agendador da busca de documentos das despesas recorrentes (Fase 2): uma vez por dia util (seg-sex), a partir das 8h de
// Sao Paulo, procura o documento de cada mes previsto e manda os avisos. So' em producao (src/instrumentation-node.ts);
// DESPESAS_AUTO=0 desliga. Na tela, o botao "Buscar documentos agora" faz o mesmo a qualquer hora.

import { relogioSaoPaulo } from "@/lib/custos/agendador";
import { hojeBR } from "./alertas";
import { verificarDocumentos } from "./documentosRecorrentes";

const HORA = 8;
let ultimoDia = "";
let rodando = false;

/** PURA: hora de rodar? Dia util, depois das 8h, e ainda nao rodou hoje. */
export function devoVerificar(diaSemana: number, hora: number, hoje: string, ultimo: string): boolean {
  return diaSemana >= 1 && diaSemana <= 5 && hora >= HORA && hoje !== ultimo;
}

async function tick() {
  const { diaSemana, hora } = relogioSaoPaulo(new Date());
  const hoje = hojeBR();
  if (rodando || !devoVerificar(diaSemana, hora, hoje, ultimoDia)) return;
  rodando = true;
  try {
    const r = await verificarDocumentos(hoje);
    ultimoDia = hoje; // so' marca o dia se rodou; falha tenta de novo na proxima hora
    console.log("[despesas-recorrentes] busca de documentos:", JSON.stringify(r));
  } catch (e) {
    console.error("[despesas-recorrentes] busca de documentos falhou:", (e as Error).message);
  } finally {
    rodando = false;
  }
}

export function iniciarAgendadorRecorrentes() {
  const g = globalThis as unknown as { __agendadorRecorrentes?: ReturnType<typeof setInterval> };
  if (g.__agendadorRecorrentes) return;
  g.__agendadorRecorrentes = setInterval(tick, 60 * 60_000);
  g.__agendadorRecorrentes.unref?.();
}
