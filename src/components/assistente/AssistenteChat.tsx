"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { partirTexto } from "@/lib/assistente/links";

type Msg = { role: "user" | "assistant"; content: string; consultas?: string[]; erro?: string };
type Estado = { carregando: boolean; configurado: boolean; restantesHoje?: number; limiteDia?: number; semAcesso?: boolean };

const NOMES: Record<string, string> = {
  listar_centros: "centros de custo",
  receita_por_centro: "receita",
  custo_por_conta: "custo por conta",
  carteira_medicao: "carteira de medição",
  comercial_resumo: "comercial",
  link_da_tela: "link da tela",
  buscar_telas_e_documentos: "telas e documentos",
};

const EXEMPLOS = [
  "Como foi a receita do mês passado, por contrato?",
  "Onde estamos gastando mais no contrato tal, neste ano?",
  "Quais contratos têm mais saldo a medir?",
];

const MAX_HISTORICO = 20;

function Texto({ texto }: { texto: string }) {
  return (
    <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-800">
      {partirTexto(texto).map((t, i) =>
        t.tipo === "link" ? (
          <Link key={i} href={t.href} className="font-medium text-brand-dark underline underline-offset-2 hover:text-brand">
            {t.valor}
          </Link>
        ) : (
          <span key={i}>{t.valor}</span>
        ),
      )}
    </p>
  );
}

/** Historico enviado ao servidor: sem respostas vazias nem com erro (e sem a pergunta que ficou sem resposta), no maximo as ultimas mensagens. */
function historicoParaEnviar(msgs: Msg[], pergunta: string): { role: "user" | "assistant"; content: string }[] {
  const saida: { role: "user" | "assistant"; content: string }[] = [];
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    if (m.role === "user") {
      const resposta = msgs[i + 1];
      if (resposta && resposta.role === "assistant" && !resposta.erro && resposta.content.trim()) saida.push({ role: "user", content: m.content }, { role: "assistant", content: resposta.content });
    }
  }
  saida.push({ role: "user", content: pergunta });
  return saida.slice(-MAX_HISTORICO);
}

