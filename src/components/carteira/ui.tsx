"use client";

// Pecas visuais da Carteira de projetos (campos, chips, gaveta, dialogo, seletor de pessoa, cartao do item). Nada de regra aqui: regras em src/lib/carteira.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { chaveTexto, dataBr, dataIso, diaMes, prazoEfetivo, type Contexto } from "@/lib/carteira/regras";
import { ROTULO_TIPO, type Horizonte, type PessoaCarteira } from "@/lib/carteira/tipos";

export const entrada = "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-brand disabled:bg-gray-50 disabled:text-gray-500";
export const entradaCelula =
  "w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 py-1 text-[13px] text-gray-900 outline-none placeholder:text-gray-400 hover:border-gray-200 focus:border-brand focus:bg-white disabled:text-gray-700 disabled:hover:border-transparent";
export const botao =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[13px] font-medium text-gray-700 shadow-sm transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50";
export const botaoPrimario =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand-dark px-3.5 py-1.5 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#006a62] disabled:cursor-not-allowed disabled:opacity-50";

// horizontes: o texto branco sobre cada cor passa de 4,5:1 (conferido por calculo)
export const COR_HORIZONTE: Record<Horizonte, { hex: string; fundo: string; suave: string; texto: string; borda: string; titulo: string; legenda: string }> = {
  H1: { hex: "#007a71", fundo: "bg-[#007a71]", suave: "bg-[#e6f7f6]", texto: "text-[#006a62]", borda: "border-[#007a71]", titulo: "Agora", legenda: "Núcleo do negócio: executar" },
  H2: { hex: "#2563eb", fundo: "bg-[#2563eb]", suave: "bg-blue-50", texto: "text-blue-700", borda: "border-blue-600", titulo: "Próximos", legenda: "Em desenvolvimento: preparar" },
  H3: { hex: "#7c3aed", fundo: "bg-[#7c3aed]", suave: "bg-violet-50", texto: "text-violet-700", borda: "border-violet-600", titulo: "Futuro", legenda: "Ideias: explorar" },
};

export type TomChip = "cinza" | "verde" | "ambar" | "vermelho" | "azul" | "violeta" | "teal";
const TONS: Record<TomChip, string> = {
  cinza: "bg-gray-100 text-gray-700",
  verde: "bg-emerald-50 text-emerald-700",
  ambar: "bg-amber-50 text-amber-800",
  vermelho: "bg-rose-50 text-rose-700",
  azul: "bg-blue-50 text-blue-700",
  violeta: "bg-violet-50 text-violet-700",
  teal: "bg-[#e6f7f6] text-[#006a62]",
};

