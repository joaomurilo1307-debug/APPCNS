"use client";

import { useEffect, useMemo, useState } from "react";
import { Cartao } from "@/components/custos/ui";
import { dataHoraCurta, formatData } from "@/lib/custos/formato";
import { comSituacao, type ContratoComSituacao } from "@/lib/comercial/indicadores";
import { RESPOSTAS_DOC, ROTULO_SETOR, chaveTexto, hojeBr } from "@/lib/comercial/regras";
import type { ContratoTela } from "@/lib/comercial/tipos";
import { Campo, Chip, Gaveta, entrada } from "./ui";

type Form = {
  identificacao: string;
  item: string;
  emissao: string;
  vigenciaFim: string;
  area: string;
  cliente: string;
  contrato: string;
  gerente: string;
  distribuicao: string;
  fisicoNaPasta: string;
  digitalNaPasta: string;
  artPrincipal: string;
  artEquipe: string;
  dataLimiteReajuste: string;
  statusReajuste: string;
  controleAtualizacao: string;
  objeto: string;
  observacao: string;
};
type CampoForm = keyof Form;
const CAMPOS_FORM: CampoForm[] = ["identificacao", "item", "emissao", "vigenciaFim", "area", "cliente", "contrato", "gerente", "distribuicao", "fisicoNaPasta", "digitalNaPasta", "artPrincipal", "artEquipe", "dataLimiteReajuste", "statusReajuste", "controleAtualizacao", "objeto", "observacao"];

function formDoContrato(c: ContratoTela | null): Form {
  return {
    identificacao: c?.identificacao ?? "",
    item: c?.item ?? "",
    emissao: c?.emissao ?? "",
    vigenciaFim: c?.vigenciaFim ?? "",
    area: c?.area ?? "",
    cliente: c?.cliente ?? "",
    contrato: c?.contrato ?? "",
    gerente: c?.gerente ?? "",
    distribuicao: c?.distribuicao ?? "",
    fisicoNaPasta: c?.fisicoNaPasta ?? "",
    digitalNaPasta: c?.digitalNaPasta ?? "",
    artPrincipal: c?.artPrincipal ?? "",
    artEquipe: c?.artEquipe ?? "",
    dataLimiteReajuste: c?.dataLimiteReajuste ?? "",
    statusReajuste: c?.statusReajuste ?? "",
    controleAtualizacao: c?.controleAtualizacao ?? "",
    objeto: c?.objeto ?? "",
    observacao: c?.observacao ?? "",
  };
}

const POR_PAGINA = 100;
const COR_DOC: Record<string, string> = { Sim: "bg-emerald-500", "Com pendência": "bg-amber-400" };

function Pontos({ c }: { c: ContratoTela }) {
  const itens: [string, string | null][] = [
    ["Contrato físico na pasta", c.fisicoNaPasta],
    ["Contrato digital na pasta", c.digitalNaPasta],
    ["ART principal", c.artPrincipal],
    ["ART da equipe", c.artEquipe],
  ];
  return (
    <span className="inline-flex items-center gap-1">
      {itens.map(([rotulo, v]) => (
        <span key={rotulo} title={`${rotulo}: ${v ?? "não informado"}`} className={`inline-block h-2.5 w-2.5 rounded-full ${v ? (COR_DOC[v] ?? "bg-gray-300") : "bg-gray-200"}`} />
      ))}
    </span>
  );
}

function SituacaoChip({ c }: { c: ContratoComSituacao }) {
  if (c.situacao === "VIGENTE") return c.alerta ? <Chip tom="ambar">vence em {c.dias} d</Chip> : <Chip tom="verde">Vigente</Chip>;
  if (c.situacao === "FINALIZADO") return <Chip tom="cinza">Finalizado</Chip>;
  return <Chip tom="cinza">Sem vigência</Chip>;
}

