"use client";

// Aba Prioridades: o quadro Alta/Media/Baixa (arrastar), os criterios com a pontuacao e a sugestao, e a matriz impacto x esforco.
import { useMemo, useState } from "react";
import { DndContext, type DragEndEvent } from "@dnd-kit/core";
import { compararItens, pontuacao, prioridadeSugerida, type Contexto } from "@/lib/carteira/regras";
import { ROTULO_PRIORIDADE, type Prioridade } from "@/lib/carteira/tipos";
import { alteracaoCriterio, type Ambiente, type Criterio } from "./ambiente";
import { ACESSIBILIDADE_ARRASTAR, AreaSolta, CartaoArrastavel, useSensoresDeArrastar, useTravaDeClique } from "./dnd";
import { Chip, Segmentado, Selecao, Vazio, type TomChip } from "./ui";

type Visao = "quadro" | "criterios" | "matriz";
type Coluna = Prioridade | "NENHUMA";

const COLUNAS: ReadonlyArray<{ id: Coluna; titulo: string; legenda: string; ponto: string }> = [
  { id: "ALTA", titulo: "Alta", legenda: "Fazer primeiro", ponto: "bg-rose-500" },
  { id: "MEDIA", titulo: "Média", legenda: "Planejar", ponto: "bg-amber-400" },
  { id: "BAIXA", titulo: "Baixa", legenda: "Quando sobrar fôlego", ponto: "bg-gray-400" },
  { id: "NENHUMA", titulo: "Sem prioridade", legenda: "Decidir", ponto: "bg-gray-200" },
];
const NOTAS = [1, 2, 3, 4, 5].map((n) => ({ valor: String(n), rotulo: String(n) }));
const TOM_PRIORIDADE: Record<Prioridade, TomChip> = { ALTA: "vermelho", MEDIA: "ambar", BAIXA: "cinza" };

function Quadro({ amb }: { amb: Ambiente }) {
  const sensores = useSensoresDeArrastar();
  const trava = useTravaDeClique();
  const colunas = useMemo(() => {
    const m: Record<Coluna, Contexto[]> = { ALTA: [], MEDIA: [], BAIXA: [], NENHUMA: [] };
    for (const c of amb.ctx) if (c.ativo) m[c.item.prioridade ?? "NENHUMA"].push(c);
    (Object.keys(m) as Coluna[]).forEach((k) => m[k].sort((a, b) => compararItens(a.item, b.item)));
    return m;
  }, [amb.ctx]);

  function aoSoltar(e: DragEndEvent) {
    trava.travar();
    const alvo = e.over ? String(e.over.id) : "";
    if (!alvo.startsWith("P:")) return;
    const col = alvo.slice(2) as Coluna;
    const id = String(e.active.id);
    const item = amb.ctx.find((c) => c.item.id === id)?.item;
    if (!item) return;
    const nova = col === "NENHUMA" ? null : col;
    if ((item.prioridade ?? null) === nova) return;
    void amb.salvar(id, { prioridade: nova });
  }

  // no celular arrastar nao e' confiavel: o cartao ganha uma lista "prioridade" (some a partir de md)
  function seletorPrioridade(c: Contexto) {
    if (!amb.editar) return undefined;
    return (
      <div className="mt-2 md:hidden" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
        <select
          aria-label={`Mover o item ${c.item.numero} para a prioridade`}
          value={c.item.prioridade ?? ""}
          onChange={(e) => void amb.salvar(c.item.id, { prioridade: e.target.value === "" ? null : (e.target.value as Prioridade) })}
          className="w-full rounded-md border border-gray-200 bg-white px-2 py-1 text-[12px] text-gray-700"
        >
          <option value="">Sem prioridade</option>
          <option value="ALTA">Alta · fazer primeiro</option>
          <option value="MEDIA">Média · planejar</option>
          <option value="BAIXA">Baixa · quando sobrar fôlego</option>
        </select>
      </div>
    );
  }

  return (
    <DndContext sensors={sensores} onDragEnd={aoSoltar} accessibility={ACESSIBILIDADE_ARRASTAR}>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUNAS.map((col) => (
          <AreaSolta key={col.id} id={`P:${col.id}`} className="flex min-h-[200px] flex-col rounded-2xl border border-gray-200 bg-white shadow-soft">
            <header className="flex items-center gap-2 border-b border-gray-100 px-4 py-2.5">
              <span className={`h-2.5 w-2.5 rounded-full ${col.ponto}`} aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-[14px] font-semibold text-gray-900">{col.titulo}</div>
                <div className="truncate text-[12px] text-gray-500">{col.legenda}</div>
              </div>
              <span className="ml-auto text-[13px] tabular-nums text-gray-500">{colunas[col.id].length}</span>
            </header>
            <div className="flex flex-1 flex-col gap-3 p-3">
              {colunas[col.id].map((c) => (
                <CartaoArrastavel key={c.item.id} c={c} pessoas={amb.pessoas} aoAbrir={() => (trava.travada() ? undefined : amb.abrir(c.item.id))} arrastavel={amb.editar} rodape={seletorPrioridade(c)} />
              ))}
              {colunas[col.id].length === 0 ? <Vazio>{amb.editar ? "Solte aqui um item." : "Nenhum item."}</Vazio> : null}
            </div>
          </AreaSolta>
        ))}
      </div>
    </DndContext>
  );
}

