"use client";

// Aba Acoes: a tabela de trabalho. Cada linha se edita ali mesmo (horizonte, prioridade, responsavel, etapa, prazo, proximo passo e o que precisa);
// o funil no topo mostra o que esta pendente e cada numero filtra a tabela. No celular as linhas viram cartoes.
import Link from "next/link";
import { useMemo, useState } from "react";
import { chaveTexto, compararItens, dataBr, FILTROS, prazoEfetivo, type Contexto, type FiltroId } from "@/lib/carteira/regras";
import { ETAPAS, HORIZONTES, PRIORIDADES, ROTULO_ETAPA, ROTULO_PRIORIDADE, ROTULO_TIPO, TIPOS, type Etapa, type Horizonte, type ItemCarteira, type Prioridade, type TipoItem } from "@/lib/carteira/tipos";
import type { Ambiente } from "./ambiente";
import { botao, Campo, Chip, DataEditavel, entrada, SeletorPessoa, Selecao, TextoEditavel, useLargo, Vazio } from "./ui";

type Ordem = "horizonte" | "numero" | "prazo" | "prioridade";
type Especial = "concluidos" | "arquivados" | null;

const OPC_ETAPA: ReadonlyArray<{ valor: Etapa; rotulo: string }> = ETAPAS.map((e) => ({ valor: e, rotulo: ROTULO_ETAPA[e] }));
const OPC_HORIZONTE: ReadonlyArray<{ valor: Horizonte; rotulo: string }> = HORIZONTES.map((h) => ({ valor: h, rotulo: h }));
const OPC_PRIORIDADE: ReadonlyArray<{ valor: Prioridade; rotulo: string }> = PRIORIDADES.map((p) => ({ valor: p, rotulo: ROTULO_PRIORIDADE[p] }));
const ORDEM_H: Record<string, number> = { H1: 0, H2: 1, H3: 2 };
const CAMPO_BORDA = "!border-gray-200 !bg-white !py-1.5";

function comparar(o: Ordem, a: Contexto, b: Contexto): number {
  if (o === "numero") return a.item.numero - b.item.numero;
  if (o === "prazo") {
    const pa = prazoEfetivo(a.item, a.projeto) ?? "9999-99-99";
    const pb = prazoEfetivo(b.item, b.projeto) ?? "9999-99-99";
    return pa.localeCompare(pb) || a.item.numero - b.item.numero;
  }
  if (o === "prioridade") return compararItens(a.item, b.item);
  const ha = a.item.horizonte ? ORDEM_H[a.item.horizonte] : 3;
  const hb = b.item.horizonte ? ORDEM_H[b.item.horizonte] : 3;
  return ha - hb || compararItens(a.item, b.item);
}

function Estados({ c }: { c: Contexto }) {
  const { estado, item } = c;
  return (
    <>
      {item.tipo !== "PROJETO" ? <Chip tom="azul">{ROTULO_TIPO[item.tipo]}</Chip> : null}
      {item.tema ? <Chip>{item.tema}</Chip> : null}
      {estado.atrasado ? <Chip tom="vermelho">Atrasado</Chip> : null}
      {estado.bloqueado ? <Chip tom="vermelho">Bloqueado</Chip> : null}
      {estado.emRisco && !estado.atrasado ? <Chip tom="ambar">Em risco</Chip> : null}
      {estado.standby ? <Chip>Stand by</Chip> : null}
      {estado.concluido ? <Chip tom="verde">Concluído</Chip> : null}
    </>
  );
}

function Duvida({ c, amb }: { c: Contexto; amb: Ambiente }) {
  if (!c.item.duvida || !amb.editar) return null;
  const id = c.item.id;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1">
      <span className="text-[11px] font-medium text-amber-800">Em dúvida, decidir:</span>
      {HORIZONTES.map((h) => (
        <button key={h} type="button" onClick={() => void amb.salvar(id, { horizonte: h })} className="rounded-md border border-gray-200 bg-white px-2 py-0.5 text-[11.5px] font-semibold text-gray-700 hover:border-brand">
          {h}
        </button>
      ))}
      <button
        type="button"
        onClick={() => {
          void amb.salvar(id, { arquivado: true }).then((ok) => {
            if (ok) amb.avisar("Item arquivado. Dá para restaurar no filtro Arquivados.");
          });
        }}
        className="rounded-md border border-gray-200 bg-white px-2 py-0.5 text-[11.5px] font-medium text-rose-700 hover:border-rose-300"
      >
        Arquivar
      </button>
    </div>
  );
}

