"use client";

// Aba Hoje: o retrato do portfolio e o que pede acao agora. Cada numero abre a aba Acoes ja filtrada.
import { useMemo } from "react";
import { diasEntre, diaMes, prazoEfetivo, type FiltroId } from "@/lib/carteira/regras";
import { HORIZONTES, type RegistroCarteira } from "@/lib/carteira/tipos";
import type { Ambiente } from "./ambiente";
import { Chip, COR_HORIZONTE, MESES_CURTOS, Secao, Vazio, tempoRelativo } from "./ui";

type TomPendencia = "vermelho" | "ambar" | "azul" | "cinza";
const PENDENCIAS: ReadonlyArray<{ id: FiltroId; rotulo: string; texto: string; tom: TomPendencia }> = [
  { id: "atrasados", rotulo: "Atrasados", texto: "Passaram do prazo ou foram marcados como atrasados.", tom: "vermelho" },
  { id: "passo", rotulo: "Passo atrasado", texto: "O próximo passo tem uma data que já passou.", tom: "vermelho" },
  { id: "bloqueados", rotulo: "Bloqueados", texto: "Dependem de algo para andar.", tom: "vermelho" },
  { id: "duvida", rotulo: "Em dúvida", texto: "Classificar em H1, H2 ou H3, ou arquivar.", tom: "ambar" },
  { id: "triagem", rotulo: "Sem horizonte", texto: "Decidir onde entram na pirâmide.", tom: "ambar" },
  { id: "semResponsavel", rotulo: "Sem responsável", texto: "Ativos que ninguém assumiu.", tom: "ambar" },
  { id: "semPrazo", rotulo: "Sem prazo", texto: "Ativos sem prazo definido.", tom: "azul" },
  { id: "semProximoPasso", rotulo: "Sem próximo passo", texto: "Ativos sem o que vem agora.", tom: "azul" },
  { id: "levar", rotulo: "Para levar ao app", texto: "Projetos ativos que ainda não estão no app de projetos.", tom: "cinza" },
];
const PONTO: Record<TomPendencia, string> = { vermelho: "bg-rose-500", ambar: "bg-amber-500", azul: "bg-blue-500", cinza: "bg-gray-400" };
const NUMERO: Record<TomPendencia, string> = { vermelho: "bg-rose-50 text-rose-700", ambar: "bg-amber-50 text-amber-800", azul: "bg-blue-50 text-blue-700", cinza: "bg-gray-100 text-gray-700" };

function Frase({ r }: { r: RegistroCarteira }) {
  const quem = r.autor ?? "Alguém";
  const item = r.itemNumero != null ? `#${r.itemNumero} ${r.itemNome ?? ""}`.trim() : r.itemNome ?? "um item";
  if (r.campo === "nota")
    return (
      <>
        <b>{quem}</b> atualizou <b>{item}</b>: {r.para}
      </>
    );
  if (r.campo === "criado")
    return (
      <>
        <b>{quem}</b> criou <b>{item}</b>
      </>
    );
  if (r.campo === "projeto")
    return (
      <>
        <b>{quem}</b> em <b>{item}</b>: {r.para}
      </>
    );
  return (
    <>
      <b>{quem}</b> em <b>{item}</b> · {r.campo}: {r.de ?? "vazio"} → {r.para ?? "vazio"}
    </>
  );
}

