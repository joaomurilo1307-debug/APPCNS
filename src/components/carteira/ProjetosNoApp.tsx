"use client";

// Aba Projetos no app: de um lado o que ainda precisa ir para o app de projetos (Levar ao app), do outro o andamento dos itens que ja estao ligados.
// O andamento e' lido do projeto na hora: aqui nada se digita, e a Carteira nunca altera um projeto que ja existe.
import Link from "next/link";
import { useMemo } from "react";
import { compararItens, dataBr, FILTROS, prazoEfetivo, type Contexto } from "@/lib/carteira/regras";
import { ROTULO_STATUS_PROJETO } from "@/lib/carteira/tipos";
import ProgressBar from "@/components/ProgressBar";
import SeloSaude from "@/components/projetos/SeloSaude";
import type { Ambiente } from "./ambiente";
import { AvatarMini, botao, botaoPrimario, Chip, COR_HORIZONTE, Secao, tempoRelativo, useLargo, Vazio } from "./ui";

function Indicador({ rotulo, valor, alerta }: { rotulo: string; valor: number; alerta?: boolean }) {
  return (
    <div className="min-w-0 rounded-lg bg-gray-50 px-1.5 py-1.5 text-center">
      <div className={`text-[15px] font-semibold tabular-nums ${alerta && valor > 0 ? "text-rose-700" : "text-gray-900"}`}>{valor}</div>
      <div className="truncate text-[11px] text-gray-500">{rotulo}</div>
    </div>
  );
}

