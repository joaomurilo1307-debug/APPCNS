"use client";

import { useEffect, useMemo, useState } from "react";
import { Cartao } from "@/components/custos/ui";
import { dataHoraCurta, formatData, mesCurto, moeda } from "@/lib/custos/formato";
import { anosDisponiveis } from "@/lib/comercial/indicadores";
import { ROTULO_SETOR, ROTULO_STATUS, SEM_STATUS, STATUS_PROPOSTA, chaveTexto, dataIso, hojeBr, proximoNumero, responsavelPrincipal } from "@/lib/comercial/regras";
import type { PropostaCompleta, PropostaLeve } from "@/lib/comercial/tipos";
import { Campo, ChipStatus, Gaveta, entrada } from "./ui";

const POR_PAGINA = 100;

type Form = {
  numero: string;
  status: string;
  valor: string;
  cliente: string;
  contato: string;
  responsavel: string;
  setor: string;
  dataSolicitacao: string;
  dataEnvio: string;
  dataStatus: string;
  motivo: string;
  referencia: string;
  observacao: string;
  notaTexto: string;
};
type CampoForm = Exclude<keyof Form, "notaTexto">;
const CAMPOS_FORM: CampoForm[] = ["numero", "status", "valor", "cliente", "contato", "responsavel", "setor", "dataSolicitacao", "dataEnvio", "dataStatus", "motivo", "referencia", "observacao"];

const ROTULO_CAMPO: Record<string, string> = {
  numero: "Número",
  status: "Status",
  valor: "Valor",
  cliente: "Cliente",
  contato: "Contato",
  responsavel: "Responsável",
  setor: "Setor",
  dataSolicitacao: "Solicitação",
  dataEnvio: "Envio",
  dataStatus: "Data do status",
  motivo: "Motivo",
  referencia: "Referência",
  observacao: "Observação",
};

