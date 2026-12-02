"use client";

// Painel de UM mes de uma despesa recorrente: a PRV, o documento do mes (do Senior, do eDocs ou enviado aqui), os
// candidatos da ultima busca para escolher e os arquivos. Nada aqui escreve no Senior.

import { useState } from "react";

export type Documento = { fonte: "SENIOR" | "EDOCS"; chave: string; numero: string; valor: number; emissao: string; descricao: string };
export type CicloMes = {
  id: string; competencia: string; status: string; prvNumTit: string | null; prvVencimento: string | null; prvValor: number | null; prvOrigem: string | null; observacao: string | null;
  docFonte: string | null; docNumero: string | null; docValor: number | null; docEmissao: string | null; docVinculadoPor: string | null;
  candidatos: Documento[]; verificadoEm: string | null; alertaEnviadoEm: string | null; alertaErro: string | null;
  anexos: { id: string; nome: string; bytes: number; criadoPorNome: string | null; criadoEm: string }[];
  ocNumero: string | null; ocValor: number | null; ocVencimento: string | null; ocCriadaPor: string | null; ocCriadaEm: string | null; ocErro: string | null; ocAvisos: string | null;
};

const moeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const data = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const FONTE: Record<string, string> = { SENIOR: "NF lançada no Senior", EDOCS: "NF-e do eDocs", UPLOAD: "arquivo enviado aqui" };
const BASE = "/api/financeiro/despesas-recorrentes/controle/ciclos";