function CelulaProjeto({ c, amb }: { c: Contexto; amb: Ambiente }) {
  const { item, projeto } = c;
  if (item.projectId && projeto) {
    return (
      <Link
        href={`/projetos/${projeto.id}`}
        title={`${projeto.nome} · ${projeto.saude.rotulo}`}
        className="inline-flex items-center gap-1 rounded-full bg-[#e6f7f6] px-2 py-0.5 text-[11.5px] font-medium text-[#006a62] hover:underline"
      >
        No app · {projeto.percentual}%
      </Link>
    );
  }
  if (item.projectId) {
    const semAcesso = amb.carga.restritos.includes(item.projectId);
    return <Chip titulo={semAcesso ? "O projeto é particular e você não tem acesso ao andamento." : "Projeto ligado"}>{semAcesso ? "No app · sem acesso" : "No app"}</Chip>;
  }
  if (!amb.editar || item.tipo !== "PROJETO") return <span className="text-gray-300">—</span>;
  return (
    <button type="button" className={`${botao} !px-2 !py-1 !text-[12px]`} onClick={() => amb.virarProjeto(item.id)}>
      Levar ao app
    </button>
  );
}

function EtapaCampo({ c, amb, className }: { c: Contexto; amb: Ambiente; className?: string }) {
  if (c.estado.doProjeto) return <Chip tom="teal" titulo="A etapa vem do projeto ligado no app">{ROTULO_ETAPA[c.estado.etapa]}</Chip>;
  return (
    <Selecao<Etapa>
      valor={c.item.etapa}
      opcoes={OPC_ETAPA}
      rotulo={`Etapa do item ${c.item.numero}`}
      desabilitado={!amb.editar}
      aoMudar={(v) => {
        if (v) void amb.salvar(c.item.id, { etapa: v });
      }}
      className={className}
    />
  );
}

function PrazoCampo({ c, amb, className }: { c: Contexto; amb: Ambiente; className?: string }) {
  const { item, projeto } = c;
  const efetivo = prazoEfetivo(item, projeto);
  return (
    <div>
      <DataEditavel valor={item.prazo} rotulo={`Prazo do item ${item.numero}`} desabilitado={!amb.editar} vencida={!c.estado.concluido && !!efetivo && efetivo < c.hoje} aoSalvar={(v) => void amb.salvar(item.id, { prazo: v })} className={className} />
      {!item.prazo && projeto?.fim ? <span className="px-2 text-[11px] text-gray-400">do projeto: {dataBr(projeto.fim)}</span> : null}
    </div>
  );
}

function Linha({ c, amb }: { c: Contexto; amb: Ambiente }) {
  const { item } = c;
  const ro = !amb.editar;
  const fundo = "bg-white group-hover:bg-gray-50";
  return (
    <tr className={`group align-top ${c.estado.standby && !c.estado.concluido ? "text-gray-500" : ""}`}>
      <td className={`sticky left-0 z-[1] px-2 py-2 ${fundo}`}>
        <button type="button" onClick={() => amb.abrir(item.id)} title="Abrir o item" className="rounded-md px-1.5 py-1 text-[12px] font-semibold tabular-nums text-brand-dark hover:bg-[#e6f7f6]">
          #{item.numero}
        </button>
      </td>
      <td className={`sticky left-[52px] z-[1] border-r border-gray-100 px-2 py-2 ${fundo}`}>
        <TextoEditavel valor={item.nome} rotulo={`Nome do item ${item.numero}`} desabilitado={ro} obrigatorio multilinha semQuebra estilo="celula" linhas={2} aoSalvar={(v) => void (v ? amb.salvar(item.id, { nome: v }) : undefined)} className="font-medium" />
        <div className="mt-0.5 flex flex-wrap items-center gap-1 px-1">
          <Estados c={c} />
        </div>
        <Duvida c={c} amb={amb} />
      </td>
      <td className="px-1 py-2">
        <Selecao<Horizonte> valor={item.horizonte} opcoes={OPC_HORIZONTE} vazio="—" rotulo={`Horizonte do item ${item.numero}`} desabilitado={ro} aoMudar={(v) => void amb.salvar(item.id, { horizonte: v })} />
      </td>
      <td className="px-1 py-2">
        <Selecao<Prioridade> valor={item.prioridade} opcoes={OPC_PRIORIDADE} vazio="—" rotulo={`Prioridade do item ${item.numero}`} desabilitado={ro} aoMudar={(v) => void amb.salvar(item.id, { prioridade: v })} />
      </td>
      <td className="px-1 py-2">
        <SeletorPessoa valor={item.responsavelId} pessoas={amb.carga.pessoas} rotulo={`Responsável pelo item ${item.numero}`} desabilitado={ro} compacto aoMudar={(v) => void amb.salvar(item.id, { responsavelId: v })} />
      </td>
      <td className="px-1 py-2">
        <EtapaCampo c={c} amb={amb} />
      </td>
      <td className="px-1 py-2">
        <PrazoCampo c={c} amb={amb} />
      </td>
      <td className="px-1 py-2">
        <TextoEditavel valor={item.proximoPasso} rotulo={`Próximo passo do item ${item.numero}`} placeholder={ro ? "" : "O que vem agora?"} desabilitado={ro} aoSalvar={(v) => void amb.salvar(item.id, { proximoPasso: v })} />
        <DataEditavel
          valor={item.proximoPassoData}
          rotulo={`Data do próximo passo do item ${item.numero}`}
          desabilitado={ro}
          vencida={!c.estado.concluido && !!item.proximoPassoData && item.proximoPassoData < c.hoje}
          aoSalvar={(v) => void amb.salvar(item.id, { proximoPassoData: v })}
        />
      </td>
      <td className="px-1 py-2">
        <TextoEditavel valor={item.precisa} rotulo={`O que o item ${item.numero} precisa`} placeholder={ro ? "" : "O que precisa para andar?"} desabilitado={ro} multilinha estilo="celula" linhas={3} aoSalvar={(v) => void amb.salvar(item.id, { precisa: v })} />
      </td>
      <td className="px-2 py-2">
        <CelulaProjeto c={c} amb={amb} />
      </td>
    </tr>
  );
}