export function TabelaContratos({ contratos, editar, onAbrir, onNovo }: { contratos: ContratoTela[]; editar: boolean; onAbrir: (id: string) => void; onNovo: () => void }) {
  const hoje = useMemo(() => hojeBr(), []);
  const todos = useMemo(() => comSituacao(contratos, hoje), [contratos, hoje]);
  const [situacao, setSituacao] = useState("VIGENTE");
  const [area, setArea] = useState("todas");
  const [busca, setBusca] = useState("");
  const [limite, setLimite] = useState(POR_PAGINA);
  useEffect(() => setLimite(POR_PAGINA), [situacao, area, busca]);

  const filtrados = useMemo(() => {
    const q = chaveTexto(busca);
    const lista = todos.filter((c) => {
      if (situacao !== "todas" && c.situacao !== situacao) return false;
      if (area !== "todas" && (c.area ?? "—") !== area) return false;
      if (!q) return true;
      return chaveTexto([c.identificacao, c.item, c.cliente, c.contrato, c.gerente, c.objeto].join(" ")).includes(q);
    });
    // vigentes: o que vence primeiro no topo; o resto segue a ordem da lista
    return situacao === "VIGENTE" ? [...lista].sort((a, b) => (a.dias ?? 0) - (b.dias ?? 0)) : lista;
  }, [todos, situacao, area, busca]);
  const seletor = "rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand";

  return (
    <Cartao
      titulo="Documentos externos dos contratos"
      subtitulo={`${filtrados.length.toLocaleString("pt-BR")} documento(s) · a vigência é calculada hoje, não vem gravada`}
      acao={
        editar ? (
          <button onClick={onNovo} className="rounded-lg bg-gradient-to-r from-brand to-brand-dark px-4 py-2 text-sm font-medium text-white shadow-soft hover:opacity-95">
            + Novo documento
          </button>
        ) : undefined
      }
    >
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select value={situacao} onChange={(e) => setSituacao(e.target.value)} className={seletor} aria-label="Situação">
          <option value="VIGENTE">Vigentes</option>
          <option value="FINALIZADO">Finalizados</option>
          <option value="SEM VIGÊNCIA">Sem vigência</option>
          <option value="todas">Todos</option>
        </select>
        <select value={area} onChange={(e) => setArea(e.target.value)} className={seletor} aria-label="Área">
          <option value="todas">Todas as áreas</option>
          <option value="AMB">Ambiental</option>
          <option value="CIV">Civil</option>
          <option value="—">Sem área</option>
        </select>
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar contrato, cliente, gerente ou objeto" className="min-w-[240px] flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-brand" />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[920px] text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-gray-500">
              <th className="pb-2 font-medium">Contrato</th>
              <th className="pb-2 font-medium">Cliente</th>
              <th className="pb-2 font-medium">Fim da vigência</th>
              <th className="pb-2 font-medium">Situação</th>
              <th className="pb-2 font-medium">Área</th>
              <th className="pb-2 font-medium">Gerente</th>
              <th className="pb-2 font-medium" title="Contrato físico, contrato digital, ART principal, ART da equipe">
                Documentos
              </th>
              <th className="pb-2 font-medium">Limite do reajuste</th>
            </tr>
          </thead>
          <tbody>
            {filtrados.slice(0, limite).map((c) => (
              <tr key={c.id} onClick={() => onAbrir(c.id)} className="cursor-pointer border-t border-gray-100 hover:bg-brand-light/40">
                <td className="max-w-[280px] py-2 pr-3">
                  <p className="truncate font-medium text-gray-900">{c.identificacao}</p>
                  <p className="truncate text-xs text-gray-500">{c.item}</p>
                </td>
                <td className="max-w-[220px] truncate py-2 pr-3 text-gray-700">{c.cliente ?? "—"}</td>
                <td className="whitespace-nowrap py-2 pr-3 text-gray-700">{formatData(c.vigenciaFim)}</td>
                <td className="py-2 pr-3">
                  <SituacaoChip c={c} />
                </td>
                <td className="py-2 pr-3 text-gray-600">{c.area ?? "—"}</td>
                <td className="max-w-[160px] truncate py-2 pr-3 text-gray-600">{c.gerente ?? "—"}</td>
                <td className="py-2 pr-3">
                  <Pontos c={c} />
                </td>
                <td className="whitespace-nowrap py-2 text-gray-600">{formatData(c.dataLimiteReajuste)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtrados.length && <p className="py-8 text-center text-sm text-gray-500">Nenhum documento com esses filtros.</p>}
        {filtrados.length > limite && (
          <div className="pt-4 text-center">
            <button onClick={() => setLimite((l) => l + POR_PAGINA)} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50">
              Mostrar mais {Math.min(POR_PAGINA, filtrados.length - limite)} de {filtrados.length - limite} restantes
            </button>
          </div>
        )}
        <p className="mt-3 text-xs text-gray-400">Pontos de Documentos: contrato físico · contrato digital · ART principal · ART da equipe (verde = sim, âmbar = com pendência, cinza = não ou sem informação).</p>
      </div>
    </Cartao>
  );
}

export function GavetaContrato({ alvo, contratos, editar, onFechar, onSalvou }: { alvo: string; contratos: ContratoTela[]; editar: boolean; onFechar: () => void; onSalvou: (c: ContratoTela) => void }) {
  const novo = alvo === "novo";
  const atual = useMemo(() => (novo ? null : contratos.find((c) => c.id === alvo) ?? null), [alvo, contratos, novo]);
  const inicial = useMemo(() => formDoContrato(atual), [atual]);
  const [form, setForm] = useState<Form>(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const situacao = useMemo(() => (form.vigenciaFim ? comSituacao([{ ...(atual ?? ({} as ContratoTela)), vigenciaFim: form.vigenciaFim }], hojeBr())[0] : null), [form.vigenciaFim, atual]);

  const mudou = CAMPOS_FORM.some((k) => form[k] !== inicial[k]);
  const pode = editar && !salvando && (novo || mudou);
  const desabilitado = !editar || salvando;
  const set = (k: CampoForm, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function salvar() {
    setSalvando(true);
    setErro(null);
    const corpo: Record<string, unknown> = {};
    for (const k of CAMPOS_FORM) if (novo || form[k] !== inicial[k]) corpo[k] = form[k];
    try {
      const r = await fetch(novo ? "/api/comercial/contratos" : `/api/comercial/contratos/${alvo}`, { method: novo ? "POST" : "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErro(j.error ?? "Não foi possível salvar.");
        setSalvando(false);
        return;
      }
      onSalvou(j.contrato as ContratoTela);
      onFechar();
    } catch {
      setErro("Sem conexão: não foi possível salvar.");
      setSalvando(false);
    }
  }

  const doc = (campo: "fisicoNaPasta" | "digitalNaPasta" | "artPrincipal" | "artEquipe", rotulo: string) => (
    <Campo rotulo={rotulo}>
      <select value={form[campo]} onChange={(e) => set(campo, e.target.value)} disabled={desabilitado} className={entrada}>
        <option value="">Sem informação</option>
        {RESPOSTAS_DOC.map((r) => (
          <option key={r} value={r}>
            {r}
          </option>
        ))}
      </select>
    </Campo>
  );

  return (
    <Gaveta
      titulo={novo ? "Novo documento de contrato" : form.identificacao || "Documento"}
      subtitulo={novo ? "Contrato inicial ou termo aditivo." : atual ? `${atual.item} · atualizado em ${dataHoraCurta(atual.atualizadoEm)}` : undefined}
      onFechar={onFechar}
      rodape={
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 flex-1 text-[13px] text-red-600">{erro}</p>
          <div className="flex shrink-0 gap-2">
            <button onClick={onFechar} className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm text-gray-700 hover:bg-gray-50">
              {editar ? "Cancelar" : "Fechar"}
            </button>
            {editar && (
              <button onClick={salvar} disabled={!pode} className="rounded-lg bg-gradient-to-r from-brand to-brand-dark px-5 py-2 text-sm font-medium text-white shadow-soft disabled:opacity-40">
                {salvando ? "Salvando…" : novo ? "Criar documento" : "Salvar"}
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {!editar && <p className="rounded-lg bg-gray-50 px-3 py-2 text-[13px] text-gray-600">Seu acesso ao Comercial é só de consulta.</p>}
        {situacao && (
          <p className="text-[13px] text-gray-600">
            Situação hoje: <SituacaoChip c={situacao} />
            {situacao.situacao === "VIGENTE" && <span className="ml-2">faltam {situacao.dias} dia(s)</span>}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo="Identificação do documento" className="sm:col-span-2">
            <input value={form.identificacao} onChange={(e) => set("identificacao", e.target.value)} disabled={desabilitado} className={entrada} />
          </Campo>
          <Campo rotulo="Item">
            <input value={form.item} onChange={(e) => set("item", e.target.value)} disabled={desabilitado} placeholder="Contrato inicial, 1º termo aditivo…" className={entrada} />
          </Campo>
          <Campo rotulo="Contrato / pedido de compra">
            <input value={form.contrato} onChange={(e) => set("contrato", e.target.value)} disabled={desabilitado} className={entrada} />
          </Campo>
          <Campo rotulo="Emissão">
            <input type="date" value={form.emissao} onChange={(e) => set("emissao", e.target.value)} disabled={desabilitado} className={entrada} />
          </Campo>
          <Campo rotulo="Fim da vigência">
            <input type="date" value={form.vigenciaFim} onChange={(e) => set("vigenciaFim", e.target.value)} disabled={desabilitado} className={entrada} />
          </Campo>
          <Campo rotulo="Cliente">
            <input value={form.cliente} onChange={(e) => set("cliente", e.target.value)} disabled={desabilitado} className={entrada} />
          </Campo>
          <Campo rotulo="Área">
            <select value={form.area} onChange={(e) => set("area", e.target.value)} disabled={desabilitado} className={entrada}>
              <option value="">Sem área</option>
              {Object.entries(ROTULO_SETOR).map(([k, v]) => (
                <option key={k} value={k}>
                  {k} · {v}
                </option>
              ))}
            </select>
          </Campo>
          <Campo rotulo="Gerente responsável">
            <input value={form.gerente} onChange={(e) => set("gerente", e.target.value)} disabled={desabilitado} className={entrada} />
          </Campo>
          <Campo rotulo="Controle de distribuição">
            <input value={form.distribuicao} onChange={(e) => set("distribuicao", e.target.value)} disabled={desabilitado} className={entrada} />
          </Campo>
          {doc("fisicoNaPasta", "Contrato físico na pasta")}
          {doc("digitalNaPasta", "Contrato digital na pasta")}
          {doc("artPrincipal", "ART principal")}
          {doc("artEquipe", "ART da equipe")}
          <Campo rotulo="Data limite do pleito de reajuste">
            <input type="date" value={form.dataLimiteReajuste} onChange={(e) => set("dataLimiteReajuste", e.target.value)} disabled={desabilitado} className={entrada} />
          </Campo>
          <Campo rotulo="Status do pleito de reajuste">
            <input value={form.statusReajuste} onChange={(e) => set("statusReajuste", e.target.value)} disabled={desabilitado} className={entrada} />
          </Campo>
          <Campo rotulo="Controle de atualização" className="sm:col-span-2">
            <input type="date" value={form.controleAtualizacao} onChange={(e) => set("controleAtualizacao", e.target.value)} disabled={desabilitado} className={`${entrada} sm:max-w-[50%]`} />
            <span className="mt-1 block text-xs text-gray-400">Ao salvar uma alteração, passa a ser hoje (a não ser que você mude esta data).</span>
          </Campo>
        </div>
        <Campo rotulo="Objeto">
          <textarea value={form.objeto} onChange={(e) => set("objeto", e.target.value)} disabled={desabilitado} rows={3} className={entrada} />
        </Campo>
        <Campo rotulo="Observação">
          <textarea value={form.observacao} onChange={(e) => set("observacao", e.target.value)} disabled={desabilitado} rows={3} className={entrada} />
        </Campo>
      </div>
    </Gaveta>
  );
}