export default function Hoje({ amb }: { amb: Ambiente }) {
  const { cont, ctx, hoje, carga, irParaAcoes, abrir } = amb;

  // "em andamento" entre os ativos (o total geral de em andamento inclui itens ainda sem horizonte ou em duvida, que nao entram em "Ativos")
  const ativosEmAndamento = ctx.filter((c) => c.ativo && (c.estado.etapa === "EM_ANDAMENTO" || c.estado.etapa === "EM_FINALIZACAO")).length;
  const kpis: Array<{ rotulo: string; valor: number; sub: string; filtro: FiltroId | null; alerta?: boolean }> = [
    { rotulo: "Ativos", valor: cont.ativos, sub: `${ativosEmAndamento} em andamento`, filtro: "todos" },
    { rotulo: "Entregues", valor: cont.concluidos, sub: cont.total ? `${Math.round((100 * cont.concluidos) / cont.total)}% da carteira` : "—", filtro: null },
    { rotulo: "Stand by", valor: cont.standby, sub: "fora do foco", filtro: "standby" },
    { rotulo: "Atrasados", valor: cont.atrasados, sub: cont.atrasados ? "passaram do prazo" : "nenhum", filtro: "atrasados", alerta: cont.atrasados > 0 },
    { rotulo: "Em dúvida", valor: cont.duvida, sub: "a classificar", filtro: "duvida" },
    { rotulo: "Sem horizonte", valor: cont.triagem, sub: "na triagem", filtro: "triagem" },
  ];

  const porHorizonte = useMemo(
    () =>
      HORIZONTES.map((h) => {
        const itens = ctx.filter((c) => c.item.horizonte === h);
        const concluidos = itens.filter((c) => c.estado.concluido).length;
        const parados = itens.filter((c) => c.estado.standby && !c.estado.concluido).length;
        const ativos = itens.length - concluidos - parados;
        return { h, total: itens.length, concluidos, parados, ativos };
      }),
    [ctx],
  );

  const proximas = useMemo(() => {
    const linhas: Array<{ id: string; data: string; texto: string; item: string; vencida: boolean }> = [];
    for (const c of ctx) {
      if (c.estado.concluido || c.estado.standby || c.item.duvida) continue;
      const nome = `#${c.item.numero} ${c.item.nome}`;
      const passo = c.item.proximoPassoData;
      const prazo = prazoEfetivo(c.item, c.projeto);
      if (passo) linhas.push({ id: c.item.id, data: passo, texto: c.item.proximoPasso ?? "Próximo passo", item: nome, vencida: passo < hoje });
      else if (prazo) linhas.push({ id: c.item.id, data: prazo, texto: "Prazo do projeto", item: nome, vencida: prazo < hoje });
    }
    return linhas
      .filter((l) => l.vencida || diasEntre(hoje, l.data) <= 45)
      .sort((a, b) => a.data.localeCompare(b.data))
      .slice(0, 8);
  }, [ctx, hoje]);

  const pendentes = PENDENCIAS.map((p) => ({ ...p, n: cont.filtros[p.id] })).filter((p) => p.n > 0);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {kpis.map((k) => {
          const corpo = (
            <>
              <div className={`text-3xl font-semibold tabular-nums ${k.alerta ? "text-rose-700" : "text-gray-900"}`}>{k.valor}</div>
              <div className="mt-0.5 text-[13px] font-medium text-gray-700">{k.rotulo}</div>
              <div className="text-[12px] text-gray-500">{k.sub}</div>
            </>
          );
          const base = "rounded-2xl border border-gray-200 bg-white p-4 text-left shadow-soft";
          return k.filtro ? (
            <button key={k.rotulo} type="button" onClick={() => irParaAcoes(k.filtro as FiltroId)} className={`${base} transition hover:shadow-elevated`}>
              {corpo}
            </button>
          ) : (
            <div key={k.rotulo} className={base}>
              {corpo}
            </div>
          );
        })}
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Secao titulo="Precisa de você">
            {pendentes.length === 0 ? (
              <Vazio>Nada pendente: os itens ativos têm responsável, prazo e próximo passo.</Vazio>
            ) : (
              <ul className="divide-y divide-gray-100">
                {pendentes.map((p) => (
                  <li key={p.id}>
                    <button type="button" onClick={() => irParaAcoes(p.id)} className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-gray-50">
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${PONTO[p.tom]}`} aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13.5px] font-medium text-gray-900">{p.rotulo}</span>
                        <span className="block truncate text-[12px] text-gray-500">{p.texto}</span>
                      </span>
                      <span className={`rounded-full px-2.5 py-0.5 text-[13px] font-semibold tabular-nums ${NUMERO[p.tom]}`}>{p.n}</span>
                      <span className="text-gray-400" aria-hidden="true">
                        ›
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Secao>

          <Secao titulo="Próximas datas" acao={<span className="text-[12px] text-gray-500">próximos 45 dias e o que já passou</span>}>
            {proximas.length === 0 ? (
              <Vazio>Nenhuma data de próximo passo ou de prazo nos próximos 45 dias.</Vazio>
            ) : (
              <ul className="space-y-1.5">
                {proximas.map((l) => {
                  const mes = Number(l.data.slice(5, 7)) - 1;
                  return (
                    <li key={l.id}>
                      <button type="button" onClick={() => abrir(l.id)} className="flex w-full items-center gap-3 rounded-lg px-1 py-1.5 text-left hover:bg-gray-50">
                        <span className={`flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg text-center leading-none ${l.vencida ? "bg-rose-50 text-rose-700" : "bg-[#e6f7f6] text-[#006a62]"}`}>
                          <span className="text-[15px] font-semibold tabular-nums">{l.data.slice(8, 10)}</span>
                          <span className="mt-0.5 text-[10px] uppercase">{MESES_CURTOS[mes] ?? ""}</span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13.5px] font-medium text-gray-900">{l.texto}</span>
                          <span className="block truncate text-[12px] text-gray-500">{l.item}</span>
                        </span>
                        {l.vencida ? <Chip tom="vermelho">atrasado</Chip> : <span className="text-[12px] text-gray-500">{diaMes(l.data)}</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Secao>
        </div>

        <div className="space-y-5">
          <Secao titulo="Horizontes">
            <ul className="space-y-4">
              {porHorizonte.map((x) => {
                const cor = COR_HORIZONTE[x.h];
                const pct = (n: number) => (x.total ? `${(100 * n) / x.total}%` : "0%");
                return (
                  <li key={x.h}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[13.5px] font-semibold text-gray-900">
                        <span className="mr-1.5 inline-block rounded px-1.5 py-0.5 text-[11px] font-bold text-white" style={{ backgroundColor: cor.hex }}>
                          {x.h}
                        </span>
                        {cor.titulo}
                      </span>
                      <span className="text-[12px] text-gray-500">{x.total} {x.total === 1 ? "item" : "itens"}</span>
                    </div>
                    <div className="mt-1.5 flex h-2.5 overflow-hidden rounded-full bg-gray-100" role="img" aria-label={`${cor.titulo}: ${x.concluidos} entregues, ${x.ativos} ativos, ${x.parados} em stand by`}>
                      <span style={{ width: pct(x.concluidos), backgroundColor: cor.hex }} />
                      <span style={{ width: pct(x.ativos), backgroundColor: cor.hex, opacity: 0.4 }} />
                      <span className="bg-gray-300" style={{ width: pct(x.parados) }} />
                    </div>
                    <div className="mt-1 text-[12px] text-gray-500">
                      {x.concluidos} entregues · {x.ativos} ativos · {x.parados} em stand by
                    </div>
                  </li>
                );
              })}
            </ul>
          </Secao>

          <Secao titulo="Atividade recente">
            {carga.atividade.length === 0 ? (
              <Vazio>As mudanças e as atualizações da semana aparecem aqui.</Vazio>
            ) : (
              <ul className="space-y-3">
                {carga.atividade.slice(0, 10).map((r) => (
                  <li key={r.id} className="text-[12.5px] leading-snug text-gray-700">
                    <span className="line-clamp-3">
                      <Frase r={r} />
                    </span>
                    <span className="text-[11px] text-gray-400">{tempoRelativo(r.em)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Secao>
        </div>
      </div>
    </div>
  );
}