export default function AssistenteChat() {
  const [estado, setEstado] = useState<Estado>({ carregando: true, configurado: false });
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [consultando, setConsultando] = useState<string | null>(null);
  const fim = useRef<HTMLDivElement>(null);
  const caixa = useRef<HTMLTextAreaElement>(null);
  const cancelar = useRef<AbortController | null>(null);

  const lerEstado = useCallback(() => {
    return fetch("/api/assistente", { cache: "no-store" })
      .then(async (r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j) => setEstado({ carregando: false, configurado: !!j.configurado, restantesHoje: j.restantesHoje, limiteDia: j.limiteDia }))
      .catch((s) => setEstado((e) => (e.carregando ? { carregando: false, configurado: false, semAcesso: s === 403 } : e)));
  }, []);

  useEffect(() => { void lerEstado(); }, [lerEstado]);
  // sem rolagem animada: durante o streaming ela brigaria com a leitura
  useEffect(() => { fim.current?.scrollIntoView({ block: "end" }); }, [msgs, consultando]);
  // ao sair da tela, cancela a resposta em andamento (o servidor para de gastar)
  useEffect(() => () => cancelar.current?.abort(), []);

  async function enviar() {
    const pergunta = texto.trim();
    if (!pergunta || enviando) return;
    const historico = historicoParaEnviar(msgs, pergunta);
    setMsgs([...msgs, { role: "user", content: pergunta }, { role: "assistant", content: "", consultas: [] }]);
    setTexto("");
    setEnviando(true);
    setConsultando(null);
    const ctl = new AbortController();
    cancelar.current = ctl;
    const atualizar = (f: (m: Msg) => Msg) => setMsgs((ms) => ms.map((m, i) => (i === ms.length - 1 ? f(m) : m)));
    let recebeuTexto = false;
    let recebeuErro = false;
    try {
      const r = await fetch("/api/assistente", { method: "POST", signal: ctl.signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mensagens: historico }) });
      if (!r.ok || !r.body) {
        const j = await r.json().catch(() => ({}));
        recebeuErro = true;
        atualizar((m) => ({ ...m, erro: j?.error ?? "Não consegui responder agora." }));
      } else {
        const leitor = r.body.getReader();
        const dec = new TextDecoder();
        let resto = "";
        for (;;) {
          const { done, value } = await leitor.read();
          if (done) break;
          resto += dec.decode(value, { stream: true });
          const linhas = resto.split("\n");
          resto = linhas.pop() ?? "";
          for (const l of linhas) {
            if (!l.trim()) continue;
            let ev: any;
            try { ev = JSON.parse(l); } catch { continue; }
            if (ev.t === "texto") { recebeuTexto = true; setConsultando(null); atualizar((m) => ({ ...m, content: m.content + ev.v })); }
            else if (ev.t === "consultando") setConsultando(NOMES[ev.nome] ?? "dados do app");
            else if (ev.t === "ferramenta") { setConsultando(null); atualizar((m) => ({ ...m, consultas: [...(m.consultas ?? []), NOMES[ev.nome] ?? ev.nome] })); }
            else if (ev.t === "erro") { recebeuErro = true; atualizar((m) => ({ ...m, erro: ev.mensagem })); }
          }
        }
        if (!recebeuTexto && !recebeuErro) atualizar((m) => ({ ...m, erro: "A resposta veio vazia. Tente de novo." }));
      }
    } catch {
      if (!ctl.signal.aborted) atualizar((m) => ({ ...m, erro: "A conexão caiu. Tente de novo." }));
    } finally {
      setEnviando(false);
      setConsultando(null);
      // o contador vem do servidor: so' baixa quando a pergunta realmente foi aceita (recusa por cota ou erro nao conta)
      void lerEstado();
      caixa.current?.focus();
    }
  }

  function novaConversa() {
    cancelar.current?.abort();
    setMsgs([]);
    setTexto("");
    setEnviando(false);
    setConsultando(null);
    caixa.current?.focus();
  }

  if (estado.carregando) return <div className="text-sm text-gray-500">Carregando...</div>;
  if (estado.semAcesso) return <div className="rounded-lg border border-gray-200 bg-white p-6 text-sm text-gray-700">Você não tem acesso ao assistente.</div>;
  if (!estado.configurado)
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-6">
        <h1 className="text-2xl font-semibold text-gray-900">Assistente não configurado</h1>
        <p className="mt-1 text-sm text-gray-700">O assistente ainda não foi ligado neste ambiente. Quando o time de Sistemas liberar, ele aparece aqui.</p>
      </div>
    );

  const ultima = msgs.length - 1;
  return (
    <div className="flex h-[calc(100vh-10rem)] min-h-[420px] flex-col">
      <header className="mb-3 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">CNS1, o agente da Consominas</h1>
          <p className="mt-1 text-xs text-gray-500">
            Só leitura. Mostra apenas o que você já vê no app, e todo número vem com o link “Ver a conta”.
            {estado.restantesHoje !== undefined ? ` Perguntas restantes hoje: ${estado.restantesHoje}.` : ""}
          </p>
        </div>
        {msgs.length > 0 && (
          <button type="button" onClick={novaConversa} className="shrink-0 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50">
            Nova conversa
          </button>
        )}
      </header>
      <div role="log" aria-live="polite" aria-label="Conversa com o assistente" className="flex-1 space-y-3 overflow-y-auto rounded-lg border border-gray-200 bg-white p-4">
        {msgs.length === 0 && (
          <div>
            <p className="text-sm text-gray-500">Pergunte sobre receita, custo, medição e comercial. Para começar, toque numa pergunta e ajuste como quiser:</p>
            <div className="mt-3 flex flex-col items-start gap-2">
              {EXEMPLOS.map((ex) => (
                <button key={ex} type="button" onClick={() => { setTexto(ex); caixa.current?.focus(); }} className="rounded-full border border-brand/40 bg-brand-light px-3 py-1.5 text-left text-xs text-brand-dark hover:border-brand">
                  {ex}
                </button>
              ))}
            </div>
          </div>
        )}
        {msgs.map((m, i) => {
          const atual = enviando && i === ultima && m.role === "assistant";
          return (
            <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
              <div className={m.role === "user" ? "max-w-[85%] rounded-lg bg-brand px-3 py-2 text-sm text-white" : "max-w-[92%] rounded-lg bg-gray-50 px-3 py-2"}>
                {m.role === "user" ? <span className="whitespace-pre-wrap">{m.content}</span> : m.content ? <Texto texto={m.content} /> : null}
                {m.role === "assistant" && (m.consultas?.length ?? 0) > 0 && <p className="mt-2 text-[11px] text-gray-500">Consultei: {Array.from(new Set(m.consultas)).join(", ")}</p>}
                {atual && !m.erro && (consultando || !m.content) && <p className="text-xs text-gray-500">{consultando ? `Consultando ${consultando}…` : "Pensando…"}</p>}
                {m.erro && <p className="mt-1 text-xs text-red-700">{m.erro}</p>}
              </div>
            </div>
          );
        })}
        <div ref={fim} />
      </div>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
        <textarea
          ref={caixa}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void enviar(); } }}
          rows={2}
          maxLength={4000}
          aria-label="Sua pergunta"
          placeholder="Escreva sua pergunta (Enter envia; Shift+Enter quebra a linha)"
          className="flex-1 resize-none rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
        />
        <button type="submit" disabled={enviando || !texto.trim()} className="self-end rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-dark disabled:opacity-50">
          Enviar
        </button>
      </form>
    </div>
  );
}