function Criterios({ amb }: { amb: Ambiente }) {
  const [soSem, setSoSem] = useState(false);
  const linhas = useMemo(
    () =>
      amb.ctx
        .filter((c) => c.ativo)
        .map((c) => {
          const pontos = pontuacao(c.item);
          return { c, pontos, sugestao: prioridadeSugerida(pontos) };
        })
        .filter((l) => !soSem || l.pontos == null)
        .sort((a, b) => (b.pontos ?? -1) - (a.pontos ?? -1) || compararItens(a.c.item, b.c.item)),
    [amb.ctx, soSem],
  );
  const ro = !amb.editar;
  const colunasCriterio: ReadonlyArray<{ campo: Criterio; rotulo: string }> = [
    { campo: "impacto", rotulo: "Impacto" },
    { campo: "urgencia", rotulo: "Urgência" },
    { campo: "esforco", rotulo: "Esforço" },
    { campo: "risco", rotulo: "Risco" },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-3xl text-[12.5px] text-gray-500">
          Notas de 1 a 5 (5 = muito alto; no esforço, 5 = muito trabalho). Pontuação: impacto 40%, urgência 30%, risco 15% e facilidade (6 − esforço) 15%. A sugestão é Alta a partir de 70 pontos e Média a partir de 50; só vale com os quatro critérios.
        </p>
        <label className="flex items-center gap-2 text-[13px] text-gray-700">
          <input type="checkbox" checked={soSem} onChange={(e) => setSoSem(e.target.checked)} />
          Só os sem critérios
        </label>
      </div>
      <div className="relative overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-soft">
        <table className="w-full min-w-[860px] text-left text-[13px]">
          <thead className="border-b border-gray-100 bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-3 py-2">Item</th>
              {colunasCriterio.map((x) => (
                <th key={x.campo} className="w-[84px] px-2 py-2">
                  {x.rotulo}
                </th>
              ))}
              <th className="w-[150px] px-3 py-2">Pontos</th>
              <th className="w-[110px] px-3 py-2">Sugestão</th>
              <th className="w-[110px] px-3 py-2">Atual</th>
              <th className="w-[80px] px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {linhas.map(({ c, pontos, sugestao }) => {
              const i = c.item;
              return (
                <tr key={i.id} className="hover:bg-gray-50/60">
                  <td className="px-3 py-2">
                    <button type="button" onClick={() => amb.abrir(i.id)} className="text-left font-medium text-gray-900 hover:text-brand-dark">
                      <span className="mr-1.5 text-[11px] tabular-nums text-gray-400">#{i.numero}</span>
                      {i.nome}
                    </button>
                  </td>
                  {colunasCriterio.map((x) => (
                    <td key={x.campo} className="px-2 py-1.5">
                      <Selecao
                        valor={i[x.campo] == null ? null : String(i[x.campo])}
                        opcoes={NOTAS}
                        vazio="—"
                        rotulo={`${x.rotulo} do item ${i.numero}`}
                        desabilitado={ro}
                        aoMudar={(v) => void amb.salvar(i.id, alteracaoCriterio(x.campo, v == null ? null : Number(v)))}
                      />
                    </td>
                  ))}
                  <td className="px-3 py-2">
                    {pontos == null ? (
                      <span className="text-[12px] text-gray-400">faltam critérios</span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-20 overflow-hidden rounded-full bg-gray-100">
                          <div className="h-full rounded-full bg-[#007a71]" style={{ width: `${pontos}%` }} />
                        </div>
                        <span className="w-8 text-right font-semibold tabular-nums text-gray-900">{pontos}</span>
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2">{sugestao ? <Chip tom={TOM_PRIORIDADE[sugestao]}>{ROTULO_PRIORIDADE[sugestao]}</Chip> : <span className="text-gray-300">—</span>}</td>
                  <td className="px-3 py-2">{i.prioridade ? <Chip tom={TOM_PRIORIDADE[i.prioridade]}>{ROTULO_PRIORIDADE[i.prioridade]}</Chip> : <span className="text-gray-400">sem</span>}</td>
                  <td className="px-3 py-2">
                    {sugestao && sugestao !== i.prioridade && !ro ? (
                      <button type="button" onClick={() => void amb.salvar(i.id, { prioridade: sugestao })} className="rounded-md border border-gray-200 bg-white px-2 py-1 text-[12px] font-medium text-gray-700 hover:bg-gray-50">
                        Usar
                      </button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
            {linhas.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-3 py-6 text-center text-gray-500">
                  {soSem ? "Todos os itens ativos já têm critérios." : "Nenhum item ativo."}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function fundoCelula(imp: number, esf: number): string {
  if (imp >= 4 && esf <= 2) return "bg-emerald-50";
  if (imp >= 4 && esf >= 4) return "bg-blue-50";
  if (imp <= 2 && esf <= 2) return "bg-gray-50";
  if (imp <= 2 && esf >= 4) return "bg-rose-50";
  return "bg-white";
}

function Matriz({ amb }: { amb: Ambiente }) {
  const ativos = amb.ctx.filter((c) => c.ativo);
  const com = ativos.filter((c) => c.item.impacto != null && c.item.esforco != null);
  const sem = ativos.filter((c) => c.item.impacto == null || c.item.esforco == null);
  const linhas = [5, 4, 3, 2, 1];
  const colunas = [1, 2, 3, 4, 5];
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-soft">
        {com.length === 0 ? <p className="mb-3 rounded-lg bg-gray-50 px-3 py-2 text-[12.5px] text-gray-600">Nenhum item tem impacto e esforço preenchidos ainda. Dê as notas na visão Critérios e os itens aparecem aqui.</p> : null}
        <div className="grid grid-cols-[auto_repeat(5,minmax(0,1fr))] gap-1.5">
          {linhas.map((imp) => (
            <div key={imp} className="contents">
              <div className="flex w-[68px] items-center justify-end whitespace-nowrap pr-1 text-right text-[11px] leading-tight text-gray-500">{imp === 5 ? "Impacto 5" : imp === 1 ? "Impacto 1" : imp}</div>
              {colunas.map((esf) => {
                const itens = com.filter((c) => c.item.impacto === imp && c.item.esforco === esf);
                return (
                  <div key={esf} className={`flex min-h-[64px] flex-wrap content-start gap-1 rounded-lg border border-gray-100 p-1.5 ${fundoCelula(imp, esf)}`}>
                    {itens.map((c) => (
                      <button
                        key={c.item.id}
                        type="button"
                        title={c.item.nome}
                        onClick={() => amb.abrir(c.item.id)}
                        className="rounded-md border border-gray-200 bg-white px-1.5 py-0.5 text-[11.5px] font-semibold tabular-nums text-gray-800 shadow-sm hover:border-brand"
                      >
                        #{c.item.numero}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          ))}
          <div />
          {colunas.map((esf) => (
            <div key={esf} className="text-center text-[11px] text-gray-500">
              {esf === 1 ? "Esforço 1" : esf === 5 ? "Esforço 5" : esf}
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-gray-600">
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-200" aria-hidden="true" /> Ganhos rápidos: muito impacto, pouco esforço</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-blue-200" aria-hidden="true" /> Projetos grandes: muito impacto, muito esforço</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-gray-200" aria-hidden="true" /> Preenchimento</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-rose-200" aria-hidden="true" /> Evitar: pouco impacto, muito esforço</span>
        </div>
      </div>
      {sem.length ? (
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-soft">
          <h3 className="mb-2 text-[13px] font-semibold text-gray-900">Sem impacto ou esforço ainda ({sem.length})</h3>
          <div className="flex flex-wrap gap-1.5">
            {sem.map((c) => (
              <button key={c.item.id} type="button" onClick={() => amb.abrir(c.item.id)} className="rounded-md border border-gray-200 bg-white px-2 py-1 text-[12px] text-gray-700 hover:border-brand">
                <span className="mr-1 font-semibold tabular-nums">#{c.item.numero}</span>
                {c.item.nome}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function Prioridades({ amb }: { amb: Ambiente }) {
  const [visao, setVisao] = useState<Visao>("quadro");
  return (
    <div className="space-y-4">
      <Segmentado<Visao>
        valor={visao}
        aoMudar={(v) => setVisao(v ?? "quadro")}
        permiteLimpar={false}
        rotulo="Visão das prioridades"
        opcoes={[
          { valor: "quadro", rotulo: "Quadro" },
          { valor: "criterios", rotulo: "Critérios" },
          { valor: "matriz", rotulo: "Matriz impacto × esforço" },
        ]}
      />
      {visao === "quadro" ? <Quadro amb={amb} /> : null}
      {visao === "criterios" ? <Criterios amb={amb} /> : null}
      {visao === "matriz" ? <Matriz amb={amb} /> : null}
    </div>
  );
}