export function Chip({ tom = "cinza", children, titulo }: { tom?: TomChip; children: ReactNode; titulo?: string }) {
  return (
    <span title={titulo} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${TONS[tom]}`}>
      {children}
    </span>
  );
}

export function Campo({ rotulo, children, dica, className = "" }: { rotulo: string; children: ReactNode; dica?: string; className?: string }) {
  return (
    <div className={className}>
      <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-gray-500">{rotulo}</span>
      {children}
      {dica ? <span className="mt-1 block text-[11px] text-gray-400">{dica}</span> : null}
    </div>
  );
}

export function Secao({ titulo, acao, children, className = "" }: { titulo: ReactNode; acao?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-gray-200 bg-white shadow-soft ${className}`}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
        <h2 className="text-[14px] font-semibold text-gray-900">{titulo}</h2>
        {acao}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Vazio({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-gray-200 bg-white/60 px-4 py-6 text-center text-[13px] text-gray-500">{children}</div>;
}

function useTeclaEsc(ativo: boolean, aoFechar: () => void) {
  useEffect(() => {
    if (!ativo) return;
    const f = (e: KeyboardEvent) => {
      if (e.key === "Escape") aoFechar();
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [ativo, aoFechar]);
}

export function Gaveta({ titulo, subtitulo, aoFechar, children }: { titulo: ReactNode; subtitulo?: ReactNode; aoFechar: () => void; children: ReactNode }) {
  useTeclaEsc(true, aoFechar);
  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/30" onClick={aoFechar} />
      <aside className="relative flex h-full w-full max-w-xl flex-col bg-white shadow-elevated">
        <header className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="text-lg font-semibold text-gray-900">{titulo}</div>
            {subtitulo ? <div className="mt-0.5 text-[13px] text-gray-500">{subtitulo}</div> : null}
          </div>
          <button type="button" onClick={aoFechar} aria-label="Fechar" className="rounded-lg px-2 py-1 text-xl leading-none text-gray-500 hover:bg-gray-100">
            ×
          </button>
        </header>
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">{children}</div>
      </aside>
    </div>
  );
}

export function Dialogo({ titulo, aoFechar, children, rodape, largura = "max-w-lg" }: { titulo: string; aoFechar: () => void; children: ReactNode; rodape?: ReactNode; largura?: string }) {
  useTeclaEsc(true, aoFechar);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3" role="dialog" aria-modal="true" aria-label={titulo}>
      <div className="absolute inset-0 bg-black/30" onClick={aoFechar} />
      <div className={`relative flex max-h-[92vh] w-full ${largura} flex-col rounded-2xl bg-white shadow-elevated`}>
        <header className="flex items-center justify-between gap-3 border-b border-gray-100 px-5 py-3.5">
          <h2 className="text-base font-semibold text-gray-900">{titulo}</h2>
          <button type="button" onClick={aoFechar} aria-label="Fechar" className="rounded-lg px-2 py-1 text-xl leading-none text-gray-500 hover:bg-gray-100">
            ×
          </button>
        </header>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">{children}</div>
        {rodape ? <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-gray-100 px-5 py-3">{rodape}</footer> : null}
      </div>
    </div>
  );
}

export function iniciais(nome: string): string {
  const p = nome.trim().split(/\s+/).filter(Boolean);
  if (!p.length) return "?";
  return (p[0].charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : "")).toUpperCase();
}

export function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? nome;
}

export function AvatarMini({ pessoa, tamanho = 22 }: { pessoa: PessoaCarteira | null | undefined; tamanho?: number }) {
  if (!pessoa) {
    return (
      <span
        className="inline-flex shrink-0 items-center justify-center rounded-full border border-dashed border-gray-300 text-gray-400"
        style={{ width: tamanho, height: tamanho, fontSize: Math.round(tamanho * 0.45) }}
        aria-hidden="true"
      >
        ?
      </span>
    );
  }
  return (
    <span
      title={pessoa.nome}
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
      style={{ width: tamanho, height: tamanho, backgroundColor: pessoa.cor, fontSize: Math.round(tamanho * 0.42) }}
    >
      {iniciais(pessoa.nome)}
    </span>
  );
}

/** Escolha de pessoa com busca. A lista abre solta da tela (fixed) para nao ser cortada pela rolagem da tabela. */
export function SeletorPessoa({
  valor,
  pessoas,
  aoMudar,
  desabilitado,
  rotulo,
  compacto,
}: {
  valor: string | null;
  pessoas: PessoaCarteira[];
  aoMudar: (id: string | null) => void;
  desabilitado?: boolean;
  rotulo: string;
  compacto?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const botaoRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAberto(false);
    };
    const fechar = () => setAberto(false);
    document.addEventListener("mousedown", fora);
    window.addEventListener("scroll", fechar, true);
    window.addEventListener("resize", fechar);
    return () => {
      document.removeEventListener("mousedown", fora);
      window.removeEventListener("scroll", fechar, true);
      window.removeEventListener("resize", fechar);
    };
  }, [aberto]);

  const atual = pessoas.find((p) => p.id === valor) ?? null;
  const k = chaveTexto(busca);
  const lista = pessoas.filter((p) => !k || chaveTexto(p.nome).includes(k)).slice(0, 40);

  function abrir() {
    const r = botaoRef.current?.getBoundingClientRect();
    if (r) {
      const largura = 264;
      const left = Math.max(8, Math.min(r.left, window.innerWidth - largura - 8));
      const abaixo = r.bottom + 4;
      const top = abaixo + 300 > window.innerHeight ? Math.max(8, r.top - 304) : abaixo;
      setPos({ top, left });
    }
    setBusca("");
    setAberto(true);
  }

  return (
    <div ref={raiz} className="relative min-w-0">
      <button
        ref={botaoRef}
        type="button"
        disabled={desabilitado}
        aria-label={rotulo}
        onClick={() => (aberto ? setAberto(false) : abrir())}
        className={`flex w-full min-w-0 items-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-left text-[13px] outline-none hover:border-gray-200 focus:border-brand disabled:cursor-default disabled:hover:border-transparent ${compacto ? "" : "border-gray-200 bg-white py-2"}`}
      >
        <AvatarMini pessoa={atual} tamanho={20} />
        <span className={`truncate ${atual ? "text-gray-900" : "text-gray-400"}`}>{atual ? atual.nome : "Sem responsável"}</span>
      </button>
      {aberto && pos ? (
        <div className="fixed z-[60] w-[264px] rounded-xl border border-gray-200 bg-white p-2 shadow-elevated" style={{ top: pos.top, left: pos.left }}>
          <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pessoa…" aria-label="Buscar pessoa" className={entrada} />
          <ul className="mt-2 max-h-56 overflow-auto">
            <li>
              <button
                type="button"
                onClick={() => {
                  aoMudar(null);
                  setAberto(false);
                }}
                className="w-full rounded-md px-2 py-1.5 text-left text-[13px] text-gray-500 hover:bg-gray-50"
              >
                Sem responsável
              </button>
            </li>
            {lista.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => {
                    aoMudar(p.id);
                    setAberto(false);
                  }}
                  className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-gray-50 ${p.id === valor ? "bg-[#e6f7f6]" : ""}`}
                >
                  <AvatarMini pessoa={p} tamanho={20} />
                  <span className="truncate" title={p.nome}>
                    {p.nome}
                  </span>
                </button>
              </li>
            ))}
            {lista.length === 0 ? <li className="px-2 py-2 text-[12px] text-gray-400">Ninguém com esse nome.</li> : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** Texto que grava ao sair do campo (ou Enter). Esc desfaz. */
export function TextoEditavel({
  valor,
  aoSalvar,
  rotulo,
  placeholder,
  desabilitado,
  multilinha,
  obrigatorio,
  semQuebra,
  estilo,
  linhas = 2,
  className,
}: {
  valor: string | null;
  aoSalvar: (v: string | null) => void;
  rotulo: string;
  placeholder?: string;
  desabilitado?: boolean;
  multilinha?: boolean;
  /** campo que nao pode ficar vazio: se a pessoa apagar tudo, volta ao que era */
  obrigatorio?: boolean;
  /** caixa de varias linhas que guarda um texto de uma linha so' (nome do item): Enter confirma e quebras viram espaco */
  semQuebra?: boolean;
  /** "celula" = sem borda ate' receber o foco (tabela); "campo" = caixa com borda (gaveta, cartoes). Padrao: celula, e campo quando multilinha */
  estilo?: "celula" | "campo";
  linhas?: number;
  className?: string;
}) {
  const [v, setV] = useState(valor ?? "");
  const emFoco = useRef(false);
  const cancelar = useRef(false);

  useEffect(() => {
    if (!emFoco.current) setV(valor ?? "");
  }, [valor]);

  function confirmar() {
    emFoco.current = false;
    if (cancelar.current) {
      cancelar.current = false;
      setV(valor ?? "");
      return;
    }
    const novo = v.trim() ? v.trim() : null;
    if (novo === null && obrigatorio) {
      setV(valor ?? "");
      return;
    }
    if (novo !== (valor ?? null)) aoSalvar(novo);
    else setV(valor ?? "");
  }

  // somente consulta: texto corrido (quebra a linha, sem caixa nem seta), em vez de um campo desligado que corta o que nao cabe
  if (desabilitado) {
    return (
      <span className={`block min-w-0 whitespace-pre-wrap break-words px-2 py-1 text-[13px] ${valor ? "text-gray-800" : "text-gray-300"} ${className ?? ""}`}>
        <span className="sr-only">{rotulo}: </span>
        {valor ? valor : "—"}
      </span>
    );
  }

  const campo = (estilo ?? (multilinha ? "campo" : "celula")) === "campo";
  const comum = {
    value: v,
    placeholder,
    "aria-label": rotulo,
    onFocus: () => {
      emFoco.current = true;
    },
    onBlur: confirmar,
    className: `${campo ? entrada : entradaCelula} ${multilinha ? (campo && !semQuebra ? "resize-y" : "resize-none") : ""} ${className ?? ""}`,
  };

  if (multilinha) {
    return (
      <textarea
        rows={linhas}
        {...comum}
        onChange={(e) => setV(semQuebra ? e.target.value.replace(/\s*\n\s*/g, " ") : e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            cancelar.current = true;
            (e.target as HTMLTextAreaElement).blur();
          } else if (semQuebra && e.key === "Enter") {
            e.preventDefault();
            (e.target as HTMLTextAreaElement).blur();
          }
        }}
      />
    );
  }
  return (
    <input
      type="text"
      {...comum}
      onChange={(e) => setV(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          cancelar.current = true;
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

export function DataEditavel({ valor, aoSalvar, rotulo, desabilitado, vencida, className }: { valor: string | null; aoSalvar: (v: string | null) => void; rotulo: string; desabilitado?: boolean; vencida?: boolean; className?: string }) {
  // somente consulta: a data escrita (ou um traco), e nao um campo vazio "dd/mm/aaaa"
  if (desabilitado) {
    return (
      <span className={`block px-2 py-1 text-[13px] tabular-nums ${valor ? (vencida ? "text-rose-700" : "text-gray-800") : "text-gray-300"}`}>
        <span className="sr-only">{rotulo}: </span>
        {valor ? dataBr(valor) : "—"}
      </span>
    );
  }
  return (
    <input
      type="date"
      aria-label={rotulo}
      value={valor ?? ""}
      onChange={(e) => {
        const v = e.target.value;
        if (v === "") aoSalvar(null);
        else if (dataIso(v)) aoSalvar(v);
      }}
      className={`${entradaCelula} ${valor ? "" : "!text-gray-300 focus:!text-gray-900"} ${vencida ? "!text-rose-700" : ""} ${className ?? ""}`}
    />
  );
}

export function Selecao<T extends string>({
  valor,
  opcoes,
  aoMudar,
  rotulo,
  vazio,
  desabilitado,
  className,
}: {
  valor: T | null;
  opcoes: ReadonlyArray<{ valor: T; rotulo: string }>;
  aoMudar: (v: T | null) => void;
  rotulo: string;
  vazio?: string;
  desabilitado?: boolean;
  className?: string;
}) {
  // somente consulta: o valor escolhido como texto (sem seta de lista)
  if (desabilitado) {
    const atual = opcoes.find((o) => o.valor === valor);
    return (
      <span className={`block truncate px-2 py-1 text-[13px] ${atual ? "text-gray-800" : "text-gray-300"}`}>
        <span className="sr-only">{rotulo}: </span>
        {atual ? atual.rotulo : "—"}
      </span>
    );
  }
  return (
    <select
      aria-label={rotulo}
      value={valor ?? ""}
      onChange={(e) => aoMudar(e.target.value === "" ? null : (e.target.value as T))}
      className={`${entradaCelula} ${className ?? ""}`}
    >
      {vazio !== undefined ? <option value="">{vazio}</option> : null}
      {opcoes.map((o) => (
        <option key={o.valor} value={o.valor}>
          {o.rotulo}
        </option>
      ))}
    </select>
  );
}

/** Controle segmentado (uma opcao entre poucas): horizonte, prioridade, situacao. */
export function Segmentado<T extends string>({
  valor,
  opcoes,
  aoMudar,
  rotulo,
  desabilitado,
  permiteLimpar = true,
}: {
  valor: T | null;
  opcoes: ReadonlyArray<{ valor: T; rotulo: string; titulo?: string }>;
  aoMudar: (v: T | null) => void;
  rotulo: string;
  desabilitado?: boolean;
  permiteLimpar?: boolean;
}) {
  return (
    <div role="group" aria-label={rotulo} className="inline-flex flex-wrap gap-1 rounded-lg bg-gray-100 p-1">
      {opcoes.map((o) => {
        const ativo = o.valor === valor;
        return (
          <button
            key={o.valor}
            type="button"
            title={o.titulo}
            disabled={desabilitado}
            aria-pressed={ativo}
            onClick={() => aoMudar(ativo && permiteLimpar ? null : o.valor)}
            className={`rounded-md px-2.5 py-1 text-[12.5px] font-medium transition disabled:cursor-not-allowed ${ativo ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900"}`}
          >
            {o.rotulo}
          </button>
        );
      })}
    </div>
  );
}

