"use client";

import { useState } from "react";
import { Cartao } from "@/components/custos/ui";
import { moeda, percentual } from "@/lib/custos/formato";
import type { ResumoPropostas } from "@/lib/comercial/importar";
import type { IndicadoresContratos } from "@/lib/comercial/indicadores";
import { ROTULO_STATUS, STATUS_DO_INDICADOR } from "@/lib/comercial/regras";

// Carga inicial das duas planilhas (so' o ADMIN ve esta aba). Em duas etapas: 1) "Conferir" le o arquivo e mostra os numeros SEM gravar nada;
// 2) "Gravar" so' depois que a pessoa conferiu. O arquivo e' lido como dados: nenhuma macro e' executada.

type Tipo = "propostas" | "contratos";

type Previa = {
  tipo: Tipo;
  arquivo: string;
  linhas: number;
  ignoradas: number;
  avisos: string[];
  resumo: ResumoPropostas | IndicadoresContratos;
  existentes: { total: number; mexidas: number };
};

function ehResumoPropostas(r: Previa["resumo"]): r is ResumoPropostas {
  return "porAno" in r;
}

function ConferenciaPropostas({ resumo }: { resumo: ResumoPropostas }) {
  return (
    <div className="space-y-2">
      {resumo.porAno.map((a, i) => {
        const apresentado = a.porStatus.filter((s) => STATUS_DO_INDICADOR.includes(s.status)).reduce((t, s) => t + s.valor, 0);
        const ganho = a.porStatus.find((s) => s.status === "SIM")?.valor ?? 0;
        const taxa = apresentado > 0 ? ` · taxa de fechamento ${percentual(ganho / apresentado, 2)}` : "";
        return (
          <details key={a.ano} open={i === 0} className="rounded-xl border border-gray-100 bg-gray-50/60 px-3 py-2">
            <summary className="cursor-pointer text-sm font-medium text-gray-800">
              {a.ano === 0 ? "Sem ano" : a.ano} · {a.quantidade.toLocaleString("pt-BR")} proposta(s){taxa}
            </summary>
            <table className="mt-2 w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-gray-500">
                  <th className="pb-1 font-medium">Status</th>
                  <th className="pb-1 text-right font-medium">Qtd.</th>
                  <th className="pb-1 text-right font-medium">Valor</th>
                </tr>
              </thead>
              <tbody>
                {a.porStatus.map((s) => (
                  <tr key={s.status} className="border-t border-gray-100">
                    <td className="py-1">
                      {ROTULO_STATUS[s.status] ?? s.status}
                      {!STATUS_DO_INDICADOR.includes(s.status) && <span className="ml-2 text-xs text-gray-400">fora do indicador</span>}
                    </td>
                    <td className="py-1 text-right tabular-nums">{s.quantidade.toLocaleString("pt-BR")}</td>
                    <td className="py-1 text-right tabular-nums">{s.valor > 0 ? moeda(s.valor) : "—"}</td>
                  </tr>
                ))}
                {apresentado > 0 && (
                  <tr className="border-t border-gray-200 font-medium">
                    <td className="py-1">Apresentado (entra no indicador)</td>
                    <td className="py-1 text-right tabular-nums">{a.porStatus.filter((s) => STATUS_DO_INDICADOR.includes(s.status)).reduce((t, s) => t + s.quantidade, 0).toLocaleString("pt-BR")}</td>
                    <td className="py-1 text-right tabular-nums">{moeda(apresentado)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </details>
        );
      })}
    </div>
  );
}

function ConferenciaContratos({ resumo }: { resumo: IndicadoresContratos }) {
  const itens: [string, number, string][] = [
    ["Documentos lidos", resumo.documentos, "linhas da lista (contrato inicial e aditivos)"],
    ["Contratos distintos", resumo.contratos, "pela identificação do documento"],
    ["Contratos vigentes hoje", resumo.vigentes, "algum documento ainda dentro da vigência"],
    ["Documentos dentro da vigência", resumo.documentosVigentes, "contando cada aditivo"],
    ["Vencem em até 30 dias", resumo.vencemEm30, "entre os contratos vigentes"],
    ["Finalizados", resumo.finalizados, "todos os documentos já vencidos"],
    ["Sem data de vigência", resumo.semVigencia, "ficam como “sem vigência” até alguém preencher"],
  ];
  return (
    <dl className="grid gap-2 sm:grid-cols-2">
      {itens.map(([rotulo, valor, nota]) => (
        <div key={rotulo} className="rounded-xl border border-gray-100 bg-gray-50/60 px-3 py-2">
          <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">{rotulo}</dt>
          <dd className="text-lg font-semibold tabular-nums text-gray-900">{valor.toLocaleString("pt-BR")}</dd>
          <dd className="text-xs text-gray-400">{nota}</dd>
        </div>
      ))}
    </dl>
  );
}

function CartaoImportacao({ tipo, titulo, descricao, onGravou }: { tipo: Tipo; titulo: string; descricao: string; onGravou: () => void }) {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [chaveInput, setChaveInput] = useState(0);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [ocupado, setOcupado] = useState<"conferindo" | "gravando" | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [detalhes, setDetalhes] = useState<string[]>([]);
  const [substituir, setSubstituir] = useState(false);
  const [gravadas, setGravadas] = useState<number | null>(null);

  function escolher(f: File | null) {
    setArquivo(f);
    setPrevia(null);
    setErro(null);
    setDetalhes([]);
    setSubstituir(false);
    setGravadas(null);
  }

  async function enviar(confirmar: boolean) {
    if (!arquivo) return;
    setOcupado(confirmar ? "gravando" : "conferindo");
    setErro(null);
    setDetalhes([]);
    try {
      const corpo = new FormData();
      corpo.append("arquivo", arquivo);
      corpo.append("tipo", tipo);
      corpo.append("confirmar", confirmar ? "1" : "0");
      if (confirmar && substituir) corpo.append("substituir", "1");
      const r = await fetch("/api/comercial/importar", { method: "POST", body: corpo });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErro(j.error ?? "Não foi possível ler a planilha.");
        setDetalhes(Array.isArray(j.detalhes) ? j.detalhes.map((d: unknown) => String(d)) : []);
        if (j.resumo && j.existentes) setPrevia(j as Previa); // a recusa por "já existe" devolve a conferência junto
        return;
      }
      if (confirmar) {
        setGravadas(typeof j.gravadas === "number" ? j.gravadas : Number(j.linhas) || 0);
        setPrevia(null);
        setArquivo(null);
        setChaveInput((n) => n + 1);
        setSubstituir(false);
        onGravou();
      } else {
        setGravadas(null);
        setPrevia(j as Previa);
        setSubstituir(false);
      }
    } catch {
      setErro("Sem conexão: não foi possível enviar o arquivo.");
    } finally {
      setOcupado(null);
    }
  }

  const jaTem = previa ? previa.existentes.total > 0 : false;
  const bloqueada = previa ? previa.existentes.mexidas > 0 : false;
  const podeGravar = !!previa && !ocupado && (!jaTem || (substituir && !bloqueada));

  return (
    <Cartao titulo={titulo} subtitulo={descricao}>
      <div className="space-y-4">
        <label className="block">
          <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-gray-500">Arquivo da planilha</span>
          <input
            key={chaveInput}
            type="file"
            accept=".xlsx,.xlsm,.xls"
            onChange={(e) => escolher(e.target.files && e.target.files[0] ? e.target.files[0] : null)}
            disabled={ocupado !== null}
            className="block w-full text-sm text-gray-700 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-light file:px-3 file:py-2 file:text-sm file:font-medium file:text-brand-dark hover:file:bg-brand-light/70"
          />
        </label>

        <button
          type="button"
          onClick={() => enviar(false)}
          disabled={!arquivo || ocupado !== null}
          className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-40"
        >
          {ocupado === "conferindo" ? "Lendo o arquivo…" : "1. Conferir o arquivo (não grava nada)"}
        </button>

        {erro && (
          <div role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">
            <p>{erro}</p>
            {detalhes.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-xs">
                {detalhes.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {gravadas !== null && (
          <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-[13px] text-emerald-800">
            Carga concluída: {gravadas.toLocaleString("pt-BR")} linha(s) gravada(s). Os painéis já usam esses dados; a partir de agora a equipe atualiza por aqui.
          </p>
        )}

        {previa && (
          <div className="space-y-3">
            <p className="text-sm text-gray-700">
              Arquivo <b>{previa.arquivo}</b>: <b>{previa.linhas.toLocaleString("pt-BR")}</b> linha(s) lidas
              {previa.ignoradas > 0 ? `, ${previa.ignoradas.toLocaleString("pt-BR")} ignorada(s) por não terem identificação` : ""}.
            </p>
            {previa.avisos.length > 0 && (
              <ul className="list-disc rounded-lg bg-amber-50 py-2 pl-7 pr-3 text-[13px] text-amber-900">
                {previa.avisos.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            )}
            {ehResumoPropostas(previa.resumo) ? <ConferenciaPropostas resumo={previa.resumo} /> : <ConferenciaContratos resumo={previa.resumo} />}

            {jaTem && (
              <div className="rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
                <p>
                  O módulo já tem <b>{previa.existentes.total.toLocaleString("pt-BR")}</b> registro(s) carregados.
                  {bloqueada ? ` Destes, ${previa.existentes.mexidas.toLocaleString("pt-BR")} foram criados ou editados pela equipe: a recarga está bloqueada para não perder esse trabalho.` : " Ninguém editou nada ainda, então é possível recarregar."}
                </p>
                {!bloqueada && (
                  <label className="mt-2 flex items-start gap-2">
                    <input type="checkbox" checked={substituir} onChange={(e) => setSubstituir(e.target.checked)} className="mt-0.5" />
                    <span>Substituir a carga anterior (apaga os registros carregados e grava estes no lugar).</span>
                  </label>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => enviar(true)}
              disabled={!podeGravar}
              className="rounded-lg bg-gradient-to-r from-brand to-brand-dark px-5 py-2 text-sm font-medium text-white shadow-soft disabled:opacity-40"
            >
              {ocupado === "gravando" ? "Gravando…" : jaTem ? `2. Substituir e gravar ${previa.linhas.toLocaleString("pt-BR")} linha(s)` : `2. Gravar ${previa.linhas.toLocaleString("pt-BR")} linha(s)`}
            </button>
          </div>
        )}
      </div>
    </Cartao>
  );
}

export default function Importar({ onGravou }: { onGravou: () => void }) {
  return (
    <div className="space-y-5">
      <p className="rounded-xl border border-teal-100 bg-teal-50/60 px-4 py-2.5 text-[13px] leading-snug text-teal-900" role="note">
        <b>Carga inicial das planilhas.</b> Escolha o arquivo, confira os números que aparecem (devem bater com a planilha) e só então grave. O arquivo é lido apenas como dados, sem executar macros. Depois da carga, a equipe atualiza tudo direto no módulo; recarregar só é possível enquanto ninguém tiver editado ou criado registros.
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        <CartaoImportacao tipo="propostas" titulo="Controle de propostas" descricao="Planilha de acompanhamento das propostas, em Excel (.xlsx ou .xlsm)." onGravou={onGravou} />
        <CartaoImportacao tipo="contratos" titulo="Documentos externos dos contratos" descricao="Lista de documentos externos dos contratos, em Excel (.xlsx ou .xlsm)." onGravou={onGravou} />
      </div>
    </div>
  );
}