const valorTexto = (v: number | null) => (v === null ? "" : v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

function formVazio(numero: string, hojeIso: string): Form {
  return { numero, status: "EM ANDAMENTO", valor: "", cliente: "", contato: "", responsavel: "", setor: "", dataSolicitacao: hojeIso, dataEnvio: "", dataStatus: "", motivo: "", referencia: "", observacao: "", notaTexto: "" };
}

function formDaProposta(p: PropostaCompleta, mesAtual: string): Form {
  return {
    numero: p.numero,
    status: p.status,
    valor: valorTexto(p.valor),
    cliente: p.cliente ?? "",
    contato: p.contato ?? "",
    responsavel: p.responsavel ?? "",
    setor: p.setor ?? "",
    dataSolicitacao: p.dataSolicitacao ?? "",
    dataEnvio: p.dataEnvio ?? "",
    dataStatus: p.dataStatus ?? "",
    motivo: p.motivo ?? "",
    referencia: p.referencia ?? "",
    observacao: p.observacao ?? "",
    notaTexto: p.notasMensais[mesAtual] ?? "",
  };
}

function frequentes(valores: ReadonlyArray<string | null>, max: number): string[] {
  const conta = new Map<string, number>();
  for (const v of valores) if (v && v.trim()) conta.set(v, (conta.get(v) ?? 0) + 1);
  return [...conta.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(([v]) => v);
}

export function TabelaPropostas({ propostas, editar, onAbrir, onNova }: { propostas: PropostaLeve[]; editar: boolean; onAbrir: (id: string) => void; onNova: () => void }) {
  const anos = useMemo(() => anosDisponiveis(propostas), [propostas]);
  const [anoEscolhido, setAno] = useState<string | null>(null);
  const ano = anoEscolhido ?? (anos[0] ? String(anos[0]) : "todos");
  const [status, setStatus] = useState("todos");
  const [setor, setSetor] = useState("todos");
  const [resp, setResp] = useState("todos");
  const [busca, setBusca] = useState("");
  const [limite, setLimite] = useState(POR_PAGINA);
  useEffect(() => setLimite(POR_PAGINA), [ano, status, setor, resp, busca]);

  const responsaveis = useMemo(() => [...new Set(propostas.map((p) => responsavelPrincipal(p.responsavel)))].sort((a, b) => a.localeCompare(b, "pt-BR")), [propostas]);
  const statusPresentes = useMemo(() => [...new Set(propostas.map((p) => p.status))], [propostas]);
  const filtradas = useMemo(() => {
    const q = chaveTexto(busca);
    return propostas.filter((p) => {
      if (ano !== "todos" && String(p.ano) !== ano) return false;
      if (status !== "todos" && p.status !== status) return false;
      if (setor !== "todos" && (p.setor ?? "—") !== setor) return false;
      if (resp !== "todos" && responsavelPrincipal(p.responsavel) !== resp) return false;
      if (!q) return true;
      return chaveTexto([p.numero, p.cliente, p.objeto, p.contato, p.responsavel, p.motivo].join(" ")).includes(q);
    });
  }, [propostas, ano, status, setor, resp, busca]);
  const soma = filtradas.reduce((s, p) => s + (p.valor ?? 0), 0);
  const seletor = "rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand";

  return (
    <Cartao
      titulo="Propostas"
      subtitulo={`${filtradas.length.toLocaleString("pt-BR")} proposta(s) · ${moeda(soma)} em valor`}
      acao={
        editar ? (
          <button onClick={onNova} className="rounded-lg bg-gradient-to-r from-brand to-brand-dark px-4 py-2 text-sm font-medium text-white shadow-soft hover:opacity-95">
            + Nova proposta
          </button>
        ) : undefined
      }
    >
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select value={ano} onChange={(e) => setAno(e.target.value)} className={seletor} aria-label="Ano">
          <option value="todos">Todos os anos</option>
          {anos.map((a) => (
            <option key={a} value={String(a)}>
              {a}
            </option>
          ))}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={seletor} aria-label="Status">
          <option value="todos">Todos os status</option>
          {[...STATUS_PROPOSTA, SEM_STATUS].filter((s) => statusPresentes.includes(s)).map((s) => (
            <option key={s} value={s}>
              {ROTULO_STATUS[s] ?? s}
            </option>
          ))}
        </select>
        <select value={setor} onChange={(e) => setSetor(e.target.value)} className={seletor} aria-label="Setor">
          <option value="todos">Todos os setores</option>
          <option value="AMB">Ambiental</option>
          <option value="CIV">Civil</option>
          <option value="—">Sem setor</option>
        </select>
        <select value={resp} onChange={(e) => setResp(e.target.value)} className={seletor} aria-label="Responsável">
          <option value="todos">Todos os responsáveis</option>
          {responsaveis.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar número, cliente, contato ou motivo" className="min-w-[240px] flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-brand" />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-gray-500">
              <th className="pb-2 font-medium">Proposta</th>
              <th className="pb-2 font-medium">Cliente / objeto</th>
              <th className="pb-2 font-medium">Resp.</th>
              <th className="pb-2 font-medium">Setor</th>
              <th className="pb-2 text-right font-medium">Valor</th>
              <th className="pb-2 font-medium">Status</th>
              <th className="pb-2 font-medium">Solicitação</th>
              <th className="pb-2 font-medium">Status em</th>
            </tr>
          </thead>
          <tbody>
            {filtradas.slice(0, limite).map((p) => (
              <tr key={p.id} onClick={() => onAbrir(p.id)} className="cursor-pointer border-t border-gray-100 hover:bg-brand-light/40">
                <td className="whitespace-nowrap py-2 pr-3 font-medium text-gray-900">{p.numero}</td>
                <td className="max-w-[340px] py-2 pr-3">
                  <p className="truncate text-gray-900">{p.cliente ?? "—"}</p>
                  {p.objeto && <p className="truncate text-xs text-gray-500">{p.objeto}</p>}
                </td>
                <td className="whitespace-nowrap py-2 pr-3 text-gray-600">{p.responsavel ?? "—"}</td>
                <td className="py-2 pr-3 text-gray-600">{p.setor ?? "—"}</td>
                <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{p.valor ? moeda(p.valor) : "—"}</td>
                <td className="py-2 pr-3">
                  <ChipStatus status={p.status} />
                </td>
                <td className="whitespace-nowrap py-2 pr-3 text-gray-600">{formatData(p.dataSolicitacao)}</td>
                <td className="whitespace-nowrap py-2 text-gray-600">{formatData(p.dataStatus)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtradas.length && <p className="py-8 text-center text-sm text-gray-500">Nenhuma proposta com esses filtros.</p>}
        {filtradas.length > limite && (
          <div className="pt-4 text-center">
            <button onClick={() => setLimite((l) => l + POR_PAGINA)} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50">
              Mostrar mais {Math.min(POR_PAGINA, filtradas.length - limite)} de {filtradas.length - limite} restantes
            </button>
          </div>
        )}
      </div>
    </Cartao>
  );
}

export function GavetaProposta({ alvo, propostas, editar, onFechar, onSalvou }: { alvo: string; propostas: PropostaLeve[]; editar: boolean; onFechar: () => void; onSalvou: (p: PropostaLeve) => void }) {
  const nova = alvo === "nova";
  const hojeIso = useMemo(() => dataIso(hojeBr()), []);
  const mesAtual = hojeIso.slice(0, 7);
  const [carregando, setCarregando] = useState(!nova);
  const [erro, setErro] = useState<string | null>(null);
  const [form, setForm] = useState<Form>(() => formVazio("", hojeIso));
  const [inicial, setInicial] = useState<Form | null>(null);
  const [detalhe, setDetalhe] = useState<PropostaCompleta | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (nova) {
      const f = formVazio(proximoNumero(Number(hojeIso.slice(0, 4)), propostas.map((p) => p.numero)), hojeIso);
      setForm(f);
      setInicial(f);
      setCarregando(false);
      return;
    }
    let vivo = true;
    setCarregando(true);
    setErro(null);
    fetch(`/api/comercial/propostas/${alvo}`, { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!vivo) return;
        if (!r.ok) {
          setErro(j.error ?? "Não foi possível abrir a proposta.");
          setCarregando(false);
          return;
        }
        const p = j.proposta as PropostaCompleta;
        const f = formDaProposta(p, mesAtual);
        setDetalhe(p);
        setForm(f);
        setInicial(f);
        setCarregando(false);
      })
      .catch(() => {
        if (!vivo) return;
        setErro("Não foi possível abrir a proposta.");
        setCarregando(false);
      });
    return () => {
      vivo = false;
    };
  }, [alvo]);

  const responsaveis = useMemo(() => frequentes(propostas.map((p) => p.responsavel), 30), [propostas]);
  const motivos = useMemo(() => frequentes(propostas.map((p) => p.motivo), 25), [propostas]);
  const mudou = inicial !== null && (CAMPOS_FORM.some((k) => form[k] !== inicial[k]) || form.notaTexto !== inicial.notaTexto);
  const pode = editar && !salvando && !carregando && (nova || mudou);
  const set = (k: keyof Form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function salvar() {
    if (!inicial) return;
    setSalvando(true);
    setErro(null);
    const corpo: Record<string, unknown> = {};
    for (const k of CAMPOS_FORM) if (nova || form[k] !== inicial[k]) corpo[k] = form[k];
    if (form.notaTexto !== inicial.notaTexto) corpo.notaMes = { mes: mesAtual, texto: form.notaTexto };
    try {
      const r = await fetch(nova ? "/api/comercial/propostas" : `/api/comercial/propostas/${alvo}`, { method: nova ? "POST" : "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErro(j.error ?? "Não foi possível salvar.");
        setSalvando(false);
        return;
      }
      onSalvou(j.proposta as PropostaLeve);
      onFechar();
    } catch {
      setErro("Sem conexão: não foi possível salvar.");
      setSalvando(false);
    }
  }

  const notasAnteriores = detalhe ? Object.entries(detalhe.notasMensais).filter(([k]) => k !== mesAtual).sort((a, b) => (a[0] === "antes" ? 1 : b[0] === "antes" ? -1 : b[0].localeCompare(a[0]))) : [];
  const desabilitado = !editar || carregando || salvando;

  return (
    <Gaveta
      titulo={nova ? "Nova proposta" : form.numero || "Proposta"}
      subtitulo={nova ? "Preencha o que já souber; o resto dá para completar depois." : detalhe?.atualizadoPorNome ? `Última alteração: ${detalhe.atualizadoPorNome}, ${dataHoraCurta(detalhe.atualizadoEm)}` : detalhe ? `Última alteração: ${dataHoraCurta(detalhe.atualizadoEm)}` : undefined}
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
                {salvando ? "Salvando…" : nova ? "Criar proposta" : "Salvar"}
              </button>
            )}
          </div>
        </div>
      }
    >
      {carregando ? (
        <p className="text-sm text-gray-500">Carregando…</p>
      ) : (
        <div className="space-y-4">
          {!editar && <p className="rounded-lg bg-gray-50 px-3 py-2 text-[13px] text-gray-600">Seu acesso ao Comercial é só de consulta.</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Número">
              <input value={form.numero} onChange={(e) => set("numero", e.target.value)} disabled={desabilitado} className={entrada} />
            </Campo>
            <Campo rotulo="Status">
              <select value={form.status} onChange={(e) => set("status", e.target.value)} disabled={desabilitado} className={entrada}>
                {form.status === SEM_STATUS && <option value={SEM_STATUS}>Sem status (escolha um)</option>}
                {STATUS_PROPOSTA.map((s) => (
                  <option key={s} value={s}>
                    {ROTULO_STATUS[s] ?? s}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo rotulo="Cliente">
              <input value={form.cliente} onChange={(e) => set("cliente", e.target.value)} disabled={desabilitado} className={entrada} />
            </Campo>
            <Campo rotulo="Contato">
              <input value={form.contato} onChange={(e) => set("contato", e.target.value)} disabled={desabilitado} className={entrada} />
            </Campo>
            <Campo rotulo="Valor (R$)">
              <input value={form.valor} onChange={(e) => set("valor", e.target.value)} disabled={desabilitado} inputMode="decimal" placeholder="0,00" className={entrada} />
            </Campo>
            <Campo rotulo="Setor">
              <select value={form.setor} onChange={(e) => set("setor", e.target.value)} disabled={desabilitado} className={entrada}>
                <option value="">Sem setor</option>
                {Object.entries(ROTULO_SETOR).map(([k, v]) => (
                  <option key={k} value={k}>
                    {k} · {v}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo rotulo="Responsável">
              <input value={form.responsavel} onChange={(e) => set("responsavel", e.target.value)} disabled={desabilitado} list="comercial-responsaveis" className={entrada} />
              <datalist id="comercial-responsaveis">
                {responsaveis.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </Campo>
            <Campo rotulo="Motivo (se não fechou)">
              <input value={form.motivo} onChange={(e) => set("motivo", e.target.value)} disabled={desabilitado} list="comercial-motivos" className={entrada} />
              <datalist id="comercial-motivos">
                {motivos.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </Campo>
            <Campo rotulo="Solicitação">
              <input type="date" value={form.dataSolicitacao} onChange={(e) => set("dataSolicitacao", e.target.value)} disabled={desabilitado} className={entrada} />
            </Campo>
            <Campo rotulo="Envio da proposta">
              <input type="date" value={form.dataEnvio} onChange={(e) => set("dataEnvio", e.target.value)} disabled={desabilitado} className={entrada} />
            </Campo>
            <Campo rotulo="Data do status" className="sm:col-span-2">
              <input type="date" value={form.dataStatus} onChange={(e) => set("dataStatus", e.target.value)} disabled={desabilitado} className={`${entrada} sm:max-w-[50%]`} />
              <span className="mt-1 block text-xs text-gray-400">Se você mudar o status e deixar esta data como está, ela passa a ser hoje.</span>
            </Campo>
          </div>
          <Campo rotulo="Referência (o que foi pedido)">
            <textarea value={form.referencia} onChange={(e) => set("referencia", e.target.value)} disabled={desabilitado} rows={3} className={entrada} />
          </Campo>
          <Campo rotulo="Observação">
            <textarea value={form.observacao} onChange={(e) => set("observacao", e.target.value)} disabled={desabilitado} rows={3} className={entrada} />
          </Campo>
          <Campo rotulo={`Acompanhamento de ${mesCurto(mesAtual)}`}>
            <textarea value={form.notaTexto} onChange={(e) => set("notaTexto", e.target.value)} disabled={desabilitado} rows={3} placeholder="Contatos feitos, retorno do cliente, próximos passos…" className={entrada} />
          </Campo>

          {notasAnteriores.length > 0 && (
            <section>
              <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">Acompanhamento anterior</h3>
              <ul className="space-y-2">
                {notasAnteriores.map(([k, texto]) => (
                  <li key={k} className="rounded-lg bg-gray-50 px-3 py-2 text-[13px] text-gray-700">
                    <span className="mr-2 font-semibold text-gray-900">{k === "antes" ? "Contatos anteriores" : mesCurto(k)}</span>
                    <span className="whitespace-pre-wrap">{texto}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {detalhe && detalhe.historico.length > 0 && (
            <section>
              <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">Histórico de alterações</h3>
              <ul className="space-y-2">
                {detalhe.historico.map((h, i) => (
                  <li key={i} className="border-l-2 border-gray-200 pl-3 text-[13px] text-gray-600">
                    <p className="text-gray-900">
                      {h.acao.endsWith("criar") ? "Criada" : "Alterada"} {h.quem ? `por ${h.quem}` : ""} · {dataHoraCurta(h.quando)}
                    </p>
                    {h.mudancas.map((m, j) => (
                      <p key={j}>{m.antes === null && m.depois === null ? `${ROTULO_CAMPO[m.campo] ?? m.campo} alterado(a)` : `${ROTULO_CAMPO[m.campo] ?? m.campo}: ${m.antes ?? "—"} → ${m.depois ?? "—"}`}</p>
                    ))}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </Gaveta>
  );
}