/** true quando a tela e' larga (tabela); false no celular (cartoes). */
export function useLargo(minimo = 768): boolean {
  const [largo, setLargo] = useState(true);
  useEffect(() => {
    const m = window.matchMedia(`(min-width: ${minimo}px)`);
    const f = () => setLargo(m.matches);
    f();
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, [minimo]);
  return largo;
}

export function tempoRelativo(iso: string, agora: number = Date.now()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const s = Math.max(0, Math.round((agora - t) / 1000));
  if (s < 90) return "agora há pouco";
  const m = Math.round(s / 60);
  if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  if (d < 30) return `há ${d} ${d === 1 ? "dia" : "dias"}`;
  return dataBr(iso.slice(0, 10));
}

export const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

const BORDA_PRIORIDADE: Record<string, string> = { ALTA: "border-l-rose-500", MEDIA: "border-l-amber-400", BAIXA: "border-l-gray-300", NENHUMA: "border-l-transparent" };

/** Cartao do item (pirâmide, prioridades, projetos no app). So' desenho: quem arrasta embrulha. */
export function CartaoBase({ c, pessoas, aoAbrir, rodape }: { c: Contexto; pessoas: Map<string, PessoaCarteira>; aoAbrir: () => void; rodape?: ReactNode }) {
  const { item, estado, projeto } = c;
  const resp = item.responsavelId ? pessoas.get(item.responsavelId) : undefined;
  const prazo = prazoEfetivo(item, projeto);
  const vencido = !estado.concluido && !!prazo && prazo < c.hoje;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={aoAbrir}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          aoAbrir();
        }
      }}
      className={`cursor-pointer rounded-xl border border-l-4 border-gray-200 bg-white p-3 text-left shadow-soft transition hover:shadow-elevated ${BORDA_PRIORIDADE[item.prioridade ?? "NENHUMA"]} ${estado.standby ? "opacity-75" : ""}`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-semibold tabular-nums text-gray-400">#{item.numero}</span>
        <div className="flex flex-wrap items-center justify-end gap-1">
          {item.tipo !== "PROJETO" ? <Chip tom="azul">{ROTULO_TIPO[item.tipo]}</Chip> : null}
          {item.duvida ? <Chip tom="ambar">Em dúvida</Chip> : null}
          {estado.standby ? <Chip>Stand by</Chip> : null}
          {estado.concluido ? <Chip tom="verde">Concluído</Chip> : null}
          {estado.atrasado ? <Chip tom="vermelho">Atrasado</Chip> : estado.bloqueado ? <Chip tom="vermelho">Bloqueado</Chip> : estado.emRisco ? <Chip tom="ambar">Em risco</Chip> : null}
        </div>
      </div>
      <p className="mt-1 line-clamp-2 text-[13.5px] font-medium leading-snug text-gray-900">{item.nome}</p>
      <div className="mt-2 flex items-center justify-between gap-2 text-[11.5px] text-gray-500">
        <span className="flex min-w-0 items-center gap-1.5">
          <AvatarMini pessoa={resp} tamanho={18} />
          <span className="truncate">{resp ? primeiroNome(resp.nome) : "Sem responsável"}</span>
        </span>
        <span className={`shrink-0 tabular-nums ${vencido ? "font-semibold text-rose-700" : ""}`}>{prazo ? `até ${diaMes(prazo)}` : item.proximoPassoData ? `passo ${diaMes(item.proximoPassoData)}` : ""}</span>
      </div>
      {projeto || item.projectId ? (
        <div className="mt-2 flex items-center gap-1.5 text-[11.5px]">
          <Chip tom="teal">{projeto ? `No app · ${projeto.percentual}%` : "No app"}</Chip>
        </div>
      ) : null}
      {rodape}
    </div>
  );
}