export default function MesRecorrente({ titulo, ciclo, podeEditar, aoMudar, fechar }: { titulo: string; ciclo: CicloMes; podeEditar: boolean; aoMudar: () => void; fechar: () => void }) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [arquivos, setArquivos] = useState<FileList | null>(null);
  const [versao, setVersao] = useState(0); // troca a key do campo de arquivo para limpa-lo depois do envio
  const [numero, setNumero] = useState("");
  const [valor, setValor] = useState("");
  const [emissao, setEmissao] = useState("");
  const [ocValor, setOcValor] = useState(String(ciclo.docValor ?? ciclo.prvValor ?? "").replace(".", ","));
  const [ocVenc, setOcVenc] = useState(ciclo.prvVencimento?.slice(0, 10) ?? "");
  const [msgOc, setMsgOc] = useState<string | null>(null);

  async function acao(fn: () => Promise<Response>) {
    setOcupado(true); setErro(null);
    try {
      const r = await fn();
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || d.mensagem || d.resultado?.filter((x: any) => !x.ok).map((x: any) => `${x.nome}: ${x.erro}`).join("\n") || `Erro ${r.status}`);
      const falhas = d.resultado?.filter((x: any) => !x.ok) ?? [];
      if (falhas.length) setErro(falhas.map((x: any) => `${x.nome}: ${x.erro}`).join("\n"));
      setArquivos(null);
      setVersao((v) => v + 1);
      aoMudar();
    } catch (e) { setErro((e as Error).message); }
    finally { setOcupado(false); }
  }
  const json = (url: string, corpo: unknown) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  function enviar() {
    if (!arquivos?.length) return setErro("Escolha o arquivo do documento.");
    const f = new FormData();
    for (const a of Array.from(arquivos)) f.append("arquivos", a);
    if (numero) f.append("numero", numero);
    if (valor) f.append("valor", valor);
    if (emissao) f.append("emissao", emissao);
    void acao(() => fetch(`${BASE}/${ciclo.id}/arquivos`, { method: "POST", body: f }));
  }
  const inp = "rounded-lg border border-gray-200 px-2 py-1 text-sm";
  function oc(corpo: Record<string, unknown>) {
    if (corpo.acao === "criar" && !confirm(`Criar no Senior a OC de ${ocValor} com vencimento ${ocVenc.split("-").reverse().join("/")}? Ela vai para a aprovação.`)) return;
    setMsgOc(null);
    void acao(async () => {
      const r = await json(`${BASE}/${ciclo.id}/oc`, corpo);
      const d = await r.clone().json().catch(() => ({}));
      if (d.ok && d.mensagem) setMsgOc([d.mensagem, ...(d.avisos ?? [])].join("\n"));
      return r;
    });
  }

  return (
    <div className="mb-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-start">
        <div>
          <h2 className="text-sm font-semibold">{titulo} · {ciclo.competencia.slice(5)}/{ciclo.competencia.slice(0, 4)}</h2>
          <p className="text-xs text-gray-500">
            Previsão {ciclo.prvNumTit} · {ciclo.prvValor != null ? moeda(ciclo.prvValor) : "—"}{ciclo.prvVencimento ? ` · vence ${data(ciclo.prvVencimento)}` : ""}
            {ciclo.verificadoEm ? ` · última busca ${new Date(ciclo.verificadoEm).toLocaleString("pt-BR")}` : ""}
          </p>
        </div>
        <button onClick={fechar} className="ml-auto text-xs text-gray-400 hover:text-gray-600">fechar</button>
      </div>

      {erro && <p className="mb-3 whitespace-pre-line rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
      {ciclo.alertaEnviadoEm && <p className="mb-2 text-xs text-amber-700">Aviso de documento não recebido enviado em {new Date(ciclo.alertaEnviadoEm).toLocaleString("pt-BR")}.</p>}
      {ciclo.alertaErro && !ciclo.docFonte && <p className="mb-2 text-xs text-red-700">{ciclo.alertaErro}</p>}

      <div className="mb-3 rounded-lg bg-gray-50 p-3 text-sm">
        <div className="mb-1 text-[11px] uppercase tracking-wide text-gray-400">Documento do mês</div>
        {ciclo.docFonte ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-emerald-700">✓</span>
            <span>{FONTE[ciclo.docFonte] ?? ciclo.docFonte}{ciclo.docNumero ? ` · nº ${ciclo.docNumero}` : ""}{ciclo.docValor != null ? ` · ${moeda(ciclo.docValor)}` : ""}{ciclo.docEmissao ? ` · emitido ${data(ciclo.docEmissao)}` : ""}</span>
            <span className="text-xs text-gray-400">por {ciclo.docVinculadoPor}</span>
            {podeEditar && <button disabled={ocupado} onClick={() => acao(() => json(`${BASE}/${ciclo.id}/documento`, { acao: "desvincular" }))} className="ml-auto text-xs text-red-600 disabled:opacity-50">desvincular</button>}
          </div>
        ) : (
          <span className="text-gray-500">Ainda não recebido.</span>
        )}
      </div>

      {!ciclo.docFonte && ciclo.candidatos.length > 0 && (
        <div className="mb-3">
          <div className="mb-1 text-[11px] uppercase tracking-wide text-gray-400">Documentos possíveis (escolha o deste mês)</div>
          {ciclo.candidatos.map((d) => (
            <div key={d.chave} className="flex items-center gap-2 border-t border-gray-100 py-1 text-sm">
              <span>{d.descricao}</span><span className="tabular-nums text-gray-600">{moeda(d.valor)}</span><span className="text-xs text-gray-400">emitida {data(d.emissao)}</span>
              {podeEditar && <button disabled={ocupado} onClick={() => acao(() => json(`${BASE}/${ciclo.id}/documento`, { acao: "escolher", chave: d.chave }))} className="ml-auto rounded-lg border border-gray-200 px-2 py-0.5 text-xs hover:bg-gray-50 disabled:opacity-50">usar este</button>}
            </div>
          ))}
        </div>
      )}

      <div className="mb-3 rounded-lg bg-gray-50 p-3 text-sm">
        <div className="mb-1 text-[11px] uppercase tracking-wide text-gray-400">Ordem de compra</div>
        {msgOc && <p className="mb-2 whitespace-pre-line text-xs text-gray-700">{msgOc}</p>}
        {ciclo.ocErro && <p className="mb-2 whitespace-pre-line text-xs text-red-700">{ciclo.ocErro}</p>}
        {ciclo.status === "OC_CRIADA" ? (
          <div>
            <span className="text-emerald-700">✓</span> OC <strong>{ciclo.ocNumero}</strong>{ciclo.ocValor != null ? ` · ${moeda(ciclo.ocValor)}` : ""}{ciclo.ocVencimento ? ` · vence ${data(ciclo.ocVencimento)}` : ""}
            <span className="ml-2 text-xs text-gray-400">criada por {ciclo.ocCriadaPor}{ciclo.ocCriadaEm ? ` em ${new Date(ciclo.ocCriadaEm).toLocaleString("pt-BR")}` : ""} · em aprovação no fluxo normal</span>
            {ciclo.ocAvisos && <p className="mt-1 whitespace-pre-line text-xs text-amber-700">{ciclo.ocAvisos}</p>}
          </div>
        ) : ciclo.status === "OC_GERANDO" ? (
          podeEditar && <button disabled={ocupado} onClick={() => oc({ acao: "conferir" })} className="rounded-lg border border-gray-200 px-2 py-0.5 text-xs hover:bg-white disabled:opacity-50">Conferir no Senior</button>
        ) : ciclo.status !== "DOC_RECEBIDO" ? (
          <span className="text-gray-500">A OC é criada depois que o documento do mês chega.</span>
        ) : podeEditar ? (
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col text-[11px] text-gray-500">Valor da OC<input className={`${inp} w-28`} value={ocValor} onChange={(e) => setOcValor(e.target.value)} /></label>
            <label className="flex flex-col text-[11px] text-gray-500">Vencimento<input type="date" className={inp} value={ocVenc} onChange={(e) => setOcVenc(e.target.value)} /></label>
            <button disabled={ocupado} onClick={() => oc({ acao: "criar", valor: ocValor, vencimento: ocVenc })} className="rounded-lg bg-brand px-3 py-1.5 text-sm text-white disabled:opacity-50">Criar OC para aprovação</button>
            <span className="text-[11px] text-gray-400">Os arquivos do mês vão para o dossiê da OC.</span>
          </div>
        ) : <span className="text-gray-500">Documento recebido; OC ainda não criada.</span>}
      </div>

      <div className="mb-3">
        <div className="mb-1 text-[11px] uppercase tracking-wide text-gray-400">Arquivos (vão para a OC na próxima etapa)</div>
        {ciclo.anexos.map((a) => (
          <div key={a.id} className="flex items-center gap-2 py-0.5 text-sm">
            <a href={`${BASE}/${ciclo.id}/arquivos/${a.id}`} target="_blank" rel="noreferrer" className="text-brand underline">{a.nome}</a>
            <span className="text-xs text-gray-400">{Math.ceil(a.bytes / 1024)} KB · {a.criadoPorNome ?? "?"}</span>
            {podeEditar && <button disabled={ocupado} onClick={() => confirm(`Remover o arquivo "${a.nome}"?`) && acao(() => fetch(`${BASE}/${ciclo.id}/arquivos/${a.id}`, { method: "DELETE" }))} className="text-xs text-red-600 disabled:opacity-50">remover</button>}
          </div>
        ))}
        {ciclo.anexos.length === 0 && <p className="text-xs text-gray-400">Nenhum arquivo.</p>}
      </div>

      {podeEditar && (
        <div className="flex flex-wrap items-end gap-2 border-t border-gray-100 pt-3">
          <label className="flex flex-col text-[11px] text-gray-500">Arquivo (PDF, JPG ou PNG)
            <input key={versao} type="file" multiple accept="application/pdf,image/jpeg,image/png" onChange={(e) => setArquivos(e.target.files)} className="text-sm" />
          </label>
          {!ciclo.docFonte && (
            <>
              <label className="flex flex-col text-[11px] text-gray-500">Nº do documento<input className={`${inp} w-32`} value={numero} onChange={(e) => setNumero(e.target.value)} /></label>
              <label className="flex flex-col text-[11px] text-gray-500">Valor<input className={`${inp} w-28`} value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" /></label>
              <label className="flex flex-col text-[11px] text-gray-500">Emissão<input type="date" className={inp} value={emissao} onChange={(e) => setEmissao(e.target.value)} /></label>
            </>
          )}
          <button onClick={enviar} disabled={ocupado} className="rounded-lg bg-brand px-3 py-1.5 text-sm text-white disabled:opacity-50">{ocupado ? "Enviando…" : "Enviar"}</button>
        </div>
      )}
    </div>
  );
}
