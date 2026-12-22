"use client";

// Avisos do modo sem internet do Diario de Obra: a faixa do topo (sem rede, itens esperando envio, sessao vencida), o conflito com o que
// outra pessoa gravou e a miniatura da foto que ainda nao subiu.

import { useEffect, useState } from "react";
import { armazem } from "@/lib/diarioObra/aparelho";
import type { Fila, FotoPendente, RelatorioPendente } from "@/lib/diarioObra/filaOffline";

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const dataCurta = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

export function FaixaEnvio({
  fila,
  semRede,
  semSessao,
  enviando,
  permanente,
  enviar,
  escolher,
}: {
  fila: Fila;
  semRede: boolean;
  semSessao: boolean;
  enviando: boolean;
  permanente: boolean;
  enviar: () => void;
  escolher: (d: string) => void;
}) {
  const esperando = [
    fila.relatorios.filter((r) => r.situacao === "aguardando").length && plural(fila.relatorios.filter((r) => r.situacao === "aguardando").length, "relatório", "relatórios"),
    fila.fotos.filter((f) => f.situacao === "aguardando").length && plural(fila.fotos.filter((f) => f.situacao === "aguardando").length, "arquivo", "arquivos"),
    fila.cadastros.length && plural(fila.cadastros.length, "cadastro", "cadastros"),
  ].filter(Boolean) as string[];
  const lista = esperando.length > 1 ? `${esperando.slice(0, -1).join(", ")} e ${esperando[esperando.length - 1]}` : esperando[0];
  const atencao = Array.from(new Set([...fila.relatorios.filter((r) => r.situacao !== "aguardando").map((r) => r.data), ...fila.fotos.filter((f) => f.situacao === "recusado").map((f) => f.data)])).sort();
  if (!semRede && !semSessao && !esperando.length && !atencao.length && !fila.deOutros.length) return null;
  return (
    <div className="space-y-2" role="status">
      {(semRede || semSessao || esperando.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          <span className="min-w-0 flex-1 basis-56">
            {semSessao ? (
              <>Seu acesso expirou. {lista ? <>Entre de novo para enviar <b>{lista}</b>; nada foi perdido.</> : "Entre de novo para atualizar."}</>
            ) : semRede ? (
              <>
                <b>Sem internet.</b> {lista ? <>Neste aparelho, esperando a conexão: <b>{lista}</b>.</> : "Pode preencher e salvar normalmente."}{" "}
                {permanente ? "O envio é automático quando o sinal voltar, com o Diário aberto." : "Atenção: este navegador não permite guardar dados. Não feche esta página antes de enviar."}
              </>
            ) : enviando ? (
              <>Enviando <b>{lista}</b>…</>
            ) : (
              <>Esperando envio: <b>{lista}</b>.</>
            )}
          </span>
          {semSessao ? (
            <a href="/login?callbackUrl=%2Fdiario-obra-svpm" className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white">Entrar de novo</a>
          ) : (
            <button type="button" onClick={enviar} disabled={enviando} className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-semibold text-amber-800 disabled:opacity-50">
              {enviando ? "Enviando…" : lista ? "Enviar agora" : "Tentar de novo"}
            </button>
          )}
        </div>
      )}
      {atencao.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
          <span>Precisa da sua atenção para enviar:</span>
          {atencao.map((d) => (
            <button key={d} type="button" onClick={() => escolher(d)} className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold">
              dia {dataCurta(d)}
            </button>
          ))}
        </div>
      )}
      {fila.deOutros.length > 0 && (
        <p className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-xs text-gray-600">
          Este aparelho também guarda itens de {fila.deOutros.join(", ")}, que só serão enviados quando essa pessoa entrar aqui.
        </p>
      )}
    </div>
  );
}

