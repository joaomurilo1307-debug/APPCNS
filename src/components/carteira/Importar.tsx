"use client";

// Carga inicial a partir do arquivo exportado da Central do Nucleo (so' o administrador). Duas etapas: CONFERIR (nada e' gravado; mostra o que entraria e pede para
// ligar cada responsavel a uma pessoa) e GRAVAR. Repetir e' seguro: o que ja foi importado nao entra de novo nem perde edicao.
import { useState, type ChangeEvent } from "react";
import { ROTULO_ETAPA, ROTULO_TIPO, type Etapa, type Horizonte, type TipoItem } from "@/lib/carteira/tipos";
import type { Ambiente } from "./ambiente";
import { botao, botaoPrimario, Chip, COR_HORIZONTE, Dialogo, entrada } from "./ui";

type Simulacao = {
  simulacao: true;
  novos: number;
  jaExistem: number;
  conceitosIgnorados: number;
  avisos: string[];
  responsaveis: Array<{ chave: string; quantidade: number; sugestaoId: string | null }>;
  itens: Array<{ numero: number; nome: string; tipo: TipoItem; horizonte: Horizonte | null; etapa: Etapa; standby: boolean; duvida: boolean; respChave: string | null }>;
};
type Gravacao = { gravado: true; criados: number; jaExistem: number; conceitosIgnorados: number; avisos: string[] };

const LIMITE = 5_000_000;

