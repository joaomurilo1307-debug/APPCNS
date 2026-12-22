"use client";

// Gaveta do item: tudo sobre um item da carteira em um lugar so (andamento do projeto, atualizacao da semana, situacao, responsavel e datas, detalhes, criterios e historico).
// Todo campo grava ao sair dele; quem so' consulta ve os mesmos dados sem poder alterar.
import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { dataBr, pontuacao, prioridadeSugerida, type Contexto } from "@/lib/carteira/regras";
import {
  ETAPAS,
  HORIZONTES,
  PRIORIDADES,
  ROTULO_ETAPA,
  ROTULO_PRIORIDADE,
  ROTULO_SITUACAO,
  ROTULO_STATUS_PROJETO,
  ROTULO_TIPO,
  SITUACOES,
  TIPOS,
  type Etapa,
  type Horizonte,
  type ItemCarteira,
  type Prioridade,
  type RegistroCarteira,
  type Situacao,
  type TipoItem,
} from "@/lib/carteira/tipos";
import ProgressBar from "@/components/ProgressBar";
import SeloSaude from "@/components/projetos/SeloSaude";
import { alteracaoCriterio, type Ambiente, type Criterio } from "./ambiente";
import { botao, botaoPrimario, Campo, Chip, COR_HORIZONTE, DataEditavel, entrada, Gaveta, Segmentado, Selecao, SeletorPessoa, TextoEditavel, tempoRelativo } from "./ui";

const OPC_TIPO: ReadonlyArray<{ valor: TipoItem; rotulo: string }> = TIPOS.map((t) => ({ valor: t, rotulo: ROTULO_TIPO[t] }));
const OPC_HORIZONTE: ReadonlyArray<{ valor: Horizonte; rotulo: string; titulo: string }> = HORIZONTES.map((h) => ({ valor: h, rotulo: h, titulo: COR_HORIZONTE[h].titulo }));
const OPC_PRIORIDADE: ReadonlyArray<{ valor: Prioridade; rotulo: string }> = PRIORIDADES.map((p) => ({ valor: p, rotulo: ROTULO_PRIORIDADE[p] }));
const OPC_SITUACAO: ReadonlyArray<{ valor: Situacao; rotulo: string }> = SITUACOES.map((s) => ({ valor: s, rotulo: ROTULO_SITUACAO[s] }));
const OPC_ETAPA: ReadonlyArray<{ valor: Etapa; rotulo: string }> = ETAPAS.map((e) => ({ valor: e, rotulo: ROTULO_ETAPA[e] }));
const NOTAS = [1, 2, 3, 4, 5].map((n) => ({ valor: String(n), rotulo: String(n) }));
const CRITERIOS: ReadonlyArray<{ campo: Criterio; rotulo: string; dica: string }> = [
  { campo: "impacto", rotulo: "Impacto", dica: "5 = muito" },
  { campo: "urgencia", rotulo: "Urgência", dica: "5 = muito urgente" },
  { campo: "esforco", rotulo: "Esforço", dica: "5 = muito trabalho" },
  { campo: "risco", rotulo: "Risco", dica: "5 = muito risco" },
];
const CAIXA = "!border-gray-200 !bg-white !py-2";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function frase(r: RegistroCarteira): string {
  if (r.campo === "nota") return `Atualização: ${r.para ?? ""}`;
  if (r.campo === "criado") return "Item criado";
  if (r.campo === "projeto") return r.para ?? "Projeto";
  return `${cap(r.campo)}: ${r.de ?? "vazio"} → ${r.para ?? "vazio"}`;
}

function Bloco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-[11.5px] font-semibold uppercase tracking-wide text-gray-500">{titulo}</h3>
      {children}
    </section>
  );
}

function Interruptor({ rotulo, marcado, aoMudar, desabilitado, dica }: { rotulo: string; marcado: boolean; aoMudar: (v: boolean) => void; desabilitado?: boolean; dica?: string }) {
  return (
    <label className={`flex items-start gap-2 text-[13px] ${desabilitado ? "text-gray-400" : "text-gray-700"}`}>
      <input type="checkbox" className="mt-0.5" checked={marcado} disabled={desabilitado} onChange={(e) => aoMudar(e.target.checked)} />
      <span>
        {rotulo}
        {dica ? <span className="block text-[11.5px] text-gray-400">{dica}</span> : null}
      </span>
    </label>
  );
}