export function AvisoDoDia({
  pendente,
  vendoSistema,
  verSistema,
  ficarComMeu,
  descartarMeu,
  tentarDeNovo,
}: {
  pendente: RelatorioPendente;
  vendoSistema: boolean;
  verSistema: (v: boolean) => void;
  ficarComMeu: () => void;
  descartarMeu: () => void;
  tentarDeNovo: () => void;
}) {
  const botao = "rounded-lg border px-3 py-2 text-xs font-semibold";
  if (pendente.situacao === "conflito") {
    const s = pendente.doServidor;
    return (
      <div className="space-y-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
        <p>
          <b>Este dia tem duas versões.</b> {s?.atualizadoPorNome ?? "Outra pessoa"} gravou este relatório no sistema
          {s?.atualizadoEm ? ` em ${new Date(s.atualizadoEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}` : ""}, depois que você começou a editar. Nada foi apagado: compare e escolha qual fica.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => verSistema(!vendoSistema)} className={`${botao} border-red-200 bg-white`}>{vendoSistema ? "Ver a minha versão" : "Ver a versão do sistema"}</button>
          <button type="button" onClick={ficarComMeu} className={`${botao} border-red-600 bg-red-600 text-white`}>Ficar com a minha</button>
          <button type="button" onClick={descartarMeu} className={`${botao} border-red-200 bg-white`}>Ficar com a do sistema</button>
        </div>
        <p className="text-xs">Mostrando agora: <b>{vendoSistema ? "a versão do sistema" : "a sua versão, guardada neste aparelho"}</b>.</p>
      </div>
    );
  }
  if (pendente.situacao === "recusado") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
        <span className="min-w-0 flex-1 basis-56"><b>O sistema não aceitou este relatório:</b> {pendente.erro} Ele continua guardado neste aparelho.</span>
        <span className="flex gap-2">
          <button type="button" onClick={tentarDeNovo} className={`${botao} border-red-600 bg-red-600 text-white`}>Tentar de novo</button>
          <button type="button" onClick={descartarMeu} className={`${botao} border-red-200 bg-white`}>Descartar</button>
        </span>
      </div>
    );
  }
  return null;
}

export function MiniaturaPendente({ foto, remover, tentarDeNovo }: { foto: FotoPendente; remover: () => void; tentarDeNovo: () => void }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let criado = "";
    let vivo = true;
    if (foto.tipo.startsWith("image/")) {
      armazem()
        .then((a) => a.ler("arquivos", foto.chave))
        .then((x) => {
          if (!x || !vivo) return;
          criado = URL.createObjectURL(new Blob([x.conteudo], { type: foto.tipo }));
          setUrl(criado);
        })
        .catch(() => {});
    }
    return () => {
      vivo = false;
      if (criado) URL.revokeObjectURL(criado);
    };
  }, [foto.chave, foto.tipo]);
  const recusado = foto.situacao === "recusado";
  return (
    <li className={`overflow-hidden rounded-xl border bg-gray-50 ${recusado ? "border-red-300" : "border-amber-300"}`}>
      <div className="relative flex aspect-[4/3] items-center justify-center bg-gray-100">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt={foto.legenda || foto.nome} className="h-full w-full object-cover" /> : <span className="text-3xl">📄</span>}
        <span className={`absolute left-1.5 top-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold text-white ${recusado ? "bg-red-600" : "bg-amber-600"}`}>{recusado ? "Não enviado" : "Esperando envio"}</span>
      </div>
      <div className="p-2">
        <p className="truncate text-xs font-medium text-gray-800">{foto.legenda || foto.nome}</p>
        {recusado && <p className="text-[11px] text-red-700">{foto.erro}</p>}
        <div className="mt-1 flex gap-3 text-xs font-medium">
          {recusado && <button type="button" onClick={tentarDeNovo} className="py-1 text-brand-dark">Tentar de novo</button>}
          <button type="button" onClick={remover} className="py-1 text-red-600">Remover</button>
        </div>
      </div>
    </li>
  );
}
