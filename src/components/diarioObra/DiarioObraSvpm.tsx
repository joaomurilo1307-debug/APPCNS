"use client";

// Diario de Obra SVPM (17/12/2026): calendario do mes a esquerda e o RDO de topografia do dia escolhido a direita.
// Os campos sao os do modelo em papel (DOTP, IT 1.3, rev. 02), reorganizados em blocos. O relatorio abre em modo consulta; "Editar" libera
// os campos e "Salvar" grava (PUT /api/diario-obra-svpm/AAAA-MM-DD). Fotos e croquis sobem na hora (nao dependem do Salvar).
// 22/12/2026: funciona no celular e sem internet. Tudo o que e' salvo entra primeiro numa fila no aparelho e sai dela quando o servidor
// confirma (src/lib/diarioObra/filaOffline.ts); o que esta' sendo digitado vira rascunho a cada segundo.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  COTAS_USADAS,
  TEMPOS,
  dataValida,
  duracao,
  membroVazio,
  mesmoRdo,
  normalizarRdo,
  pontoVazio,
  problemasDoRdo,
  rdoVazio,
  semanasDoMes,
  somarMeses,
  type MembroEquipe,
  type PontoTopografico,
  type Rdo,
  type Tempo,
} from "@/lib/diarioObra/rdo";
import { cadastrosVazios, type Cadastros, type TipoCadastro } from "@/lib/diarioObra/cadastros";
import { JanelaCadastros, ListaCadastro } from "./CadastrosDiario";
import AssinaturaDesenhada from "./AssinaturaDesenhada";
import { AvisoDoDia, FaixaEnvio, MiniaturaPendente } from "./AvisosOffline";
import {
  cadastrosComPendentes,
  chaveDe,
  diaSemInternet,
  enviarTudo,
  ficarComOMeu,
  filaVazia,
  guardarRelatorio,
  lerFila,
  mesComPendentes,
  type Anexo,
  type Dia,
  type Fila,
  type Rascunho,
  type ResumoDia,
} from "@/lib/diarioObra/filaOffline";
import { armazem, chamar, comTrava, novoId, prepararArquivo, servidor } from "@/lib/diarioObra/aparelho";

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const ICONE_TEMPO: Record<Tempo, string> = { BOM: "☀️", CHUVA_FRACA: "🌦️", CHUVA_FORTE: "🌧️" };

const hojeSP = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const nomeDoMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`;
const dataLonga = (d: string) => {
  const s = new Date(`${d}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const dataCurta = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const somarDias = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const tamanho = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** Linhas da folha de papel: no modo edicao sempre ha pelo menos estas, para digitar direto. */
const comMinimo = <T,>(lista: T[], minimo: number, vazio: () => T) => (lista.length >= minimo ? lista : [...lista, ...Array.from({ length: minimo - lista.length }, vazio)]);
const prepararParaEdicao = (r: Rdo): Rdo => ({ ...r, equipe: comMinimo(r.equipe, 5, membroVazio), marcos: comMinimo(r.marcos, 2, pontoVazio), pontosApoio: comMinimo(r.pontosApoio, 3, pontoVazio) });

// ------------------------------------------------------------------------------------------------ estilos

const campoCls =
  "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-base text-gray-800 outline-none transition placeholder:text-gray-300 focus:border-brand focus:ring-2 focus:ring-brand/20 disabled:cursor-default disabled:border-gray-100 disabled:bg-gray-50/70 disabled:text-gray-800 md:text-sm";
const celulaCls =
  "w-full rounded-md border border-gray-200 bg-white px-2 py-1.5 text-base text-gray-800 outline-none placeholder:text-gray-300 focus:border-brand focus:ring-2 focus:ring-brand/20 disabled:border-transparent disabled:bg-transparent md:text-sm";

function Rotulo({ children, dica }: { children: React.ReactNode; dica?: string }) {
  return (
    <span className="mb-1 flex items-baseline gap-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
      {children}
      {dica && <span className="font-normal normal-case tracking-normal text-gray-400">{dica}</span>}
    </span>
  );
}