function CartaoLinha({ c, amb }: { c: Contexto; amb: Ambiente }) {
  const { item } = c;
  const ro = !amb.editar;
  return (
    <article className="rounded-2xl border border-gray-200 bg-white p-3 shadow-soft">
      <div className="flex items-start gap-2">
        <button type="button" onClick={() => amb.abrir(item.id)} className="mt-1.5 rounded-md px-1.5 py-0.5 text-[12px] font-semibold tabular-nums text-brand-dark hover:bg-[#e6f7f6]">
          #{item.numero}
        </button>
        <div className="min-w-0 flex-1">
          <TextoEditavel valor={item.nome} rotulo={`Nome do item ${item.numero}`} desabilitado={ro} obrigatorio multilinha semQuebra estilo="campo" linhas={2} aoSalvar={(v) => void (v ? amb.salvar(item.id, { nome: v }) : undefined)} className="font-medium" />
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <Estados c={c} />
          </div>
          <Duvida c={c} amb={amb} />
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Campo rotulo="Horizonte">
          <Selecao<Horizonte> valor={item.horizonte} opcoes={OPC_HORIZONTE} vazio="—" rotulo={`Horizonte do item ${item.numero}`} desabilitado={ro} aoMudar={(v) => void amb.salvar(item.id, { horizonte: v })} className={CAMPO_BORDA} />
        </Campo>
        <Campo rotulo="Prioridade">
          <Selecao<Prioridade> valor={item.prioridade} opcoes={OPC_PRIORIDADE} vazio="—" rotulo={`Prioridade do item ${item.numero}`} desabilitado={ro} aoMudar={(v) => void amb.salvar(item.id, { prioridade: v })} className={CAMPO_BORDA} />
        </Campo>
        <Campo rotulo="Responsável">
          <SeletorPessoa valor={item.responsavelId} pessoas={amb.carga.pessoas} rotulo={`Responsável pelo item ${item.numero}`} desabilitado={ro} aoMudar={(v) => void amb.salvar(item.id, { responsavelId: v })} />
        </Campo>
        <Campo rotulo="Etapa">
          <EtapaCampo c={c} amb={amb} className={CAMPO_BORDA} />
        </Campo>
        <Campo rotulo="Prazo" className="col-span-2">
          <PrazoCampo c={c} amb={amb} className={CAMPO_BORDA} />
        </Campo>
        <Campo rotulo="Próximo passo" className="col-span-2">
          <div className="space-y-1.5">
            <TextoEditavel valor={item.proximoPasso} rotulo={`Próximo passo do item ${item.numero}`} placeholder={ro ? "" : "O que vem agora?"} desabilitado={ro} estilo="campo" aoSalvar={(v) => void amb.salvar(item.id, { proximoPasso: v })} />
            <DataEditavel valor={item.proximoPassoData} rotulo={`Data do próximo passo do item ${item.numero}`} desabilitado={ro} aoSalvar={(v) => void amb.salvar(item.id, { proximoPassoData: v })} className={CAMPO_BORDA} />
          </div>
        </Campo>
        <Campo rotulo="O que precisa" className="col-span-2">
          <TextoEditavel valor={item.precisa} rotulo={`O que o item ${item.numero} precisa`} placeholder={ro ? "" : "O que precisa para andar?"} desabilitado={ro} multilinha linhas={2} aoSalvar={(v) => void amb.salvar(item.id, { precisa: v })} />
        </Campo>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-gray-100 pt-2.5">
        <CelulaProjeto c={c} amb={amb} />
        <button type="button" onClick={() => amb.abrir(item.id)} className={`${botao} !px-2.5 !py-1 !text-[12px]`}>
          Abrir
        </button>
      </div>
    </article>
  );
}

