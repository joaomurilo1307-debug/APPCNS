"use client";

// Aba Piramide e horizontes: os itens por horizonte (H1 agora, H2 proximos, H3 futuro). Arrastar o cartao para outra faixa muda o horizonte;
// no celular o cartao tem um seletor "mover para". A faixa "Sem horizonte" e' a triagem.
import { useMemo, useState, type ReactNode } from "react";
import { DndContext, type DragEndEvent } from "@dnd-kit/core";
import { chaveTexto, compararItens, type Contexto } from "@/lib/carteira/regras";
import { HORIZONTES, ROTULO_TIPO, TIPOS, type Horizonte, type TipoItem } from "@/lib/carteira/tipos";
import type { Ambiente } from "./ambiente";
import { ACESSIBILIDADE_ARRASTAR, AreaSolta, CartaoArrastavel, useSensoresDeArrastar, useTravaDeClique } from "./dnd";
import { botao, COR_HORIZONTE, entrada, Vazio } from "./ui";

type Faixa = Horizonte | "SEM";
const FAIXAS: ReadonlyArray<string> = ["H1", "H2", "H3", "SEM"];

function PiramideSvg({ n }: { n: Record<Horizonte, number> }) {
  const topo = 12;
  const base = 286;
  const meio = 160;
  const meia = 148;
  const hw = (y: number) => (meia * (y - topo)) / (base - topo);
  const alt = (base - topo) / 3;
  const fatias: Array<{ h: Horizonte; y0: number; y1: number }> = [
    { h: "H3", y0: topo, y1: topo + alt },
    { h: "H2", y0: topo + alt, y1: topo + 2 * alt },
    { h: "H1", y0: topo + 2 * alt, y1: base },
  ];
  return (
    <svg viewBox="0 0 320 300" className="mx-auto h-auto w-full max-w-[340px]" role="img" aria-label={`Pirâmide dos horizontes: H1 ${n.H1} itens, H2 ${n.H2} itens, H3 ${n.H3} itens`}>
      {fatias.map((f) => {
        const y0 = f.y0 + 2;
        const y1 = f.y1 - 2;
        const ym = (y0 + y1) / 2;
        const pontos = `${meio - hw(y0)},${y0} ${meio + hw(y0)},${y0} ${meio + hw(y1)},${y1} ${meio - hw(y1)},${y1}`;
        const cor = COR_HORIZONTE[f.h];
        const topoFatia = f.h === "H3";
        return (
          <g key={f.h}>
            <polygon points={pontos} fill={cor.hex} />
            {topoFatia ? (
              <>
                <text x={meio} y={ym + 7} textAnchor="middle" fill="#ffffff" fontSize="22" fontWeight="700">
                  {n[f.h]}
                </text>
                <text x={meio + hw(ym) + 14} y={ym + 5} fill="#374151" fontSize="12.5" fontWeight="600">
                  H3 · {cor.titulo}
                </text>
              </>
            ) : (
              <>
                <text x={meio} y={ym - 1} textAnchor="middle" fill="#ffffff" fontSize="28" fontWeight="700">
                  {n[f.h]}
                </text>
                <text x={meio} y={ym + 19} textAnchor="middle" fill="#ffffff" fontSize="12.5" fontWeight="600">
                  {f.h} · {cor.titulo}
                </text>
              </>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function Cabecalho({ rotulo, titulo, legenda, cor, total }: { rotulo: string; titulo: string; legenda: string; cor: string; total: number }) {
  return (
    <header className="flex items-center gap-3 border-b border-gray-100 px-4 py-2.5">
      <span className="rounded px-2 py-0.5 text-[12px] font-bold text-white" style={{ backgroundColor: cor }}>
        {rotulo}
      </span>
      <div className="min-w-0">
        <div className="text-[14px] font-semibold text-gray-900">{titulo}</div>
        <div className="truncate text-[12px] text-gray-500">{legenda}</div>
      </div>
      <span className="ml-auto text-[13px] tabular-nums text-gray-500">{total}</span>
    </header>
  );
}

function Recolhivel({ titulo, total, children }: { titulo: string; total: number; children: ReactNode }) {
  return (
    <details className="rounded-2xl border border-gray-200 bg-white shadow-soft">
      <summary className="cursor-pointer select-none px-4 py-3 text-[14px] font-semibold text-gray-900">
        {titulo} <span className="ml-1 font-normal tabular-nums text-gray-500">({total})</span>
      </summary>
      <div className="grid gap-3 border-t border-gray-100 p-3 sm:grid-cols-2 2xl:grid-cols-3">{children}</div>
    </details>
  );
}

export default function Piramide({ amb }: { amb: Ambiente }) {
  const { ctx, pessoas, editar, salvar, abrir, carga } = amb;
  const [busca, setBusca] = useState("");
  const [tipo, setTipo] = useState<TipoItem | "">("");
  const [responsavel, setResponsavel] = useState("");
  const [tema, setTema] = useState("");
  const sensores = useSensoresDeArrastar();
  const trava = useTravaDeClique();

  const temas = useMemo(() => Array.from(new Set(ctx.map((c) => c.item.tema).filter((t): t is string => !!t))).sort((a, b) => a.localeCompare(b, "pt-BR")), [ctx]);
  const k = chaveTexto(busca);
  const passa = (c: Contexto) =>
    (!tipo || c.item.tipo === tipo) &&
    (!responsavel || (responsavel === "-" ? !c.item.responsavelId : c.item.responsavelId === responsavel)) &&
    (!tema || c.item.tema === tema) &&
    (!k || chaveTexto(`${c.item.numero} ${c.item.nome} ${c.item.nomeCompleto ?? ""} ${c.item.tema ?? ""}`).includes(k));

  const { faixas, parados, concluidos } = useMemo(() => {
    const f: Record<Faixa, Contexto[]> = { H1: [], H2: [], H3: [], SEM: [] };
    const p: Contexto[] = [];
    const x: Contexto[] = [];
    for (const c of ctx) {
      if (!passa(c)) continue;
      if (c.estado.concluido) x.push(c);
      else if (c.estado.standby) p.push(c);
      else f[c.item.horizonte ?? "SEM"].push(c);
    }
    const ordenar = (a: Contexto, b: Contexto) => compararItens(a.item, b.item);
    (Object.keys(f) as Faixa[]).forEach((h) => f[h].sort(ordenar));
    p.sort(ordenar);
    x.sort(ordenar);
    return { faixas: f, parados: p, concluidos: x };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, k, tipo, responsavel, tema]);

  function aoSoltar(e: DragEndEvent) {
    trava.travar();
    const alvo = e.over ? String(e.over.id) : "";
    if (!FAIXAS.includes(alvo)) return;
    const id = String(e.active.id);
    const item = ctx.find((c) => c.item.id === id)?.item;
    if (!item) return;
    const novo = alvo === "SEM" ? null : (alvo as Horizonte);
    if ((item.horizonte ?? null) === novo) return;
    void salvar(id, { horizonte: novo });
  }

  const abrirSeguro = (id: string) => {
    if (!trava.travada()) abrir(id);
  };

  function seletorMover(c: Contexto) {
    if (!editar || c.estado.concluido || c.estado.standby) return undefined;
    return (
      <div className="mt-2 md:hidden" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
        <select
          aria-label={`Mover o item ${c.item.numero} para`}
          value={c.item.horizonte ?? ""}
          onChange={(e) => void salvar(c.item.id, { horizonte: e.target.value === "" ? null : (e.target.value as Horizonte) })}
          className="w-full rounded-md border border-gray-200 bg-white px-2 py-1 text-[12px] text-gray-700"
        >
          <option value="">Sem horizonte</option>
          <option value="H1">H1 · Agora</option>
          <option value="H2">H2 · Próximos</option>
          <option value="H3">H3 · Futuro</option>
        </select>
      </div>
    );
  }

  const contagem: Record<Horizonte, number> = { H1: faixas.H1.length, H2: faixas.H2.length, H3: faixas.H3.length };
  const filtrando = !!(busca || tipo || responsavel || tema);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome ou número…" aria-label="Buscar" className={`${entrada} !w-60`} />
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
          {carga.pessoas
            .filter((p) => ctx.some((c) => c.item.responsavelId === p.id))
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
        </select>
        {temas.length ? (
          <select value={tema} onChange={(e) => setTema(e.target.value)} aria-label="Filtrar por tema" className={`${entrada} !w-auto`}>
            <option value="">Todos os temas</option>
            {temas.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        ) : null}
        {filtrando ? (
          <button
            type="button"
            className={botao}
            onClick={() => {
              setBusca("");
              setTipo("");
              setResponsavel("");
              setTema("");
            }}
          >
            Limpar filtros
          </button>
        ) : null}
        <span className="ml-auto hidden text-[12px] text-gray-500 md:inline">{editar ? "Arraste o cartão para outra faixa para mudar o horizonte." : "Somente consulta."}</span>
      </div>

      <DndContext sensors={sensores} onDragEnd={aoSoltar} accessibility={ACESSIBILIDADE_ARRASTAR}>
        <div className="grid gap-5 xl:grid-cols-[340px_1fr]">
          <aside className="space-y-3 xl:sticky xl:top-4 xl:self-start">
            <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-soft">
              <PiramideSvg n={contagem} />
              <ul className="mt-3 space-y-1.5 text-[12.5px] text-gray-700">
                {HORIZONTES.map((h) => (
                  <li key={h} className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: COR_HORIZONTE[h].hex }} aria-hidden="true" />
                    <span className="font-medium">
                      {h} · {COR_HORIZONTE[h].titulo}
                    </span>
                    <span className="ml-auto text-gray-500">{COR_HORIZONTE[h].legenda}</span>
                  </li>
                ))}
              </ul>
              <ul className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-gray-100 pt-3 text-[12px] text-gray-600" aria-label="Cor da borda do cartão">
                <li className="text-gray-500">Borda do cartão:</li>
                <li className="flex items-center gap-1.5">
                  <span className="h-3.5 w-1 rounded-full bg-rose-500" aria-hidden="true" />
                  Alta
                </li>
                <li className="flex items-center gap-1.5">
                  <span className="h-3.5 w-1 rounded-full bg-amber-400" aria-hidden="true" />
                  Média
                </li>
                <li className="flex items-center gap-1.5">
                  <span className="h-3.5 w-1 rounded-full bg-gray-300" aria-hidden="true" />
                  Baixa
                </li>
              </ul>
            </div>
          </aside>

          <div className="min-w-0 space-y-4">
            {HORIZONTES.map((h) => {
              const cor = COR_HORIZONTE[h];
              const lista = faixas[h];
              return (
                <AreaSolta key={h} id={h} className="rounded-2xl border border-gray-200 bg-white shadow-soft">
                  <Cabecalho rotulo={h} titulo={cor.titulo} legenda={cor.legenda} cor={cor.hex} total={lista.length} />
                  <div className="grid min-h-[88px] gap-3 p-3 sm:grid-cols-2 2xl:grid-cols-3">
                    {lista.map((c) => (
                      <CartaoArrastavel key={c.item.id} c={c} pessoas={pessoas} aoAbrir={() => abrirSeguro(c.item.id)} arrastavel={editar} rodape={seletorMover(c)} />
                    ))}
                    {lista.length === 0 ? (
                      <div className="sm:col-span-2 2xl:col-span-3">
                        <Vazio>{filtrando ? "Nenhum item com esses filtros nesta faixa." : editar ? "Solte aqui um item para colocá-lo neste horizonte." : "Nenhum item neste horizonte."}</Vazio>
                      </div>
                    ) : null}
                  </div>
                </AreaSolta>
              );
            })}

            <AreaSolta id="SEM" className="rounded-2xl border border-dashed border-gray-300 bg-white/70">
              <Cabecalho rotulo="—" titulo="Sem horizonte" legenda="Triagem: decidir onde cada item entra" cor="#6b7280" total={faixas.SEM.length} />
              <div className="grid min-h-[72px] gap-3 p-3 sm:grid-cols-2 2xl:grid-cols-3">
                {faixas.SEM.map((c) => (
                  <CartaoArrastavel key={c.item.id} c={c} pessoas={pessoas} aoAbrir={() => abrirSeguro(c.item.id)} arrastavel={editar} rodape={seletorMover(c)} />
                ))}
                {faixas.SEM.length === 0 ? (
                  <div className="sm:col-span-2 2xl:col-span-3">
                    <Vazio>Nada na triagem.</Vazio>
                  </div>
                ) : null}
              </div>
            </AreaSolta>

            {parados.length ? (
              <Recolhivel titulo="Stand by" total={parados.length}>
                {parados.map((c) => (
                  <CartaoArrastavel key={c.item.id} c={c} pessoas={pessoas} aoAbrir={() => abrirSeguro(c.item.id)} arrastavel={false} />
                ))}
              </Recolhivel>
            ) : null}
            {concluidos.length ? (
              <Recolhivel titulo="Concluídos" total={concluidos.length}>
                {concluidos.map((c) => (
                  <CartaoArrastavel key={c.item.id} c={c} pessoas={pessoas} aoAbrir={() => abrirSeguro(c.item.id)} arrastavel={false} />
                ))}
              </Recolhivel>
            ) : null}
          </div>
        </div>
      </DndContext>
    </div>
  );
}