function Conteudo({ amb, item, c, aoFechar }: { amb: Ambiente; item: ItemCarteira; c: Contexto | null; aoFechar: () => void }) {
  const ro = !amb.editar;
  const id = item.id;
  const projeto = c?.projeto;
  const estado = c?.estado;
  const doProjeto = !!estado?.doProjeto;
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [registros, setRegistros] = useState<RegistroCarteira[] | null>(null);
  const [erroHistorico, setErroHistorico] = useState(false);

  const carregarHistorico = useCallback(async () => {
    try {
      const r = await fetch(`/api/carteira/itens/${id}`, { cache: "no-store" });
      if (!r.ok) throw new Error("falhou");
      const j = (await r.json()) as { registros: RegistroCarteira[] };
      setRegistros(j.registros);
      setErroHistorico(false);
    } catch {
      setErroHistorico(true);
    }
  }, [id]);

  useEffect(() => {
    void carregarHistorico();
  }, [carregarHistorico, item.atualizadoEm]);

  async function registrarNota() {
    const texto = nota.trim();
    if (!texto || enviando) return;
    setEnviando(true);
    try {
      const r = await fetch(`/api/carteira/itens/${id}/notas`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texto }) });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error((j && j.error) || "Não foi possível registrar a atualização.");
      setNota("");
      amb.avisar("Atualização registrada.");
      await Promise.all([amb.recarregar(), carregarHistorico()]);
    } catch (e) {
      amb.avisar(e instanceof Error ? e.message : "Não foi possível registrar a atualização.", "erro");
    } finally {
      setEnviando(false);
    }
  }

  async function desvincular() {
    if (!window.confirm("Desligar este item do projeto? O projeto no app continua como está; o item volta a valer pela situação registrada aqui.")) return;
    try {
      const r = await fetch(`/api/carteira/itens/${id}/projeto`, { method: "DELETE" });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error((j && j.error) || "Não foi possível desligar o projeto.");
      amb.avisar("Item desligado do projeto.");
      await amb.recarregar();
    } catch (e) {
      amb.avisar(e instanceof Error ? e.message : "Não foi possível desligar o projeto.", "erro");
    }
  }

  const pontos = pontuacao(item);
  const sugestao = prioridadeSugerida(pontos);
  const semAcesso = !!item.projectId && !projeto && amb.carga.restritos.includes(item.projectId);

  const subtitulo = (
    <span className="flex flex-wrap items-center gap-1.5">
      <Chip tom={item.tipo === "PROJETO" ? "cinza" : "azul"}>{ROTULO_TIPO[item.tipo]}</Chip>
      {item.horizonte ? (
        <span className="rounded px-1.5 py-0.5 text-[11px] font-bold text-white" style={{ backgroundColor: COR_HORIZONTE[item.horizonte].hex }}>
          {item.horizonte} · {COR_HORIZONTE[item.horizonte].titulo}
        </span>
      ) : (
        <Chip tom="ambar">Sem horizonte</Chip>
      )}
      {item.prioridade ? <Chip tom={item.prioridade === "ALTA" ? "vermelho" : item.prioridade === "MEDIA" ? "ambar" : "cinza"}>Prioridade {ROTULO_PRIORIDADE[item.prioridade].toLowerCase()}</Chip> : null}
      {item.duvida ? <Chip tom="ambar">Em dúvida</Chip> : null}
      {estado?.atrasado ? <Chip tom="vermelho">Atrasado</Chip> : estado?.bloqueado ? <Chip tom="vermelho">Bloqueado</Chip> : estado?.emRisco ? <Chip tom="ambar">Em risco</Chip> : null}
      {estado?.standby ? <Chip>Stand by</Chip> : null}
      {estado?.concluido ? <Chip tom="verde">Concluído</Chip> : null}
    </span>
  );

  return (
    <Gaveta
      aoFechar={aoFechar}
      subtitulo={subtitulo}
      titulo={
        <span>
          <span className="mr-2 text-[13px] font-semibold tabular-nums text-gray-400">#{item.numero}</span>
          {item.nome}
        </span>
      }
    >
      {item.arquivado ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] text-amber-900">
          <span>Este item está arquivado e fora das telas e dos números.</span>
          {amb.editar ? (
            <button
              type="button"
              className={botao}
              onClick={() => {
                void amb.salvar(id, { arquivado: false }).then((ok) => {
                  if (ok) amb.avisar(`Item #${item.numero} restaurado.`);
                });
              }}
            >
              Restaurar
            </button>
          ) : null}
        </div>
      ) : null}

      <Bloco titulo="Projeto no app">
        {projeto ? (
          <div className="space-y-3 rounded-xl border border-gray-200 bg-gray-50/60 p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <SeloSaude saude={projeto.saude} />
              <Chip tom="teal">{ROTULO_STATUS_PROJETO[projeto.status]}</Chip>
              <span className="text-[12px] text-gray-500">{projeto.nome}</span>
            </div>
            <ProgressBar percent={projeto.percentual} size="sm" />
            <div className="grid grid-cols-4 gap-2 text-center text-[12px] text-gray-600">
              <span>
                <b className="block text-[15px] tabular-nums text-gray-900">{projeto.total}</b>tarefas
              </span>
              <span>
                <b className="block text-[15px] tabular-nums text-gray-900">{projeto.feitas}</b>feitas
              </span>
              <span>
                <b className={`block text-[15px] tabular-nums ${projeto.atrasadas ? "text-rose-700" : "text-gray-900"}`}>{projeto.atrasadas}</b>atrasadas
              </span>
              <span>
                <b className={`block text-[15px] tabular-nums ${projeto.bloqueadas ? "text-rose-700" : "text-gray-900"}`}>{projeto.bloqueadas}</b>bloqueadas
              </span>
            </div>
            {projeto.ultimaAtualizacao ? (
              <p className="rounded-lg bg-white px-3 py-2 text-[12.5px] leading-snug text-gray-700">
                <span className="font-medium">{projeto.ultimaAtualizacao.autor ?? "Alguém"}</span> · {tempoRelativo(projeto.ultimaAtualizacao.em)}: {projeto.ultimaAtualizacao.texto}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Link href={`/projetos/${projeto.id}`} className={botaoPrimario}>
                Abrir no app
              </Link>
              {amb.editar ? (
                <button type="button" className={botao} onClick={() => void desvincular()}>
                  Desligar do projeto
                </button>
              ) : null}
            </div>
          </div>
        ) : item.projectId ? (
          <div className="space-y-2 rounded-xl border border-gray-200 bg-gray-50/60 p-3 text-[13px] text-gray-600">
            <p>{semAcesso ? "Há um projeto ligado, mas ele é particular e você não tem acesso ao andamento." : "Há um projeto ligado, mas o andamento não está disponível agora."}</p>
            {amb.editar ? (
              <button type="button" className={botao} onClick={() => void desvincular()}>
                Desligar do projeto
              </button>
            ) : null}
          </div>
        ) : (
          <div className="space-y-2 rounded-xl border border-dashed border-gray-300 p-3 text-[13px] text-gray-600">
            <p>Ainda não está no app de projetos. Quando estiver, o andamento aparece aqui sozinho.</p>
            {amb.editar && !item.arquivado ? (
              <div className="flex flex-wrap gap-2">
                <button type="button" className={botaoPrimario} onClick={() => amb.virarProjeto(id)}>
                  Levar ao app
                </button>
                <button type="button" className={botao} onClick={() => amb.vincularProjeto(id)}>
                  Já existe no app
                </button>
              </div>
            ) : null}
          </div>
        )}
      </Bloco>

      <Bloco titulo="Atualização da semana">
        {item.ultimaNota ? (
          <p className="mb-2 rounded-lg bg-gray-50 px-3 py-2 text-[12.5px] leading-snug text-gray-700">
            <span className="font-medium">{item.ultimaNota.autor ?? "Alguém"}</span> · {tempoRelativo(item.ultimaNota.em)}: {item.ultimaNota.texto}
          </p>
        ) : (
          <p className="mb-2 text-[12.5px] text-gray-500">Nenhuma atualização registrada ainda.</p>
        )}
        {amb.editar ? (
          <div className="space-y-2">
            <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={3} maxLength={2000} placeholder="O que aconteceu desde a última reunião?" aria-label="Nova atualização" className={`${entrada} resize-y`} />
            <button type="button" className={botaoPrimario} disabled={!nota.trim() || enviando} onClick={() => void registrarNota()}>
              {enviando ? "Registrando…" : "Registrar atualização"}
            </button>
          </div>
        ) : null}
      </Bloco>

      <Bloco titulo="Situação">
        <div className="space-y-3">
          <Campo rotulo="Horizonte" dica="Clique no horizonte marcado para tirar o item da pirâmide.">
            <Segmentado<Horizonte> valor={item.horizonte} opcoes={OPC_HORIZONTE} rotulo="Horizonte" desabilitado={ro} aoMudar={(v) => void amb.salvar(id, { horizonte: v })} />
          </Campo>
          <Campo rotulo="Prioridade">
            <Segmentado<Prioridade> valor={item.prioridade} opcoes={OPC_PRIORIDADE} rotulo="Prioridade" desabilitado={ro} aoMudar={(v) => void amb.salvar(id, { prioridade: v })} />
          </Campo>
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo rotulo="Etapa" dica={doProjeto ? "Vem do projeto ligado no app." : undefined}>
              {doProjeto && estado ? (
                <Chip tom="teal">{ROTULO_ETAPA[estado.etapa]}</Chip>
              ) : (
                <Selecao<Etapa>
                  valor={item.etapa}
                  opcoes={OPC_ETAPA}
                  rotulo="Etapa"
                  desabilitado={ro}
                  aoMudar={(v) => {
                    if (v) void amb.salvar(id, { etapa: v });
                  }}
                  className={CAIXA}
                />
              )}
            </Campo>
            <Campo rotulo="Tipo">
              <Selecao<TipoItem>
                valor={item.tipo}
                opcoes={OPC_TIPO}
                rotulo="Tipo"
                desabilitado={ro}
                aoMudar={(v) => {
                  if (v) void amb.salvar(id, { tipo: v });
                }}
                className={CAIXA}
              />
            </Campo>
          </div>
          {!doProjeto ? (
            <Campo rotulo="Situação do prazo">
              <Segmentado<Situacao> valor={item.situacao} opcoes={OPC_SITUACAO} rotulo="Situação do prazo" desabilitado={ro} aoMudar={(v) => void amb.salvar(id, { situacao: v })} />
            </Campo>
          ) : null}
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            <Interruptor rotulo="Stand by" marcado={doProjeto ? !!estado?.standby : item.standby} desabilitado={ro || doProjeto} dica={doProjeto ? "Vem do projeto (pausado)." : "Fora do foco por enquanto."} aoMudar={(v) => void amb.salvar(id, { standby: v })} />
            <Interruptor rotulo="Em dúvida" marcado={item.duvida} desabilitado={ro} dica="Ainda precisa ser classificado ou excluído." aoMudar={(v) => void amb.salvar(id, { duvida: v })} />
          </div>
        </div>
      </Bloco>

      <Bloco titulo="Quem e quando">
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo rotulo="Responsável">
            <SeletorPessoa valor={item.responsavelId} pessoas={amb.carga.pessoas} rotulo="Responsável" desabilitado={ro} aoMudar={(v) => void amb.salvar(id, { responsavelId: v })} />
          </Campo>
          <Campo rotulo="Prazo" dica={!item.prazo && projeto?.fim ? `Do projeto: ${dataBr(projeto.fim)}` : undefined}>
            <DataEditavel valor={item.prazo} rotulo="Prazo" desabilitado={ro} aoSalvar={(v) => void amb.salvar(id, { prazo: v })} className={CAIXA} />
          </Campo>
          <Campo rotulo="Próximo passo" className="sm:col-span-2">
            <TextoEditavel valor={item.proximoPasso} rotulo="Próximo passo" estilo="campo" desabilitado={ro} placeholder="O que vem agora?" aoSalvar={(v) => void amb.salvar(id, { proximoPasso: v })} />
          </Campo>
          <Campo rotulo="Data do próximo passo">
            <DataEditavel valor={item.proximoPassoData} rotulo="Data do próximo passo" desabilitado={ro} aoSalvar={(v) => void amb.salvar(id, { proximoPassoData: v })} className={CAIXA} />
          </Campo>
          <Campo rotulo="O que precisa para andar" className="sm:col-span-2">
            <TextoEditavel valor={item.precisa} rotulo="O que precisa" multilinha linhas={3} desabilitado={ro} placeholder="Decisão, acesso, pessoa, dado, aprovação…" aoSalvar={(v) => void amb.salvar(id, { precisa: v })} />
          </Campo>
        </div>
      </Bloco>

      <Bloco titulo="Detalhes">
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo rotulo="Nome" className="sm:col-span-2">
            <TextoEditavel valor={item.nome} rotulo="Nome" estilo="campo" obrigatorio desabilitado={ro} aoSalvar={(v) => void (v ? amb.salvar(id, { nome: v }) : undefined)} />
          </Campo>
          <Campo rotulo="Nome completo" className="sm:col-span-2">
            <TextoEditavel valor={item.nomeCompleto} rotulo="Nome completo" estilo="campo" desabilitado={ro} aoSalvar={(v) => void amb.salvar(id, { nomeCompleto: v })} />
          </Campo>
          <Campo rotulo="Resultado esperado" className="sm:col-span-2">
            <TextoEditavel valor={item.resultadoEsperado} rotulo="Resultado esperado" multilinha linhas={3} desabilitado={ro} aoSalvar={(v) => void amb.salvar(id, { resultadoEsperado: v })} />
          </Campo>
          <Campo rotulo="Observação" className="sm:col-span-2">
            <TextoEditavel valor={item.observacao} rotulo="Observação" multilinha linhas={3} desabilitado={ro} aoSalvar={(v) => void amb.salvar(id, { observacao: v })} />
          </Campo>
          <Campo rotulo="O que está bloqueando">
            <TextoEditavel valor={item.bloqueio} rotulo="Bloqueio" estilo="campo" desabilitado={ro} aoSalvar={(v) => void amb.salvar(id, { bloqueio: v })} />
          </Campo>
          <Campo rotulo="Onde (sistema ou local)">
            <TextoEditavel valor={item.onde} rotulo="Onde" estilo="campo" desabilitado={ro} aoSalvar={(v) => void amb.salvar(id, { onde: v })} />
          </Campo>
          <Campo rotulo="Área">
            <TextoEditavel valor={item.area} rotulo="Área" estilo="campo" desabilitado={ro} aoSalvar={(v) => void amb.salvar(id, { area: v })} />
          </Campo>
          <Campo rotulo="Tema">
            <TextoEditavel valor={item.tema} rotulo="Tema" estilo="campo" desabilitado={ro} aoSalvar={(v) => void amb.salvar(id, { tema: v })} />
          </Campo>
        </div>
      </Bloco>

      <Bloco titulo="Critérios de prioridade">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {CRITERIOS.map((x) => (
            <Campo key={x.campo} rotulo={x.rotulo} dica={x.dica}>
              <Selecao
                valor={item[x.campo] == null ? null : String(item[x.campo])}
                opcoes={NOTAS}
                vazio="—"
                rotulo={x.rotulo}
                desabilitado={ro}
                aoMudar={(v) => void amb.salvar(id, alteracaoCriterio(x.campo, v == null ? null : Number(v)))}
                className={CAIXA}
              />
            </Campo>
          ))}
        </div>
        <p className="mt-2 text-[12.5px] text-gray-600">
          {pontos == null ? "Preencha os quatro critérios para calcular a pontuação." : `Pontuação ${pontos} de 100 · sugestão: prioridade ${sugestao ? ROTULO_PRIORIDADE[sugestao].toLowerCase() : "—"}`}
          {pontos != null && sugestao && sugestao !== item.prioridade && amb.editar ? (
            <button type="button" className="ml-2 font-medium text-brand-dark underline" onClick={() => void amb.salvar(id, { prioridade: sugestao })}>
              Usar a sugestão
            </button>
          ) : null}
        </p>
      </Bloco>

      <Bloco titulo="Histórico">
        {erroHistorico ? (
          <p className="text-[12.5px] text-rose-700">
            Não foi possível carregar o histórico.{" "}
            <button type="button" className="underline" onClick={() => void carregarHistorico()}>
              Tentar de novo
            </button>
          </p>
        ) : registros === null ? (
          <p className="text-[12.5px] text-gray-500">Carregando…</p>
        ) : registros.length === 0 ? (
          <p className="text-[12.5px] text-gray-500">Sem registros ainda.</p>
        ) : (
          <ul className="space-y-2.5">
            {registros.slice(0, 40).map((r) => (
              <li key={r.id} className="text-[12.5px] leading-snug text-gray-700">
                <span className="block">{frase(r)}</span>
                <span className="text-[11px] text-gray-400">
                  {r.autor ?? "Alguém"} · {tempoRelativo(r.em)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Bloco>

      {amb.editar && !item.arquivado ? (
        <div className="border-t border-gray-100 pt-4">
          <button
            type="button"
            className={`${botao} !text-rose-700`}
            onClick={() => {
              void amb.salvar(id, { arquivado: true }).then((ok) => {
                if (ok) {
                  amb.avisar("Item arquivado. Dá para restaurar em Ações, filtro Arquivados.");
                  aoFechar();
                }
              });
            }}
          >
            Arquivar item
          </button>
          <p className="mt-1.5 text-[11.5px] text-gray-400">Arquivar não apaga nada: o item some das telas e pode ser restaurado.</p>
        </div>
      ) : null}
    </Gaveta>
  );
}

export default function GavetaItem({ amb, id, aoFechar }: { amb: Ambiente; id: string; aoFechar: () => void }) {
  const c = amb.ctx.find((x) => x.item.id === id) ?? null;
  const item = c?.item ?? amb.carga.itens.find((i) => i.id === id) ?? null;
  useEffect(() => {
    if (!item) aoFechar();
  }, [item, aoFechar]);
  if (!item) return null;
  return <Conteudo amb={amb} item={item} c={c} aoFechar={aoFechar} />;
}