function Bloco({ numero, titulo, ajuda, children, acao }: { numero: number; titulo: string; ajuda?: string; children: React.ReactNode; acao?: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-gray-100 bg-white shadow-soft">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3 sm:px-5">
        <div className="flex items-center gap-3">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-xs font-bold text-brand-dark">{numero}</span>
          <div>
            <h3 className="text-[15px] font-semibold text-gray-900">{titulo}</h3>
            {ajuda && <p className="text-xs text-gray-500">{ajuda}</p>}
          </div>
        </div>
        {acao}
      </header>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

function Texto({ valor, mudar, editando, placeholder, linhas = 3 }: { valor: string; mudar: (v: string) => void; editando: boolean; placeholder?: string; linhas?: number }) {
  if (!editando) {
    return <p className={`min-h-[2.5rem] whitespace-pre-wrap rounded-lg border border-gray-100 bg-gray-50/70 px-3 py-2 text-sm ${valor ? "text-gray-800" : "text-gray-400"}`}>{valor || "Não informado"}</p>;
  }
  return <textarea value={valor} onChange={(e) => mudar(e.target.value)} rows={Math.max(linhas, valor.split("\n").length + 1)} placeholder={placeholder} className={`${campoCls} resize-y leading-relaxed`} />;
}

/** Hora (HH:MM): no modo consulta vira texto, para nao mostrar o "--:--" do campo vazio. */
function CampoHora({ valor, mudar, editando }: { valor: string; mudar: (v: string) => void; editando: boolean }) {
  if (!editando) return <p className={`rounded-lg border border-gray-100 bg-gray-50/70 px-3 py-2 text-sm tabular-nums ${valor ? "font-medium text-gray-800" : "text-gray-400"}`}>{valor || "—"}</p>;
  return <input type="time" value={valor} onChange={(e) => mudar(e.target.value)} className={campoCls} />;
}

function EscolhaTempo({ valor, mudar, editando }: { valor: string; mudar: (v: Tempo | "") => void; editando: boolean }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {TEMPOS.map((t) => {
        const ativo = valor === t.valor;
        return (
          <button
            key={t.valor}
            type="button"
            disabled={!editando}
            onClick={() => mudar(ativo ? "" : t.valor)}
            aria-pressed={ativo}
            className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-medium transition ${
              ativo
                ? t.valor === "BOM"
                  ? "border-amber-300 bg-amber-50 text-amber-800"
                  : t.valor === "CHUVA_FRACA"
                  ? "border-sky-300 bg-sky-50 text-sky-800"
                  : "border-indigo-300 bg-indigo-50 text-indigo-800"
                : editando
                ? "border-gray-200 bg-white text-gray-500 hover:border-brand/40 hover:text-gray-700"
                : "border-gray-100 bg-gray-50/70 text-gray-300"
            } ${editando ? "" : "cursor-default"}`}
          >
            <span className={`text-xl leading-none ${ativo ? "" : "opacity-40 grayscale"}`}>{ICONE_TEMPO[t.valor]}</span>
            {t.rotulo}
          </button>
        );
      })}
    </div>
  );
}

function TabelaPontos({ linhas, mudar, editando, vazio }: { linhas: PontoTopografico[]; mudar: (l: PontoTopografico[]) => void; editando: boolean; vazio: string }) {
  const colunas: { k: keyof PontoTopografico; t: string }[] = [
    { k: "nome", t: "Nome" },
    { k: "este", t: "Este (E)" },
    { k: "norte", t: "Norte (N)" },
    { k: "cota", t: "Cota" },
    { k: "datum", t: "Datum" },
    { k: "fuso", t: "Fuso" },
  ];
  const visiveis = editando ? linhas : linhas.filter((l) => Object.values(l).some(Boolean));
  if (!editando && !visiveis.length) return <p className="rounded-lg border border-dashed border-gray-200 px-3 py-3 text-center text-sm text-gray-400">{vazio}</p>;
  const grade = editando ? "md:grid-cols-[19fr_17fr_17fr_12fr_19fr_10fr_36px]" : "md:grid-cols-[19fr_17fr_17fr_12fr_19fr_10fr]";
  return (
    <div className="overflow-x-auto rounded-xl border border-gray-100">
      <div className="text-sm md:min-w-[640px]">
        <div className={`hidden bg-gray-50 text-[11px] font-semibold uppercase tracking-wide text-gray-500 md:grid ${grade}`}>
          {colunas.map((c) => (
            <span key={c.k} className="px-3 py-2">{c.t}</span>
          ))}
        </div>
        <div className="divide-y divide-gray-100">
          {visiveis.map((l, i) => (
            <div key={i} className={`relative grid grid-cols-2 gap-x-3 gap-y-2 p-3 md:items-center md:gap-0 md:p-0 ${grade}`}>
              {colunas.map((c) => (
                <label key={c.k} className={`block md:px-1 md:py-0.5 ${c.k === "nome" ? "col-span-2 md:col-span-1" : ""}`}>
                  <span className="mb-0.5 block text-[11px] font-semibold uppercase tracking-wide text-gray-400 md:hidden">{c.t}</span>
                  <input
                    value={l[c.k]}
                    disabled={!editando}
                    aria-label={`${c.t}, linha ${i + 1}`}
                    inputMode={c.k === "este" || c.k === "norte" ? "decimal" : undefined}
                    onChange={(e) => mudar(linhas.map((x, j) => (j === i ? { ...x, [c.k]: e.target.value } : x)))}
                    placeholder={editando ? (c.k === "datum" ? "SIRGAS 2000" : c.k === "fuso" ? "23S" : "") : ""}
                    className={`${celulaCls} ${c.k === "nome" ? "font-medium" : "tabular-nums"} ${editando ? "" : "max-md:px-0 max-md:py-0"}`}
                  />
                </label>
              ))}
              {editando && (
                <span className="absolute right-1 top-1 md:static md:text-center">
                  <BotaoRemover onClick={() => mudar(linhas.filter((_, j) => j !== i))} />
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
      {editando && (
        <button type="button" onClick={() => mudar([...linhas, pontoVazio()])} className="w-full border-t border-gray-100 px-3 py-3 text-left text-xs font-medium text-brand-dark hover:bg-brand/5 md:py-2">
          + Adicionar linha
        </button>
      )}
    </div>
  );
}

/** Nome do campo acima de cada campo do cartao: so' no celular (na tela grande a tabela tem cabecalho). */
const RotuloCelular = ({ children }: { children: React.ReactNode }) => <span className="mb-0.5 block text-[11px] font-semibold uppercase tracking-wide text-gray-400 md:hidden">{children}</span>;

function BotaoRemover({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} title="Remover linha" aria-label="Remover linha" className="rounded-md p-2 text-gray-400 transition md:p-1 md:text-gray-300 hover:bg-red-50 hover:text-red-600">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
    </button>
  );
}

// ------------------------------------------------------------------------------------------------ calendario

function Calendario({ mes, setMes, selecionado, escolher, dias, esperando }: { mes: string; setMes: (m: string) => void; selecionado: string; escolher: (d: string) => void; dias: Map<string, ResumoDia>; esperando: Set<string> }) {
  const hoje = hojeSP();
  const semanas = useMemo(() => semanasDoMes(mes), [mes]);
  const preenchidos = Array.from(dias.values());
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-soft">
      <div className="mb-3 flex items-center justify-between">
        <button type="button" onClick={() => setMes(somarMeses(mes, -1))} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100" aria-label="Mês anterior">‹</button>
        <div className="text-center">
          <p className="text-[15px] font-semibold text-gray-900">{nomeDoMes(mes)}</p>
          <p className="text-xs text-gray-500">{preenchidos.length ? `${preenchidos.length} ${preenchidos.length === 1 ? "relatório" : "relatórios"} no mês` : "Nenhum relatório no mês"}</p>
        </div>
        <button type="button" onClick={() => setMes(somarMeses(mes, 1))} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100" aria-label="Próximo mês">›</button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase text-gray-400">
        {SEMANA.map((s) => (
          <span key={s} className="py-1">{s}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {semanas.flat().map((d, i) => {
          if (!d) return <span key={`v${i}`} />;
          const r = dias.get(d);
          const sel = d === selecionado;
          const ehHoje = d === hoje;
          const fimDeSemana = i % 7 === 0 || i % 7 === 6;
          return (
            <button
              key={d}
              type="button"
              onClick={() => escolher(d)}
              aria-label={`${dataCurta(d)}: ${r ? (r.completo ? "relatório preenchido" : "relatório iniciado") : "sem relatório"}${esperando.has(d) ? ", esperando envio" : ""}`}
              aria-current={sel ? "date" : undefined}
              title={r ? (r.completo ? `Relatório preenchido${r.atividades ? `: ${r.atividades}` : ""}` : "Relatório iniciado (só cabeçalho ou fotos)") : "Sem relatório"}
              className={`relative flex aspect-square flex-col items-center justify-center rounded-xl text-sm transition ${
                sel
                  ? "bg-gradient-to-br from-brand to-brand-dark font-semibold text-white shadow-soft"
                  : r?.completo
                  ? "bg-brand/10 font-semibold text-brand-dark hover:bg-brand/20"
                  : r
                  ? "bg-amber-50 font-medium text-amber-800 hover:bg-amber-100"
                  : `${fimDeSemana ? "text-gray-400" : "text-gray-700"} hover:bg-gray-100`
              } ${ehHoje && !sel ? "ring-2 ring-brand/60" : ""}`}
            >
              {Number(d.slice(8))}
              {r && <span className={`absolute bottom-1 h-1.5 w-1.5 rounded-full ${sel ? "bg-white" : r.completo ? "bg-brand" : "bg-amber-400"}`} />}
              {esperando.has(d) && <span className="absolute right-0.5 top-0.5 text-[10px] leading-none" aria-hidden>⏳</span>}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3 text-[11px] text-gray-500">
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-brand" />Preenchido</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-amber-400" />Iniciado</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded ring-2 ring-brand/60" />Hoje</span>
        {esperando.size > 0 && <span>⏳ Esperando envio</span>}
        <button
          type="button"
          onClick={() => {
            setMes(hoje.slice(0, 7));
            escolher(hoje);
          }}
          className="rounded-md border border-gray-200 px-2 py-1 font-medium text-gray-600 hover:bg-gray-50"
        >
          Ir para hoje
        </button>
      </div>
      {preenchidos.length > 0 && (
        <ul className="mt-3 max-h-72 space-y-1 overflow-y-auto border-t border-gray-100 pt-3">
          {preenchidos.map((r) => (
            <li key={r.data}>
              <button type="button" onClick={() => escolher(r.data)} className={`w-full rounded-lg px-2.5 py-2 text-left transition ${r.data === selecionado ? "bg-brand/10" : "hover:bg-gray-50"}`}>
                <span className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-gray-800">{dataCurta(r.data)} · {SEMANA[new Date(`${r.data}T12:00:00`).getDay()]}</span>
                  <span className="text-gray-400">
                    {r.tempoManha && ICONE_TEMPO[r.tempoManha as Tempo]}
                    {r.tempoTarde && ICONE_TEMPO[r.tempoTarde as Tempo]}
                    {r.pessoas > 0 && ` · ${r.pessoas} ${r.pessoas === 1 ? "pessoa" : "pessoas"}`}
                    {r.anexos > 0 && ` · ${r.anexos} 📎`}
                  </span>
                </span>
                <span className="mt-0.5 block truncate text-xs text-gray-500">{r.atividades || (r.completo ? "—" : "Iniciado, sem atividades")}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ tela

const API = "/api/diario-obra-svpm";
const REENVIO_MS = 30_000;
/** quantos dos ultimos relatorios ficam no aparelho para consultar e copiar sem internet */
const DIAS_NO_APARELHO = 10;

export default function DiarioObraSvpm({ usuario }: { usuario: { id: string; nome: string } }) {
  const params = useSearchParams();
  const inicial = dataValida(params.get("data")) ? (params.get("data") as string) : hojeSP();

  const [data, setData] = useState(inicial);
  const [mes, setMes] = useState(inicial.slice(0, 7));
  const [diasDoServidor, setDiasDoServidor] = useState<ResumoDia[]>([]);
  const [dia, setDia] = useState<Dia | null>(null);
  const [form, setForm] = useState<Rdo>(rdoVazio());
  const [editando, setEditando] = useState(false);
  const [alterado, setAlterado] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [preparando, setPreparando] = useState(false);
  const [legenda, setLegenda] = useState("");
  const [calendarioAberto, setCalendarioAberto] = useState(false);
  const arquivoRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [cadastrosDoServidor, setCadastros] = useState<Cadastros>(cadastrosVazios());
  // janela de cadastros aberta: em qual aba e, quando aberta por uma lista, o que fazer com o que for cadastrado
  const [janela, setJanela] = useState<{ tipo: TipoCadastro; aoCadastrar?: (c: { nome: string; funcao: string }) => void } | null>(null);

  // sem internet
  const [semRede, setSemRede] = useState(false);
  const [semSessao, setSemSessao] = useState(false);
  const [enviandoFila, setEnviandoFila] = useState(false);
  const [permanente, setPermanente] = useState(true);
  const [fila, setFila] = useState<Fila>(filaVazia());
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [soNoServidor, setSoNoServidor] = useState(false);
  const [vendoSistema, setVendoSistema] = useState(false);

  // o que as funcoes assincronas precisam ler no valor de AGORA, e nao no de quando comecaram
  const agora = useRef({ data, mes, editando });
  agora.current = { data, mes, editando };
  /** versao do servidor em cima da qual se esta' editando; dePendente = a edicao partiu de um relatorio que ainda estava na fila */
  const base = useRef<{ valor: string | null; dePendente: boolean }>({ valor: null, dePendente: false });
  const pedidoDia = useRef(0);
  const envio = useRef({ andando: false, denovo: false });

  const pendente = fila.relatorios.find((r) => r.data === data) ?? null;
  const fotosPendentes = fila.fotos.filter((f) => f.data === data);
  const dias = useMemo(() => mesComPendentes(diasDoServidor, fila.relatorios, fila.fotos, mes), [diasDoServidor, fila, mes]);
  const esperando = useMemo(() => new Set([...fila.relatorios, ...fila.fotos].map((x) => x.data)), [fila]);
  const cadastros = useMemo(() => cadastrosComPendentes(cadastrosDoServidor, fila.cadastros), [cadastrosDoServidor, fila.cadastros]);

  const atualizarFila = useCallback(async () => {
    const f = await lerFila(await armazem(), usuario.id);
    setFila(f);
    return f;
  }, [usuario.id]);

  /** Leitura: devolve o JSON; undefined = sem rede (a tela usa a copia do aparelho) ou erro ja' mostrado. */
  const ler = useCallback(async (url: string, padrao: string): Promise<any | undefined> => {
    const r = await chamar(url);
    setSemRede(!r || (r.ok && !r.json));
    if (!r) return undefined;
    setSemSessao(r.status === 401);
    if (r.ok && r.json) return r.json;
    if (r.status !== 401 && !r.ok) setErro(r.json?.error || padrao);
    return undefined;
  }, []);

  const carregarCadastros = useCallback(async () => {
    const a = await armazem();
    const chave = chaveDe(usuario.id);
    const copia = await a.ler("cadastros", chave);
    if (copia) setCadastros(copia.cadastros);
    const j = await ler(`${API}/cadastros`, "Não foi possível carregar as listas.");
    if (!j?.cadastros) return;
    setCadastros(j.cadastros);
    await a.gravar("cadastros", { chave, usuario: usuario.id, cadastros: j.cadastros });
  }, [usuario.id, ler]);

  /** Baixa os ultimos relatorios do mes que mudaram, para consultar e copiar sem internet; os mais antigos saem do aparelho. */
  const guardarUltimosDias = useCallback(
    async (lista: ResumoDia[]) => {
      const a = await armazem();
      for (const d of lista.filter((x) => x.data <= hojeSP()).slice(-DIAS_NO_APARELHO)) {
        const chave = chaveDe(usuario.id, d.data);
        if ((await a.ler("dias", chave))?.dia.atualizadoEm === d.atualizadoEm) continue;
        const r = await chamar(`${API}/${d.data}`);
        if (!r?.ok || !r.json) return;
        await a.gravar("dias", { chave, usuario: usuario.id, dia: r.json, guardadoEm: new Date().toISOString() });
      }
      const antigos = (await a.listar("dias")).sort((x, y) => y.guardadoEm.localeCompare(x.guardadoEm)).slice(60);
      for (const x of antigos) await a.apagar("dias", x.chave);
    },
    [usuario.id]
  );

  const carregarMes = useCallback(
    async (m: string) => {
      const a = await armazem();
      const chave = chaveDe(usuario.id, m);
      const copia = await a.ler("meses", chave);
      if (agora.current.mes === m) setDiasDoServidor(copia?.dias ?? []);
      const j = await ler(`${API}?mes=${m}`, "Não foi possível carregar o calendário.");
      if (!j?.dias) return;
      if (agora.current.mes === m) setDiasDoServidor(j.dias);
      await a.gravar("meses", { chave, usuario: usuario.id, mes: m, dias: j.dias });
      guardarUltimosDias(j.dias).catch(() => {});
    },
    [usuario.id, ler, guardarUltimosDias]
  );

  const carregarDia = useCallback(
    async (d: string, soAnexos = false) => {
      // a atualizacao por tras (soAnexos) nao cancela a abertura do dia que estiver em andamento
      const vez = soAnexos ? pedidoDia.current : ++pedidoDia.current;
      const velho = () => vez !== pedidoDia.current;
      const a = await armazem();
      const chave = chaveDe(usuario.id, d);
      const mostrar = async (novo: Dia) => {
        const pend = await a.ler("relatorios", chave);
        if (velho()) return;
        setDia(novo);
        // quem ja' clicou em Editar (na copia do aparelho) nao perde o que esta' digitando quando a resposta do servidor chega
        if (!agora.current.editando) setForm(pend?.rdo ?? novo.rdo ?? rdoVazio());
        setCarregando(false);
      };
      if (!soAnexos) {
        setCarregando(true);
        setErro("");
        setDia(null);
        setSoNoServidor(false);
        const [copia, pend, rasc] = await Promise.all([a.ler("dias", chave), a.ler("relatorios", chave), a.ler("rascunhos", chave)]);
        if (velho()) return;
        setRascunho(rasc ?? null);
        if (copia || pend) {
          const guardados = (await a.listar("dias")).filter((g) => g.usuario === usuario.id);
          await mostrar(diaSemInternet(d, guardados, [], true));
        }
      }
      const j = (await ler(`${API}/${d}`, "Não foi possível carregar o relatório do dia.")) as Dia | undefined;
      if (j) {
        await a.gravar("dias", { chave, usuario: usuario.id, dia: j, guardadoEm: new Date().toISOString() }).catch(() => {});
        return mostrar(j);
      }
      if (velho() || soAnexos) return;
      const [guardados, meses, f] = await Promise.all([a.listar("dias"), a.ler("meses", chaveDe(usuario.id, d.slice(0, 7))), lerFila(a, usuario.id)]);
      const meus = guardados.filter((g) => g.usuario === usuario.id);
      // o nivel de acesso e' o ultimo que o servidor informou; o servidor confere de novo no envio
      const ultimo = [...meus].sort((x, y) => y.guardadoEm.localeCompare(x.guardadoEm))[0];
      const copia = meus.some((g) => g.dia.data === d);
      if (!velho()) setSoNoServidor(!copia && !!meses?.dias.some((x) => x.data === d));
      await mostrar(diaSemInternet(d, meus, f.relatorios.filter((x) => x.data !== d), ultimo?.dia.podeEditar ?? true));
    },
    [usuario.id, ler]
  );

  /** Manda a fila. Chamada ao salvar, ao abrir, quando o sinal volta e de tempos em tempos enquanto houver algo esperando. */
  const enviarFila = useCallback(async () => {
    if (envio.current.andando) {
      envio.current.denovo = true;
      return;
    }
    envio.current.andando = true;
    try {
      do {
        envio.current.denovo = false;
        const a = await armazem();
        const f = await atualizarFila();
        if (!f.cadastros.length && ![...f.relatorios, ...f.fotos].some((x) => x.situacao === "aguardando")) break;
        setEnviandoFila(true);
        await comTrava(async () => {
          const r = await enviarTudo(a, usuario.id, servidor, () => new Date().toISOString(), () => void atualizarFila());
          setSemRede(r.parou === "sem_rede");
          setSemSessao(r.parou === "sem_sessao");
          if (r.cadastros) await carregarCadastros();
          const aberto = agora.current.data;
          if (r.relatorios.includes(aberto)) {
            // a edicao que partiu da fila passa a valer em cima da versao que acabou de ser gravada
            if (base.current.dePendente) base.current = { valor: (await a.ler("dias", chaveDe(usuario.id, aberto)))?.dia.atualizadoEm ?? base.current.valor, dePendente: false };
            if (!agora.current.editando) setAviso("Relatório salvo.");
          }
          if (r.relatorios.includes(aberto) || r.fotos.includes(aberto)) await carregarDia(aberto, true);
          if (r.relatorios.length || r.fotos.length) await carregarMes(agora.current.mes);
        });
        await atualizarFila();
      } while (envio.current.denovo);
    } catch {
      setErro("Não foi possível ler o que está guardado neste aparelho. Feche e abra o Diário de novo.");
    } finally {
      envio.current.andando = false;
      setEnviandoFila(false);
    }
  }, [usuario.id, atualizarFila, carregarCadastros, carregarDia, carregarMes]);

  useEffect(() => {
    armazem().then((a) => setPermanente(a.permanente));
    carregarCadastros();
    enviarFila();
  }, [carregarCadastros, enviarFila]);

  useEffect(() => {
    carregarMes(mes);
  }, [mes, carregarMes]);

  useEffect(() => {
    carregarDia(data);
  }, [data, carregarDia]);

  // o sinal voltou, ou a pessoa voltou para o aplicativo: envia o que falta e, se nao houver edicao aberta, atualiza a tela
  useEffect(() => {
    const voltou = () => {
      if (document.visibilityState !== "visible") return;
      enviarFila();
      if (!agora.current.editando) carregarDia(agora.current.data, true);
    };
    const caiu = () => setSemRede(true);
    window.addEventListener("online", voltou);
    window.addEventListener("offline", caiu);
    document.addEventListener("visibilitychange", voltou);
    return () => {
      window.removeEventListener("online", voltou);
      window.removeEventListener("offline", caiu);
      document.removeEventListener("visibilitychange", voltou);
    };
  }, [enviarFila, carregarDia]);

  const temEsperando = fila.cadastros.length > 0 || [...fila.relatorios, ...fila.fotos].some((x) => x.situacao === "aguardando");
  useEffect(() => {
    if (!temEsperando || semSessao) return;
    const t = setInterval(() => document.visibilityState === "visible" && enviarFila(), REENVIO_MS);
    return () => clearInterval(t);
  }, [temEsperando, semSessao, enviarFila]);

  // rascunho: abrir a camera ou trocar de aplicativo pode fazer o celular fechar a pagina no meio do preenchimento
  const gravarRascunho = useCallback(async () => {
    const chave = chaveDe(usuario.id, data);
    await (await armazem()).gravar("rascunhos", { chave, usuario: usuario.id, data, rdo: form, base: base.current.valor, dePendente: base.current.dePendente, salvoEm: new Date().toISOString() });
  }, [usuario.id, data, form]);
  useEffect(() => {
    if (!editando || !alterado) return;
    const t = setTimeout(() => void gravarRascunho().catch(() => {}), 1000);
    const f = () => document.visibilityState === "hidden" && void gravarRascunho().catch(() => {});
    document.addEventListener("visibilitychange", f);
    return () => {
      clearTimeout(t);
      document.removeEventListener("visibilitychange", f);
    };
  }, [editando, alterado, gravarRascunho]);
  const apagarRascunho = useCallback(
    async (d: string) => {
      setRascunho(null);
      await (await armazem()).apagar("rascunhos", chaveDe(usuario.id, d)).catch(() => {});
    },
    [usuario.id]
  );

  // aviso do navegador ao fechar/recarregar com alteracoes nao salvas
  useEffect(() => {
    if (!alterado) return;
    const f = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, [alterado]);

  function sairDaEdicao() {
    agora.current.editando = false;
    setEditando(false);
    setAlterado(false);
  }

  function escolher(d: string) {
    setCalendarioAberto(false);
    if (d === data) return;
    if (alterado) {
      if (!window.confirm("Há alterações não salvas neste relatório. Sair sem salvar?")) return;
      apagarRascunho(data);
    }
    setAviso("");
    setVendoSistema(false);
    sairDaEdicao();
    setData(d);
    if (d.slice(0, 7) !== mes) setMes(d.slice(0, 7));
    // so' troca o endereco: o roteador do Next buscaria a pagina no servidor (e, sem internet, recarregaria a tela)
    window.history.replaceState(null, "", `/diario-obra-svpm?data=${d}`);
  }

  function mudar<K extends keyof Rdo>(k: K, v: Rdo[K]) {
    setForm((f) => ({ ...f, [k]: v }));
    setAlterado(true);
  }

  function editar() {
    if (!dia) return;
    setAviso("");
    setVendoSistema(false);
    base.current = pendente ? { valor: pendente.base, dePendente: true } : { valor: dia.rdo ? dia.atualizadoEm : null, dePendente: false };
    const atual = pendente?.rdo ?? dia.rdo;
    if (atual) setForm(prepararParaEdicao(atual));
    else {
      // dia novo: o cabecalho (cliente, obra, empresa) vem do ultimo relatorio e a folha segue a numeracao
      const ant = dia.anterior?.rdo;
      setForm(prepararParaEdicao({ ...rdoVazio(), cliente: ant?.cliente ?? "", obra: ant?.obra ?? "", empresa: ant?.empresa ?? "", folha: dia.folhaSugerida }));
    }
    setEditando(true);
    setAlterado(false);
  }

  function continuarRascunho() {
    if (!rascunho || !dia) return;
    // o rascunho partiu de um relatorio que estava na fila e ja' foi enviado: vale em cima da versao gravada
    base.current = rascunho.dePendente && !pendente ? { valor: dia.atualizadoEm, dePendente: false } : { valor: rascunho.base, dePendente: rascunho.dePendente };
    setForm(prepararParaEdicao(rascunho.rdo));
    setRascunho(null);
    setVendoSistema(false);
    setEditando(true);
    setAlterado(true);
  }

  function cancelar() {
    if (alterado && !window.confirm("Descartar as alterações feitas neste relatório?")) return;
    setForm(pendente?.rdo ?? dia?.rdo ?? rdoVazio());
    sairDaEdicao();
    setErro("");
    apagarRascunho(data);
  }

  function copiarDoAnterior() {
    const ant = dia?.anterior;
    if (!ant) return;
    setForm((f) =>
      prepararParaEdicao({
        ...f,
        cliente: f.cliente || ant.rdo.cliente,
        obra: f.obra || ant.rdo.obra,
        empresa: f.empresa || ant.rdo.empresa,
        equipe: ant.rdo.equipe.map((m) => ({ ...m })),
        inicioEfetivo: f.inicioEfetivo || ant.rdo.inicioEfetivo,
        fimEfetivo: f.fimEfetivo || ant.rdo.fimEfetivo,
        localTrabalho: f.localTrabalho || ant.rdo.localTrabalho,
        marcos: ant.rdo.marcos.map((m) => ({ ...m })),
        cotaUsada: f.cotaUsada || ant.rdo.cotaUsada,
        pontosApoio: ant.rdo.pontosApoio.map((p) => ({ ...p })),
      })
    );
    setAlterado(true);
    setAviso(`Equipe, jornada, local, marcos e pontos de apoio copiados do relatório de ${dataCurta(ant.data)}. Confira e salve.`);
  }

  async function salvar() {
    setErro("");
    setAviso("");
    const rdo = normalizarRdo(form);
    const problemas = problemasDoRdo(rdo);
    if (problemas.length) return setErro(problemas.join(" "));
    setSalvando(true);
    try {
      // primeiro no aparelho, depois no servidor: se a rede cair no meio, nada se perde
      await guardarRelatorio(await armazem(), { usuario: usuario.id, usuarioNome: usuario.nome, data, rdo, base: base.current.valor, versao: novoId(), agora: new Date().toISOString() });
    } catch {
      setSalvando(false);
      return setErro("Não foi possível guardar o relatório neste aparelho (sem espaço?). Libere espaço e toque em Salvar de novo.");
    }
    await apagarRascunho(data);
    setForm(rdo);
    sairDaEdicao();
    await atualizarFila();
    setSalvando(false);
    enviarFila();
  }

  async function adicionarArquivos(entrada: HTMLInputElement) {
    const lista = Array.from(entrada.files ?? []);
    entrada.value = "";
    if (!lista.length) return;
    setErro("");
    setPreparando(true);
    const recusados: string[] = [];
    try {
      const a = await armazem();
      for (const f of lista) {
        const p = await prepararArquivo(f);
        if (p.conteudo.byteLength > 15 * 1024 * 1024) {
          recusados.push(`${f.name}: arquivo maior que 15 MB.`);
          continue;
        }
        const chave = novoId();
        await a.gravar("arquivos", { chave, conteudo: p.conteudo });
        await a.gravar("fotos", { chave, usuario: usuario.id, usuarioNome: usuario.nome, data, nome: p.nome, tipo: p.tipo, bytes: p.conteudo.byteLength, legenda: legenda.trim(), guardadoEm: new Date().toISOString(), situacao: "aguardando" });
      }
      if (!recusados.length) setLegenda("");
    } catch {
      recusados.push("Não foi possível guardar os arquivos neste aparelho (sem espaço?).");
    }
    setPreparando(false);
    if (recusados.length) setErro(recusados.join(" "));
    await atualizarFila();
    enviarFila();
  }

  async function removerAnexo(a: Anexo) {
    if (!window.confirm(`Remover "${a.nome}" deste relatório?`)) return;
    const r = await chamar(`${API}/${data}/anexos/${a.id}`, { method: "DELETE" });
    if (!r) return setErro("Sem internet: para remover um arquivo que já está no sistema é preciso conexão.");
    if (!r.ok) setErro(r.json?.error || "Não foi possível remover o arquivo.");
    await carregarDia(data, true);
    carregarMes(mes);
  }

  async function removerFotoPendente(chave: string) {
    if (!window.confirm("Remover este arquivo? Ele ainda não foi enviado.")) return;
    const a = await armazem();
    await a.apagar("fotos", chave);
    await a.apagar("arquivos", chave);
    await atualizarFila();
  }

  async function reenviarFoto(chave: string) {
    await (await armazem()).atualizar("fotos", chave, (f) => f && { ...f, situacao: "aguardando", erro: undefined });
    enviarFila();
  }

  async function resolverPendente(como: "meu" | "sistema" | "de_novo") {
    if (!pendente) return;
    const a = await armazem();
    setVendoSistema(false);
    if (como === "sistema") {
      if (!window.confirm("Descartar a sua versão deste relatório? Ela será apagada deste aparelho.")) return;
      const doSistema = pendente.doServidor ?? dia;
      await a.apagar("relatorios", pendente.chave);
      if (doSistema) setDia(doSistema);
      setForm(doSistema?.rdo ?? rdoVazio());
      await atualizarFila();
      return;
    }
    if (como === "meu") await ficarComOMeu(a, pendente.chave);
    else await a.atualizar("relatorios", pendente.chave, (i) => i && { ...i, situacao: "aguardando", erro: undefined });
    setForm(pendente.rdo);
    enviarFila();
  }

  function verSistema(v: boolean) {
    setVendoSistema(v);
    if (pendente) setForm((v ? pendente.doServidor?.rdo : pendente.rdo) ?? rdoVazio());
  }

  const podeEditar = !!dia?.podeEditar;
  const temRelatorio = !!dia?.rdo || !!pendente;
  const emConflito = pendente?.situacao === "conflito";
  const totalArquivos = (dia?.anexos.length ?? 0) + fotosPendentes.length;
  const horasDoDia = duracao(form.inicioEfetivo, form.fimEfetivo);
  const equipeVisivel = editando ? form.equipe : form.equipe.filter((m) => Object.values(m).some(Boolean));
  const gradeEquipe = editando ? "md:grid-cols-[40px_1fr_26%_11%_11%_40px]" : "md:grid-cols-[40px_1fr_26%_11%_11%]";
  const mudarMembro = (i: number, k: keyof MembroEquipe, v: string) => definirMembro(i, { [k]: v });
  // atualizacao funcional: tambem e' chamada depois que a janela de cadastros fecha (o `form` daqui pode estar velho)
  function definirMembro(i: number, patch: Partial<MembroEquipe>) {
    setForm((f) => ({ ...f, equipe: f.equipe.map((m, j) => (j === i ? { ...m, ...patch } : m)) }));
    setAlterado(true);
  }
  // escolher a pessoa traz a funcao padrao dela (se tiver); trocar a funcao depois continua livre
  function escolherPessoa(i: number, nome: string) {
    const p = cadastros.PESSOA.find((x) => x.nome === nome);
    definirMembro(i, p?.funcao ? { nome, funcao: p.funcao } : { nome });
  }

  return (
    <div className="mx-auto max-w-[1400px] space-y-4 sm:space-y-5 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-dark">Diário de obra · Topografia</p>
          <h1 className="text-xl font-semibold sm:text-2xl text-gray-900">Diário de Obra SVPM</h1>
          <p className="mt-1 hidden max-w-3xl text-[14px] text-gray-500 sm:block">Escolha o dia no calendário para ver ou preencher o RDO. Modelo DOTP · Instrução de trabalho IT 1.3 · revisão 02.</p>
        </div>
        <button
          type="button"
          onClick={() => setJanela({ tipo: "CLIENTE" })}
          className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-soft hover:border-brand/40 hover:text-brand-dark"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6h16M4 12h16M4 18h10" /></svg>
          Cadastros<span className="hidden sm:inline">(clientes, obras, empresas e equipe)</span>
        </button>
      </header>

      <FaixaEnvio fila={fila} semRede={semRede} semSessao={semSessao} enviando={enviandoFila} permanente={permanente} escolher={escolher} enviar={() => { enviarFila(); if (!editando) carregarDia(data, true); }} />

      {janela && (
        <JanelaCadastros
          tipoInicial={janela.tipo}
          cadastros={cadastros}
          podeEditar={podeEditar}
          atualizar={(c) => {
            setCadastros(c);
            armazem().then((a) => a.gravar("cadastros", { chave: chaveDe(usuario.id), usuario: usuario.id, cadastros: c })).catch(() => {});
          }}
          guardarNoAparelho={async (c) => {
            await (await armazem()).gravar("novosCadastros", { ...c, chave: novoId(), usuario: usuario.id, guardadoEm: new Date().toISOString() });
            setSemRede(true);
            await atualizarFila();
          }}
          fechar={() => setJanela(null)}
          aoCadastrar={janela.aoCadastrar}
        />
      )}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="lg:sticky lg:top-4">
          {/* no celular o calendario fica recolhido: o relatorio do dia aparece logo de cara */}
          <button
            type="button"
            onClick={() => setCalendarioAberto((v) => !v)}
            aria-expanded={calendarioAberto}
            className="flex w-full items-center justify-between rounded-2xl border border-gray-100 bg-white px-4 py-3 text-sm font-semibold text-gray-800 shadow-soft lg:hidden"
          >
            <span>📅 Calendário · {nomeDoMes(mes)}</span>
            <span className="text-xs font-medium text-brand-dark">{calendarioAberto ? "Fechar" : "Escolher dia"}</span>
          </button>
          <div className={`${calendarioAberto ? "mt-2 block" : "hidden"} lg:mt-0 lg:block`}>
            <Calendario mes={mes} setMes={setMes} selecionado={data} escolher={escolher} dias={dias} esperando={esperando} />
          </div>
        </aside>

        <main className="min-w-0 space-y-4">
          {/* cabecalho do dia */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-100 bg-white px-3 py-3 shadow-soft sm:px-5 sm:py-4">
            <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-start sm:gap-3">
              <button type="button" onClick={() => escolher(somarDias(data, -1))} className="shrink-0 rounded-lg border border-gray-200 px-3.5 py-2 text-gray-500 hover:bg-gray-50" aria-label="Dia anterior">‹</button>
              <div className="min-w-0 text-center sm:text-left">
                <p className="text-base font-semibold text-gray-900 sm:text-lg">{dataLonga(data)}</p>
                <p className="text-xs text-gray-500">
                  {carregando
                    ? "Carregando…"
                    : pendente
                    ? `Folha ${pendente.rdo.folha || "—"} · guardado neste aparelho em ${dataHora(pendente.guardadoEm)}`
                    : temRelatorio
                    ? `Folha ${dia?.rdo?.folha || "—"} · última alteração por ${dia?.atualizadoPorNome ?? "—"} em ${dia?.atualizadoEm ? dataHora(dia.atualizadoEm) : "—"}`
                    : "Ainda não há relatório para este dia."}
                </p>
              </div>
              <button type="button" onClick={() => escolher(somarDias(data, 1))} className="shrink-0 rounded-lg border border-gray-200 px-3.5 py-2 text-gray-500 hover:bg-gray-50" aria-label="Próximo dia">›</button>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                emConflito || pendente?.situacao === "recusado" ? "bg-red-100 text-red-800" : editando || pendente ? "bg-amber-100 text-amber-800" : temRelatorio ? "bg-brand/10 text-brand-dark" : "bg-gray-100 text-gray-500"
              }`}
            >
              {editando ? (alterado ? "Editando · não salvo" : "Editando") : emConflito ? "Duas versões" : pendente?.situacao === "recusado" ? "Não enviado" : pendente ? (enviandoFila ? "Enviando…" : "Salvo no aparelho · falta enviar") : temRelatorio ? "Salvo" : "Sem relatório"}
            </span>
          </div>

          {aviso && <p className="rounded-xl border border-brand/30 bg-brand/5 px-4 py-2.5 text-sm text-brand-dark">{aviso}</p>}
          {erro && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{erro}</p>}

          {pendente && !editando && (
            <AvisoDoDia pendente={pendente} vendoSistema={vendoSistema} verSistema={verSistema} ficarComMeu={() => resolverPendente("meu")} descartarMeu={() => resolverPendente("sistema")} tentarDeNovo={() => resolverPendente("de_novo")} />
          )}
          {rascunho && dia && !editando && podeEditar && !mesmoRdo(rascunho.rdo, pendente?.rdo ?? dia.rdo) && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-sm text-sky-900">
              <span className="min-w-0 flex-1 basis-56">Você tem um preenchimento não salvo deste dia, de {dataHora(rascunho.salvoEm)}.</span>
              <span className="flex gap-2">
                <button type="button" onClick={continuarRascunho} className="rounded-lg bg-sky-700 px-3 py-2 text-xs font-semibold text-white">Continuar</button>
                <button type="button" onClick={() => window.confirm("Descartar o preenchimento não salvo?") && apagarRascunho(data)} className="rounded-lg border border-sky-300 bg-white px-3 py-2 text-xs font-semibold text-sky-800">Descartar</button>
              </span>
            </div>
          )}
          {soNoServidor && semRede && !pendente && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">Já existe um relatório deste dia no sistema, mas ele não está neste aparelho. Conecte-se para ver; se preencher agora, o sistema vai pedir para escolher entre as duas versões.</p>
          )}

          {!carregando && dia && !temRelatorio && !editando && !totalArquivos ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand/10 text-2xl">📋</span>
              <p className="text-base font-semibold text-gray-800">Nenhum RDO em {dataCurta(data)}</p>
              <p className="max-w-md text-sm text-gray-500">
                {podeEditar
                  ? dia.anterior
                    ? `Ao preencher, cliente, obra e empresa vêm do relatório de ${dataCurta(dia.anterior.data)}; você também pode copiar equipe e marcos.`
                    : "Preencha o relatório deste dia: tempo, equipe, atividades, marcos, pontos de apoio, ocorrências e fotos."
                  : "Seu acesso a este módulo é só de consulta."}
              </p>
              {podeEditar && (
                <button type="button" onClick={editar} className="mt-1 rounded-xl bg-gradient-to-r from-brand to-brand-dark px-5 py-2.5 text-sm font-semibold text-white shadow-soft hover:opacity-95">
                  Preencher relatório do dia
                </button>
              )}
            </div>
          ) : carregando && !dia ? (
            <p className="rounded-2xl border border-gray-100 bg-white px-5 py-10 text-center text-sm text-gray-500 shadow-soft">Carregando relatório…</p>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (editando) salvar();
              }}
              className={`space-y-4 ${carregando ? "opacity-60" : ""}`}
            >
              {editando && dia?.anterior && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-sm text-sky-900">
                  <span>Mesma equipe e mesmos marcos do relatório de {dataCurta(dia.anterior.data)}?</span>
                  <button type="button" onClick={copiarDoAnterior} className="rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100">
                    Copiar do dia {dataCurta(dia.anterior.data).slice(0, 5)}
                  </button>
                </div>
              )}

              <Bloco numero={1} titulo="Identificação" ajuda="Cliente, obra e empresa do RDO">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-6">
                  <label className="block xl:col-span-3">
                    <Rotulo>Cliente</Rotulo>
                    <ListaCadastro
                      rotulo="Cliente"
                      valor={form.cliente}
                      opcoes={cadastros.CLIENTE}
                      mudar={(v) => mudar("cliente", v)}
                      editando={editando}
                      vazio="Escolha o cliente"
                      podeCadastrar={podeEditar}
                      aoCadastrar={() => setJanela({ tipo: "CLIENTE", aoCadastrar: (c) => mudar("cliente", c.nome) })}
                    />
                  </label>
                  <label className="block xl:col-span-3">
                    <Rotulo>Obra</Rotulo>
                    <ListaCadastro
                      rotulo="Obra"
                      valor={form.obra}
                      opcoes={cadastros.OBRA}
                      mudar={(v) => mudar("obra", v)}
                      editando={editando}
                      vazio="Escolha a obra"
                      podeCadastrar={podeEditar}
                      aoCadastrar={() => setJanela({ tipo: "OBRA", aoCadastrar: (c) => mudar("obra", c.nome) })}
                    />
                  </label>
                  <label className="block xl:col-span-3">
                    <Rotulo>Empresa</Rotulo>
                    <ListaCadastro
                      rotulo="Empresa"
                      valor={form.empresa}
                      opcoes={cadastros.EMPRESA}
                      mudar={(v) => mudar("empresa", v)}
                      editando={editando}
                      vazio="Escolha a empresa"
                      podeCadastrar={podeEditar}
                      aoCadastrar={() => setJanela({ tipo: "EMPRESA", aoCadastrar: (c) => mudar("empresa", c.nome) })}
                    />
                  </label>
                  <label className="block xl:col-span-1">
                    <Rotulo>Folha</Rotulo>
                    <input value={form.folha} onChange={(e) => mudar("folha", e.target.value)} disabled={!editando} placeholder="—" className={campoCls} />
                  </label>
                  <div className="xl:col-span-2">
                    <Rotulo>Data</Rotulo>
                    <p className="rounded-lg border border-gray-100 bg-gray-50/70 px-3 py-2 text-sm font-medium text-gray-800">{dataCurta(data)}</p>
                  </div>
                </div>
              </Bloco>

              <Bloco numero={2} titulo="Tempo" ajuda="Condição do tempo em cada período">
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  <div>
                    <Rotulo>Manhã</Rotulo>
                    <EscolhaTempo valor={form.tempoManha} mudar={(v) => mudar("tempoManha", v)} editando={editando} />
                  </div>
                  <div>
                    <Rotulo>Tarde</Rotulo>
                    <EscolhaTempo valor={form.tempoTarde} mudar={(v) => mudar("tempoTarde", v)} editando={editando} />
                  </div>
                </div>
              </Bloco>

              <Bloco numero={3} titulo="Equipe e jornada" ajuda="Nomes completos, função e horas de cada pessoa">
                <div className="mb-4 grid gap-4 sm:grid-cols-3">
                  <label className="block">
                    <Rotulo>Início efetivo</Rotulo>
                    <CampoHora valor={form.inicioEfetivo} mudar={(v) => mudar("inicioEfetivo", v)} editando={editando} />
                  </label>
                  <label className="block">
                    <Rotulo>Fim efetivo</Rotulo>
                    <CampoHora valor={form.fimEfetivo} mudar={(v) => mudar("fimEfetivo", v)} editando={editando} />
                  </label>
                  <div>
                    <Rotulo>Jornada</Rotulo>
                    <p className="rounded-lg border border-gray-100 bg-gray-50/70 px-3 py-2 text-sm font-semibold tabular-nums text-gray-800">{horasDoDia ? `${horasDoDia} h` : "—"}</p>
                  </div>
                </div>
                {!editando && !equipeVisivel.length ? (
                  <p className="rounded-lg border border-dashed border-gray-200 px-3 py-3 text-center text-sm text-gray-400">Equipe não informada</p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-gray-100">
                    <div className="text-sm md:min-w-[520px]">
                      <div className={`hidden bg-gray-50 text-[11px] font-semibold uppercase tracking-wide text-gray-500 md:grid ${gradeEquipe}`}>
                        <span className="px-3 py-2">#</span>
                        <span className="px-3 py-2">Nome completo</span>
                        <span className="px-3 py-2">Função</span>
                        <span className="px-3 py-2" title="Hora normal">H.N.</span>
                        <span className="px-3 py-2" title="Hora extra">H.E.</span>
                      </div>
                      <div className="divide-y divide-gray-100">
                        {equipeVisivel.map((m, i) => (
                          <div key={i} className={`relative grid grid-cols-2 gap-x-3 gap-y-2 p-3 md:items-center md:gap-0 md:p-0 ${gradeEquipe}`}>
                            <span className="col-span-2 text-xs font-semibold text-gray-400 md:col-span-1 md:px-3 md:font-normal"><span className="md:hidden">Pessoa </span>{i + 1}</span>
                            <div className="col-span-2 font-medium md:col-span-1 md:px-1 md:py-0.5">
                              <RotuloCelular>Nome completo</RotuloCelular>
                              <ListaCadastro
                                compacto
                                rotulo={`Nome da pessoa ${i + 1}`}
                                valor={m.nome}
                                opcoes={cadastros.PESSOA}
                                mudar={(v) => escolherPessoa(i, v)}
                                editando={editando}
                                vazio="Escolha a pessoa"
                                bloqueados={form.equipe.filter((_, j) => j !== i).map((x) => x.nome).filter(Boolean)}
                                podeCadastrar={podeEditar}
                                aoCadastrar={() => setJanela({ tipo: "PESSOA", aoCadastrar: (c) => definirMembro(i, c.funcao ? { nome: c.nome, funcao: c.funcao } : { nome: c.nome }) })}
                              />
                            </div>
                            <div className="col-span-2 md:col-span-1 md:px-1 md:py-0.5">
                              <RotuloCelular>Função</RotuloCelular>
                              <ListaCadastro
                                compacto
                                rotulo={`Função da pessoa ${i + 1}`}
                                valor={m.funcao}
                                opcoes={cadastros.FUNCAO}
                                mudar={(v) => definirMembro(i, { funcao: v })}
                                editando={editando}
                                vazio="Escolha a função"
                                podeCadastrar={podeEditar}
                                aoCadastrar={() => setJanela({ tipo: "FUNCAO", aoCadastrar: (c) => definirMembro(i, { funcao: c.nome }) })}
                              />
                            </div>
                            <label className="block md:px-1 md:py-0.5">
                              <RotuloCelular>Hora normal</RotuloCelular>
                              <input value={m.horasNormais} aria-label={`Hora normal da pessoa ${i + 1}`} disabled={!editando} onChange={(e) => mudarMembro(i, "horasNormais", e.target.value)} placeholder={editando ? "08:00" : ""} className={`${celulaCls} tabular-nums`} />
                            </label>
                            <label className="block md:px-1 md:py-0.5">
                              <RotuloCelular>Hora extra</RotuloCelular>
                              <input value={m.horasExtras} aria-label={`Hora extra da pessoa ${i + 1}`} disabled={!editando} onChange={(e) => mudarMembro(i, "horasExtras", e.target.value)} placeholder={editando ? "00:00" : ""} className={`${celulaCls} tabular-nums`} />
                            </label>
                            {editando && (
                              <span className="absolute right-1 top-1 md:static md:text-center"><BotaoRemover onClick={() => mudar("equipe", form.equipe.filter((_, j) => j !== i))} /></span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                    {editando && (
                      <button type="button" onClick={() => mudar("equipe", [...form.equipe, membroVazio()])} className="w-full border-t border-gray-100 px-3 py-3 text-left text-xs font-medium text-brand-dark hover:bg-brand/5 md:py-2">
                        + Adicionar pessoa
                      </button>
                    )}
                  </div>
                )}
                <p className="mt-2 text-[11px] text-gray-400">Siglas: H.N. = hora normal · H.E. = hora extra</p>
              </Bloco>

              <Bloco numero={4} titulo="Local e atividades" ajuda="Onde a equipe trabalhou e o que foi executado">
                <div className="grid grid-cols-1 gap-4">
                  <label className="block">
                    <Rotulo>Local de trabalho efetivo</Rotulo>
                    <Texto valor={form.localTrabalho} mudar={(v) => mudar("localTrabalho", v)} editando={editando} linhas={2} placeholder="Frente de serviço, trecho, estaca, área…" />
                  </label>
                  <label className="block">
                    <Rotulo>Atividades executadas</Rotulo>
                    <Texto valor={form.atividades} mudar={(v) => mudar("atividades", v)} editando={editando} linhas={6} placeholder="Uma atividade por linha: locação, levantamento planialtimétrico, nivelamento…" />
                  </label>
                </div>
              </Bloco>

              <Bloco numero={5} titulo="Topografia" ajuda="Marco topográfico utilizado, cota usada e pontos de apoio">
                <div className="space-y-5">
                  <div>
                    <Rotulo>Marco topográfico utilizado</Rotulo>
                    <TabelaPontos linhas={form.marcos} mudar={(l) => mudar("marcos", l)} editando={editando} vazio="Nenhum marco informado" />
                  </div>
                  <div>
                    <Rotulo>Cota usada</Rotulo>
                    <div className="flex flex-wrap gap-2">
                      {COTAS_USADAS.map((c) => {
                        const ativo = form.cotaUsada === c.valor;
                        return (
                          <button
                            key={c.valor}
                            type="button"
                            disabled={!editando}
                            aria-pressed={ativo}
                            onClick={() => mudar("cotaUsada", ativo ? "" : c.valor)}
                            className={`flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition ${
                              ativo ? "border-brand bg-brand/10 text-brand-dark" : editando ? "border-gray-200 bg-white text-gray-600 hover:border-brand/40" : "border-gray-100 bg-gray-50/70 text-gray-300"
                            } ${editando ? "" : "cursor-default"}`}
                          >
                            <span className={`flex h-4 w-4 items-center justify-center rounded-full border ${ativo ? "border-brand" : "border-gray-300"}`}>{ativo && <span className="h-2 w-2 rounded-full bg-brand" />}</span>
                            {c.rotulo}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <Rotulo>Pontos de apoio</Rotulo>
                    <TabelaPontos linhas={form.pontosApoio} mudar={(l) => mudar("pontosApoio", l)} editando={editando} vazio="Nenhum ponto de apoio informado" />
                  </div>
                </div>
              </Bloco>

              <Bloco numero={6} titulo="Ocorrências e horas não trabalhadas">
                <div className="grid grid-cols-1 gap-4">
                  <label className="block">
                    <Rotulo>Ocorrências</Rotulo>
                    <Texto valor={form.ocorrencias} mudar={(v) => mudar("ocorrencias", v)} editando={editando} placeholder="Acidentes, interferências, equipamentos com defeito, visitas…" />
                  </label>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-[180px_minmax(0,1fr)]">
                    <label className="block">
                      <Rotulo>Horas não trabalhadas</Rotulo>
                      <CampoHora valor={form.horasNaoTrabalhadas} mudar={(v) => mudar("horasNaoTrabalhadas", v)} editando={editando} />
                    </label>
                    <label className="block">
                      <Rotulo>Motivo</Rotulo>
                      <Texto valor={form.motivoHorasNaoTrab} mudar={(v) => mudar("motivoHorasNaoTrab", v)} editando={editando} linhas={2} placeholder="Chuva, falta de liberação da área, aguardando cliente…" />
                    </label>
                  </div>
                </div>
              </Bloco>

              <Bloco numero={7} titulo="Observações e recomendações">
                <Texto valor={form.observacoes} mudar={(v) => mudar("observacoes", v)} editando={editando} linhas={4} placeholder="Recomendações ao cliente, pendências para o próximo dia…" />
                {/* relatorios de antes de 18/12/2026 podem ter o campo que saiu da folha: so' leitura */}
                {dia?.legado?.materialRecebido && (
                  <p className="mt-3 whitespace-pre-wrap rounded-lg border border-gray-100 bg-gray-50/70 px-3 py-2 text-xs text-gray-500">
                    <span className="font-semibold">Material recebido ou retirado (registro antigo): </span>
                    {dia.legado.materialRecebido}
                  </p>
                )}
              </Bloco>

              <Bloco
                numero={8}
                titulo="Croqui e registro fotográfico"
                ajuda="Fotos (JPG ou PNG) e croquis (imagem ou PDF), até 15 MB cada. Entram na hora, sem precisar salvar; sem internet, ficam no aparelho até o sinal voltar."
                acao={totalArquivos ? <span className="text-xs text-gray-500">{totalArquivos} {totalArquivos === 1 ? "arquivo" : "arquivos"}</span> : undefined}
              >
                {podeEditar && (
                  <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-brand/40 bg-brand/[0.03] p-3">
                    <input value={legenda} onChange={(e) => setLegenda(e.target.value)} placeholder="Legenda (opcional): ex. vista do marco M-02" className={`${campoCls} min-w-[220px] flex-1`} />
                    <input ref={arquivoRef} type="file" multiple accept="image/jpeg,image/png,application/pdf" className="hidden" onChange={(e) => adicionarArquivos(e.target)} />
                    <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => adicionarArquivos(e.target)} />
                    {/* so' em tela de toque: abre a camera direto */}
                    <button type="button" disabled={preparando} onClick={() => cameraRef.current?.click()} className="hidden flex-1 basis-32 items-center justify-center rounded-lg bg-brand-dark px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 [@media(pointer:coarse)]:inline-flex">
                      {preparando ? "Preparando…" : "📷 Tirar foto"}
                    </button>
                    <button type="button" disabled={preparando} onClick={() => arquivoRef.current?.click()} className="flex-1 basis-32 rounded-lg border border-brand bg-white px-4 py-2.5 text-sm font-semibold text-brand-dark hover:bg-brand/10 disabled:opacity-50 sm:flex-none sm:basis-auto">
                      {preparando ? "Preparando…" : "🖼️ Escolher fotos ou croqui"}
                    </button>
                  </div>
                )}
                {!totalArquivos ? (
                  <p className="rounded-lg border border-dashed border-gray-200 px-3 py-3 text-center text-sm text-gray-400">Nenhuma foto ou croqui neste dia</p>
                ) : (
                  <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                    {fotosPendentes.map((f) => (
                      <MiniaturaPendente key={f.chave} foto={f} remover={() => removerFotoPendente(f.chave)} tentarDeNovo={() => reenviarFoto(f.chave)} />
                    ))}
                    {dia?.anexos.map((a) => {
                      const url = `/api/diario-obra-svpm/${data}/anexos/${a.id}`;
                      return (
                        <li key={a.id} className="group overflow-hidden rounded-xl border border-gray-100 bg-gray-50">
                          <a href={url} target="_blank" rel="noreferrer" className="block aspect-[4/3] bg-gray-100">
                            {a.tipo.startsWith("image/") ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img key={semRede ? "sem-rede" : "com-rede"} src={url} alt={`${a.legenda || a.nome}${semRede ? " (precisa de internet para ver)" : ""}`} loading="lazy" className="h-full w-full object-cover text-xs text-gray-500 transition group-hover:scale-[1.02]" />
                            ) : (
                              <span className="flex h-full w-full flex-col items-center justify-center gap-1 text-gray-500">
                                <span className="text-3xl">📄</span>
                                <span className="text-xs font-semibold">PDF</span>
                              </span>
                            )}
                          </a>
                          <div className="flex items-start justify-between gap-1 p-2">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-medium text-gray-800" title={a.legenda || a.nome}>{a.legenda || a.nome}</p>
                              <p className="truncate text-[11px] text-gray-400">{tamanho(a.bytes)}{a.criadoPorNome ? ` · ${a.criadoPorNome.split(" ")[0]}` : ""}</p>
                            </div>
                            {podeEditar && <BotaoRemover onClick={() => removerAnexo(a)} />}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Bloco>

              <Bloco numero={9} titulo="Assinaturas" ajuda="Responsáveis que assinam o RDO (1ª via: cliente · 2ª via: escritório · 3ª via: obra)">
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  <AssinaturaDesenhada
                    key={`consominas-${data}`}
                    titulo="Assinatura Consominas"
                    valor={form.assinaturaConsominasImg}
                    mudar={(v) => mudar("assinaturaConsominasImg", v)}
                    editando={editando}
                    nomeAntigo={dia?.legado?.assinaturaConsominas}
                  />
                  <AssinaturaDesenhada
                    key={`cliente-${data}`}
                    titulo="Assinatura do cliente"
                    valor={form.assinaturaClienteImg}
                    mudar={(v) => mudar("assinaturaClienteImg", v)}
                    editando={editando}
                    nomeAntigo={dia?.legado?.assinaturaCliente}
                  />
                </div>
                {editando && <p className="mt-2 text-[11px] text-gray-400">Desenhe com o dedo na tela ou com o mouse (segurando o botão). A assinatura é gravada ao tocar em Salvar.</p>}
              </Bloco>

              {/* fim do relatorio: Editar e Salvar (fica preso ao pe da tela enquanto o relatorio esta aberto) */}
              <div className="sticky bottom-0 sm:bottom-3 z-10 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-gray-200 bg-white/95 px-3 py-2.5 shadow-elevated sm:gap-3 sm:px-5 sm:py-3 backdrop-blur">
                <p className={`text-xs text-gray-500 ${podeEditar ? "hidden sm:block" : ""}`}>
                  {emConflito && !editando
                    ? "Escolha qual versão fica antes de editar."
                    : editando
                    ? alterado
                      ? "Há alterações não salvas."
                      : "Modo edição: altere os campos e clique em Salvar."
                    : podeEditar
                    ? "Relatório em modo consulta. Clique em Editar para alterar."
                    : "Seu acesso a este módulo é só de consulta."}
                </p>
                <div className="flex w-full items-center gap-2 max-sm:[&>button]:flex-1 max-sm:[&>button]:px-2 max-sm:[&>button]:py-3 sm:w-auto">
                  {editando && (
                    <button type="button" onClick={cancelar} disabled={salvando} className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50">
                      Cancelar
                    </button>
                  )}
                  {podeEditar && (
                    <button
                      type="button"
                      onClick={editar}
                      disabled={editando || carregando || emConflito}
                      className="rounded-xl border border-brand px-5 py-2 text-sm font-semibold text-brand-dark transition hover:bg-brand/10 disabled:cursor-not-allowed disabled:border-gray-200 disabled:text-gray-300 disabled:hover:bg-transparent"
                    >
                      ✏️ Editar
                    </button>
                  )}
                  {podeEditar && (
                    <button
                      type="submit"
                      disabled={!editando || salvando}
                      className="rounded-xl bg-gradient-to-r from-brand to-brand-dark px-6 py-2 text-sm font-semibold text-white shadow-soft transition hover:opacity-95 disabled:cursor-not-allowed disabled:from-gray-200 disabled:to-gray-200 disabled:text-gray-400 disabled:shadow-none"
                    >
                      {salvando ? "Salvando…" : "💾 Salvar"}
                    </button>
                  )}
                </div>
              </div>
            </form>
          )}
        </main>
      </div>
    </div>
  );
}