async function enviar(corpo: Record<string, unknown>): Promise<unknown> {
  const r = await fetch("/api/carteira/importar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => null);
  if (!r.ok) {
    const avisos = j && Array.isArray(j.avisos) && j.avisos.length ? ` ${j.avisos.slice(0, 3).join(" ")}` : "";
    throw new Error(((j && j.error) || "Não foi possível processar o arquivo.") + avisos);
  }
  return j;
}

export default function Importar({ amb, aoFechar }: { amb: Ambiente; aoFechar: () => void }) {
  const [arquivo, setArquivo] = useState<{ nome: string; conteudo: string } | null>(null);
  const [simulacao, setSimulacao] = useState<Simulacao | null>(null);
  const [gravacao, setGravacao] = useState<Gravacao | null>(null);
  const [mapa, setMapa] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function escolher(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    setSimulacao(null);
    setGravacao(null);
    setErro(null);
    if (!f) {
      setArquivo(null);
      return;
    }
    if (f.size > LIMITE) {
      setArquivo(null);
      setErro("Arquivo grande demais (limite de 5 MB).");
      return;
    }
    try {
      setArquivo({ nome: f.name, conteudo: await f.text() });
    } catch {
      setArquivo(null);
      setErro("Não foi possível ler o arquivo.");
    }
  }

  async function conferir() {
    if (!arquivo || enviando) return;
    setEnviando(true);
    setErro(null);
    try {
      const j = (await enviar({ conteudo: arquivo.conteudo })) as Simulacao;
      setSimulacao(j);
      const inicial: Record<string, string> = {};
      for (const r of j.responsaveis) if (r.sugestaoId) inicial[r.chave] = r.sugestaoId;
      setMapa(inicial);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível conferir o arquivo.");
    } finally {
      setEnviando(false);
    }
  }

  async function gravar() {
    if (!arquivo || !simulacao || enviando) return;
    setEnviando(true);
    setErro(null);
    try {
      const j = (await enviar({ conteudo: arquivo.conteudo, mapa, gravar: true })) as Gravacao;
      setGravacao(j);
      amb.avisar(`${j.criados} ${j.criados === 1 ? "item importado" : "itens importados"}.`);
      await amb.recarregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível gravar.");
    } finally {
      setEnviando(false);
    }
  }

  const semResp = simulacao ? simulacao.responsaveis.filter((r) => !mapa[r.chave]).reduce((s, r) => s + r.quantidade, 0) : 0;

  return (
    <Dialogo
      titulo="Importar da Central do Núcleo"
      aoFechar={aoFechar}
      largura="max-w-3xl"
      rodape={
        gravacao ? (
          <button type="button" className={botaoPrimario} onClick={aoFechar}>
            Fechar
          </button>
        ) : (
          <>
            <button type="button" className={botao} onClick={aoFechar}>
              Cancelar
            </button>
            {simulacao ? (
              <button type="button" className={botaoPrimario} disabled={enviando || simulacao.novos === 0} onClick={() => void gravar()}>
                {enviando ? "Gravando…" : `Gravar ${simulacao.novos} ${simulacao.novos === 1 ? "item" : "itens"}`}
              </button>
            ) : (
              <button type="button" className={botaoPrimario} disabled={!arquivo || enviando} onClick={() => void conferir()}>
                {enviando ? "Conferindo…" : "Conferir o arquivo"}
              </button>
            )}
          </>
        )
      }
    >
      {gravacao ? (
        <div className="space-y-3">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13.5px] text-emerald-900">
            Importação concluída: {gravacao.criados} {gravacao.criados === 1 ? "item criado" : "itens criados"}
            {gravacao.jaExistem ? `, ${gravacao.jaExistem} já existiam e foram mantidos como estavam` : ""}.
          </div>
          {gravacao.conceitosIgnorados ? <p className="text-[12.5px] text-gray-500">{gravacao.conceitosIgnorados} conceitos do arquivo (Cartilha) não foram importados: ficam para a próxima fase.</p> : null}
        </div>
      ) : (
        <>
          <p className="text-[13px] leading-snug text-gray-600">
            Escolha o arquivo exportado da Central do Núcleo (JSON). Primeiro o arquivo é só conferido: nada é gravado até você confirmar. Quem já foi importado não entra de novo.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <input type="file" accept=".json,.jsonl,application/json,text/plain" onChange={(e) => void escolher(e)} aria-label="Arquivo da Central" className="block text-[13px] text-gray-700 file:mr-3 file:rounded-lg file:border file:border-gray-200 file:bg-white file:px-3 file:py-1.5 file:text-[13px] file:font-medium file:text-gray-700 hover:file:bg-gray-50" />
            <a href="/api/carteira/exportar" className={botao} title="Baixa uma cópia do que já está na carteira, antes de importar">
              Baixar cópia da carteira atual
            </a>
          </div>

          {simulacao ? (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-emerald-50 px-3 py-2">
                  <div className="text-xl font-semibold tabular-nums text-emerald-800">{simulacao.novos}</div>
                  <div className="text-[11.5px] uppercase tracking-wide text-emerald-800">entrariam</div>
                </div>
                <div className="rounded-xl bg-gray-50 px-3 py-2">
                  <div className="text-xl font-semibold tabular-nums text-gray-800">{simulacao.jaExistem}</div>
                  <div className="text-[11.5px] uppercase tracking-wide text-gray-600">já existem</div>
                </div>
                <div className="rounded-xl bg-gray-50 px-3 py-2">
                  <div className="text-xl font-semibold tabular-nums text-gray-800">{simulacao.conceitosIgnorados}</div>
                  <div className="text-[11.5px] uppercase tracking-wide text-gray-600">conceitos (fase 2)</div>
                </div>
              </div>

              {simulacao.avisos.length ? (
                <details className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">
                  <summary className="cursor-pointer font-medium">{simulacao.avisos.length} aviso(s) na leitura do arquivo</summary>
                  <ul className="mt-2 list-disc space-y-1 pl-5">
                    {simulacao.avisos.slice(0, 30).map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </details>
              ) : null}

              {simulacao.responsaveis.length ? (
                <div>
                  <h4 className="mb-1 text-[11.5px] font-semibold uppercase tracking-wide text-gray-500">Quem é quem</h4>
                  <p className="mb-2 text-[12.5px] text-gray-600">O arquivo guarda só o primeiro nome. Ligue cada um a uma pessoa do app; sem ligar, o item entra sem responsável (dá para ajustar depois).</p>
                  <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 px-3">
                    {simulacao.responsaveis.map((r) => (
                      <li key={r.chave} className="flex items-center gap-3 py-2">
                        <span className="w-28 truncate text-[13px] font-medium text-gray-900">{r.chave}</span>
                        <span className="w-20 text-[12px] text-gray-500">
                          {r.quantidade} {r.quantidade === 1 ? "item" : "itens"}
                        </span>
                        <select
                          value={mapa[r.chave] ?? ""}
                          onChange={(e) => setMapa((m) => ({ ...m, [r.chave]: e.target.value }))}
                          aria-label={`Pessoa para ${r.chave}`}
                          className={`${entrada} !w-auto min-w-0 flex-1`}
                        >
                          <option value="">Sem responsável</option>
                          {amb.carga.pessoas.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.nome}
                            </option>
                          ))}
                        </select>
                      </li>
                    ))}
                  </ul>
                  {semResp ? <p className="mt-1.5 text-[12px] text-amber-800">{semResp} {semResp === 1 ? "item entrará" : "itens entrarão"} sem responsável.</p> : null}
                </div>
              ) : null}

              <div>
                <h4 className="mb-1 text-[11.5px] font-semibold uppercase tracking-wide text-gray-500">O que entraria {simulacao.itens.length < simulacao.novos ? `(primeiros ${simulacao.itens.length})` : ""}</h4>
                <div className="max-h-64 overflow-auto rounded-xl border border-gray-200">
                  <table className="w-full text-left text-[12.5px]">
                    <thead className="sticky top-0 bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
                      <tr>
                        <th className="px-3 py-1.5">#</th>
                        <th className="px-3 py-1.5">Nome</th>
                        <th className="px-3 py-1.5">Tipo</th>
                        <th className="px-3 py-1.5">Horizonte</th>
                        <th className="px-3 py-1.5">Etapa</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {simulacao.itens.map((i) => (
                        <tr key={`${i.numero}-${i.nome}`}>
                          <td className="px-3 py-1.5 tabular-nums text-gray-400">{i.numero}</td>
                          <td className="px-3 py-1.5 text-gray-900">
                            {i.nome}
                            {i.duvida ? <span className="ml-1.5"><Chip tom="ambar">dúvida</Chip></span> : null}
                            {i.standby ? <span className="ml-1.5"><Chip>stand by</Chip></span> : null}
                          </td>
                          <td className="px-3 py-1.5 text-gray-600">{ROTULO_TIPO[i.tipo]}</td>
                          <td className="px-3 py-1.5">
                            {i.horizonte ? (
                              <span className="rounded px-1.5 py-0.5 text-[11px] font-bold text-white" style={{ backgroundColor: COR_HORIZONTE[i.horizonte].hex }}>
                                {i.horizonte}
                              </span>
                            ) : (
                              <span className="text-gray-400">—</span>
                            )}
                          </td>
                          <td className="px-3 py-1.5 text-gray-600">{ROTULO_ETAPA[i.etapa]}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : null}
        </>
      )}
      {erro ? (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
          {erro}
        </p>
      ) : null}
    </Dialogo>
  );
}