function Arquivados({ amb, itens }: { amb: Ambiente; itens: ItemCarteira[] }) {
  if (itens.length === 0) return <Vazio>Nenhum item arquivado.</Vazio>;
  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-soft">
      <p className="border-b border-gray-100 bg-gray-50 px-4 py-2 text-[12.5px] text-gray-600">Itens arquivados não aparecem em nenhuma tela nem nos números. Nada é apagado: restaure quando precisar.</p>
      <ul className="divide-y divide-gray-100">
        {itens.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
            <span className="text-[12px] font-semibold tabular-nums text-gray-400">#{i.numero}</span>
            <span className="min-w-0 flex-1 truncate text-[13.5px] text-gray-900">{i.nome}</span>
            <Chip>{ROTULO_TIPO[i.tipo]}</Chip>
            {amb.editar ? (
              <button
                type="button"
                className={`${botao} !px-2.5 !py-1 !text-[12px]`}
                onClick={() => {
                  void amb.salvar(i.id, { arquivado: false }).then((ok) => {
                    if (ok) amb.avisar(`Item #${i.numero} restaurado.`);
                  });
                }}
              >
                Restaurar
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Acoes({ amb, filtro, aoMudarFiltro }: { amb: Ambiente; filtro: FiltroId; aoMudarFiltro: (f: FiltroId) => void }) {
  const largo = useLargo(768);
  const [especial, setEspecial] = useState<Especial>(null);
  const [busca, setBusca] = useState("");
  const [tipo, setTipo] = useState<TipoItem | "">("");
  const [responsavel, setResponsavel] = useState("");
  const [ordem, setOrdem] = useState<Ordem>("horizonte");

  const arquivados = useMemo(() => amb.carga.itens.filter((i) => i.arquivado).sort((a, b) => a.numero - b.numero), [amb.carga.itens]);
  const concluidos = useMemo(() => amb.ctx.filter((c) => c.estado.concluido).length, [amb.ctx]);

  const lista = useMemo(() => {
    const k = chaveTexto(busca);
    const f = FILTROS.find((x) => x.id === filtro) ?? FILTROS[0];
    const base = especial === "concluidos" ? amb.ctx.filter((c) => c.estado.concluido) : amb.ctx.filter(f.testa);
    return base
      .filter(
        (c) =>
          (!tipo || c.item.tipo === tipo) &&
          (!responsavel || (responsavel === "-" ? !c.item.responsavelId : c.item.responsavelId === responsavel)) &&
          (!k || chaveTexto(`${c.item.numero} ${c.item.nome} ${c.item.nomeCompleto ?? ""} ${c.item.tema ?? ""} ${c.item.proximoPasso ?? ""} ${c.item.precisa ?? ""}`).includes(k)),
      )
      .sort((a, b) => comparar(ordem, a, b));
  }, [amb.ctx, filtro, especial, busca, tipo, responsavel, ordem]);

  const escolher = (f: FiltroId) => {
    setEspecial(null);
    aoMudarFiltro(f);
  };
  const chip = (ativo: boolean, zero: boolean) =>
    `inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-[12.5px] font-medium transition ${
      ativo ? "border-brand-dark bg-brand-dark text-white" : zero ? "border-gray-200 bg-white text-gray-400 hover:text-gray-700" : "border-gray-200 bg-white text-gray-700 hover:border-gray-300"
    }`;
  const filtrando = !!(busca || tipo || responsavel);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtros do funil">
        {FILTROS.map((f) => {
          const n = amb.cont.filtros[f.id];
          const ativo = especial === null && filtro === f.id;
          return (
            <button key={f.id} type="button" aria-pressed={ativo} onClick={() => escolher(f.id)} className={chip(ativo, n === 0 && f.id !== "todos")}>
              {f.rotulo}
              <span className={`rounded-full px-1.5 text-[11.5px] tabular-nums ${ativo ? "bg-white/20" : "bg-gray-100 text-gray-600"}`}>{n}</span>
            </button>
          );
        })}
        <button type="button" aria-pressed={especial === "concluidos"} onClick={() => setEspecial("concluidos")} className={chip(especial === "concluidos", concluidos === 0)}>
          Concluídos
          <span className={`rounded-full px-1.5 text-[11.5px] tabular-nums ${especial === "concluidos" ? "bg-white/20" : "bg-gray-100 text-gray-600"}`}>{concluidos}</span>
        </button>
        <button type="button" aria-pressed={especial === "arquivados"} onClick={() => setEspecial("arquivados")} className={chip(especial === "arquivados", arquivados.length === 0)}>
          Arquivados
          <span className={`rounded-full px-1.5 text-[11.5px] tabular-nums ${especial === "arquivados" ? "bg-white/20" : "bg-gray-100 text-gray-600"}`}>{arquivados.length}</span>
        </button>
      </div>

      {especial === "arquivados" ? (
        <Arquivados amb={amb} itens={arquivados} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome, passo ou necessidade…" aria-label="Buscar" className={`${entrada} !w-72`} />
            <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoItem | "")} aria-label="Filtrar por tipo" className={`${entrada} !w-auto`}>
              <option value="">Todos os tipos</option>
              {TIPOS.map((t) => (
                <option key={t} value={t}>
                  {ROTULO_TIPO[t]}
                </option>
              ))}
            </select>
            <select value={responsavel} onChange={(e) => setResponsavel(e.target.value)} aria-label="Filtrar por responsável" className={`${entrada} !w-auto`}>
              <option value="">Todos os responsáveis</option>
              <option value="-">Sem responsável</option>
              {amb.carga.pessoas
                .filter((p) => amb.ctx.some((c) => c.item.responsavelId === p.id))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
            </select>
            <select value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)} aria-label="Ordenar por" className={`${entrada} !w-auto`}>
              <option value="horizonte">Ordem: horizonte e prioridade</option>
              <option value="prioridade">Ordem: prioridade</option>
              <option value="prazo">Ordem: prazo</option>
              <option value="numero">Ordem: número</option>
            </select>
            {filtrando ? (
              <button
                type="button"
                className={botao}
                onClick={() => {
                  setBusca("");
                  setTipo("");
                  setResponsavel("");
                }}
              >
                Limpar
              </button>
            ) : null}
            <span className="ml-auto text-[12.5px] text-gray-500">
              {lista.length} {lista.length === 1 ? "item" : "itens"}
            </span>
          </div>

          {lista.length === 0 ? (
            <Vazio>{filtrando ? "Nenhum item com essa busca neste filtro." : "Nenhum item neste filtro."}</Vazio>
          ) : largo ? (
            <div className="relative overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-soft">
              <table className="w-full min-w-[1524px] table-fixed text-left text-[13px]">
                <colgroup>
                  <col style={{ width: 52 }} />
                  <col style={{ width: 260 }} />
                  <col style={{ width: 84 }} />
                  <col style={{ width: 100 }} />
                  <col style={{ width: 176 }} />
                  <col style={{ width: 132 }} />
                  <col style={{ width: 132 }} />
                  <col style={{ width: 240 }} />
                  <col style={{ width: 220 }} />
                  <col style={{ width: 128 }} />
                </colgroup>
                <thead className="border-b border-gray-100 bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="sticky left-0 z-[2] bg-gray-50 px-2 py-2">#</th>
                    <th className="sticky left-[52px] z-[2] border-r border-gray-100 bg-gray-50 px-3 py-2">Item</th>
                    <th className="px-2 py-2">Horizonte</th>
                    <th className="px-2 py-2">Prioridade</th>
                    <th className="px-2 py-2">Responsável</th>
                    <th className="px-2 py-2">Etapa</th>
                    <th className="px-2 py-2">Prazo</th>
                    <th className="px-2 py-2">Próximo passo</th>
                    <th className="px-2 py-2">O que precisa</th>
                    <th className="px-2 py-2">Projeto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {lista.map((c) => (
                    <Linha key={c.item.id} c={c} amb={amb} />
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="space-y-3">
              {lista.map((c) => (
                <CartaoLinha key={c.item.id} c={c} amb={amb} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