function CartaoLigado({ c, amb }: { c: Contexto; amb: Ambiente }) {
  const { item, projeto } = c;
  const resp = item.responsavelId ? amb.pessoas.get(item.responsavelId) : undefined;
  const semAcesso = !projeto && !!item.projectId && amb.carga.restritos.includes(item.projectId);
  const prazo = prazoEfetivo(item, projeto);
  const cor = item.horizonte ? COR_HORIZONTE[item.horizonte].hex : "#9ca3af";
  return (
    <article className="flex flex-col rounded-2xl border border-gray-200 bg-white p-4 shadow-soft" style={{ borderTop: `3px solid ${cor}` }}>
      <div className="flex items-start justify-between gap-2">
        <button type="button" onClick={() => amb.abrir(item.id)} className="min-w-0 text-left">
          <span className="text-[11.5px] font-semibold tabular-nums text-gray-400">#{item.numero}</span>
          <span className="mt-0.5 block text-[14.5px] font-semibold leading-snug text-gray-900">{item.nome}</span>
        </button>
        {item.horizonte ? (
          <span className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-bold text-white" style={{ backgroundColor: cor }}>
            {item.horizonte}
          </span>
        ) : null}
      </div>

      {projeto ? (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <SeloSaude saude={projeto.saude} />
            <Chip tom="teal">{ROTULO_STATUS_PROJETO[projeto.status]}</Chip>
          </div>
          <ProgressBar percent={projeto.percentual} size="sm" />
          <div className="grid grid-cols-4 gap-1.5">
            <Indicador rotulo="Tarefas" valor={projeto.total} />
            <Indicador rotulo="Feitas" valor={projeto.feitas} />
            <Indicador rotulo="Atrasadas" valor={projeto.atrasadas} alerta />
            <Indicador rotulo="Bloqueadas" valor={projeto.bloqueadas} alerta />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-gray-600">
            <span>{prazo ? `Prazo ${dataBr(prazo)}` : "Sem prazo"}</span>
            {projeto.equipe ? <span className="truncate">Equipe: {projeto.equipe}</span> : null}
          </div>
          {projeto.ultimaAtualizacao ? (
            <p className="line-clamp-3 rounded-lg bg-gray-50 px-3 py-2 text-[12.5px] leading-snug text-gray-700">
              <span className="font-medium">{projeto.ultimaAtualizacao.autor ?? "Alguém"}</span> · {tempoRelativo(projeto.ultimaAtualizacao.em)}: {projeto.ultimaAtualizacao.texto}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-[12.5px] text-gray-600">{semAcesso ? "Projeto ligado, mas particular: você não tem acesso ao andamento dele." : "Projeto ligado. O andamento não está disponível agora."}</p>
      )}

      <div className="mt-4 flex flex-1 items-end justify-between gap-2 border-t border-gray-100 pt-3">
        <span className="flex min-w-0 items-center gap-1.5 text-[12.5px] text-gray-600">
          <AvatarMini pessoa={resp} tamanho={20} />
          <span className="truncate">{resp ? resp.nome : "Sem responsável"}</span>
        </span>
        {projeto ? (
          <Link href={`/projetos/${projeto.id}`} className={`${botao} !px-2.5 !py-1 !text-[12px]`}>
            Abrir no app
          </Link>
        ) : null}
      </div>
    </article>
  );
}

function LinhaParaLevar({ c, amb, largo }: { c: Contexto; amb: Ambiente; largo: boolean }) {
  const { item } = c;
  const resp = item.responsavelId ? amb.pessoas.get(item.responsavelId) : undefined;
  const prazo = prazoEfetivo(item, c.projeto);
  if (!largo) {
    // celular: nome inteiro na primeira linha, depois quem e quando, depois os botoes (lado a lado, grandes o bastante para o dedo)
    return (
      <li className="py-3">
        <div className="flex items-start gap-2">
          <span className="mt-0.5 w-8 shrink-0 text-[12px] font-semibold tabular-nums text-gray-400">#{item.numero}</span>
          <button type="button" onClick={() => amb.abrir(item.id)} className="min-w-0 flex-1 text-left">
            <span className="block text-[13.5px] font-medium leading-snug text-gray-900">{item.nome}</span>
            <span className="mt-0.5 block text-[12px] text-gray-500">{item.proximoPasso ? `Próximo passo: ${item.proximoPasso}` : "Sem próximo passo definido"}</span>
          </button>
          {item.horizonte ? (
            <span className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-bold text-white" style={{ backgroundColor: COR_HORIZONTE[item.horizonte].hex }}>
              {item.horizonte}
            </span>
          ) : null}
        </div>
        <div className="mt-2 flex items-center justify-between gap-3 pl-10 text-[12.5px] text-gray-600">
          <span className="flex min-w-0 items-center gap-1.5">
            <AvatarMini pessoa={resp} tamanho={20} />
            <span className="truncate">{resp ? resp.nome : "Sem responsável"}</span>
          </span>
          <span className="shrink-0 tabular-nums">{prazo ? dataBr(prazo) : "sem prazo"}</span>
        </div>
        {amb.editar ? (
          <div className="mt-2.5 flex gap-2 pl-10">
            <button type="button" className={`${botaoPrimario} flex-1`} onClick={() => amb.virarProjeto(item.id)}>
              Levar ao app
            </button>
            <button type="button" className={`${botao} flex-1`} onClick={() => amb.vincularProjeto(item.id)}>
              Já existe no app
            </button>
          </div>
        ) : null}
      </li>
    );
  }
  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <span className="w-9 text-[12px] font-semibold tabular-nums text-gray-400">#{item.numero}</span>
      <button type="button" onClick={() => amb.abrir(item.id)} className="min-w-0 flex-1 text-left">
        <span className="block truncate text-[13.5px] font-medium text-gray-900">{item.nome}</span>
        <span className="block truncate text-[12px] text-gray-500">{item.proximoPasso ? `Próximo passo: ${item.proximoPasso}` : "Sem próximo passo definido"}</span>
      </button>
      {item.horizonte ? (
        <span className="rounded px-1.5 py-0.5 text-[11px] font-bold text-white" style={{ backgroundColor: COR_HORIZONTE[item.horizonte].hex }}>
          {item.horizonte}
        </span>
      ) : null}
      <span className="flex w-36 items-center gap-1.5 text-[12.5px] text-gray-600">
        <AvatarMini pessoa={resp} tamanho={20} />
        <span className="truncate">{resp ? resp.nome : "Sem responsável"}</span>
      </span>
      <span className="w-24 text-[12.5px] tabular-nums text-gray-600">{prazo ? dataBr(prazo) : "sem prazo"}</span>
      {amb.editar ? (
        <span className="flex gap-1.5">
          <button type="button" className={botaoPrimario} onClick={() => amb.virarProjeto(item.id)}>
            Levar ao app
          </button>
          <button type="button" className={botao} onClick={() => amb.vincularProjeto(item.id)}>
            Já existe no app
          </button>
        </span>
      ) : null}
    </li>
  );
}

export default function ProjetosNoApp({ amb }: { amb: Ambiente }) {
  const largo = useLargo(768);
  const paraLevar = useMemo(() => {
    const f = FILTROS.find((x) => x.id === "levar");
    return f ? amb.ctx.filter(f.testa).sort((a, b) => compararItens(a.item, b.item)) : [];
  }, [amb.ctx]);
  const ligados = useMemo(
    () => amb.ctx.filter((c) => !!c.item.projectId).sort((a, b) => Number(a.estado.concluido) - Number(b.estado.concluido) || compararItens(a.item, b.item)),
    [amb.ctx],
  );

  return (
    <div className="space-y-5">
      <Secao
        titulo={
          <>
            Para levar ao app <span className="ml-1 font-normal tabular-nums text-gray-500">({paraLevar.length})</span>
          </>
        }
        acao={<span className="text-[12px] text-gray-500">Projetos ativos da carteira que ainda não estão no app de projetos</span>}
      >
        {paraLevar.length === 0 ? (
          <Vazio>Todos os projetos ativos já estão no app.</Vazio>
        ) : (
          <ul className="divide-y divide-gray-100">
            {paraLevar.map((c) => (
              <LinhaParaLevar key={c.item.id} c={c} amb={amb} largo={largo} />
            ))}
          </ul>
        )}
        <p className="mt-3 text-[12px] text-gray-500">“Levar ao app” cria um projeto novo (você escolhe o centro de custo). “Já existe no app” liga o item a um projeto que já existe, sem alterá-lo.</p>
      </Secao>

      <section aria-label="Itens ligados a projetos do app">
        <h2 className="mb-3 text-[14px] font-semibold text-gray-900">
          No app <span className="ml-1 font-normal tabular-nums text-gray-500">({ligados.length})</span>
        </h2>
        {ligados.length === 0 ? (
          <Vazio>Nenhum item ligado ainda. Ao levar um item ao app, o andamento do projeto aparece aqui sozinho.</Vazio>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {ligados.map((c) => (
              <CartaoLigado key={c.item.id} c={c} amb={amb} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
