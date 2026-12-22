"use client";

// "Levar ao app": cria um projeto novo no app de projetos a partir do item (mesmas regras de Projetos > Novo projeto) ou liga o item a um projeto que ja existe.
// A Carteira nunca altera um projeto existente: so' le o andamento dele.
import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { chaveTexto, dataBr, sugerirProjetos } from "@/lib/carteira/regras";
import { ROTULO_STATUS_PROJETO, ROTULO_TIPO, type ItemCarteira, type StatusProjeto } from "@/lib/carteira/tipos";
import type { Ambiente } from "./ambiente";
import { botao, botaoPrimario, Campo, Chip, Dialogo, entrada, Segmentado, Vazio } from "./ui";

type Opcoes = {
  centrosParaProjeto: Array<{ codccu: string; nome: string; tipo: string }>;
  equipes: Array<{ id: string; name: string }>;
  nucleos: Array<{ id: string; name: string }>;
  pessoas: Array<{ id: string; name: string }>;
};
type ProjetoLista = { id: string; name: string; status: string; equipe: string };
type Modo = "virar" | "vincular";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

async function lerErro(r: Response, padrao: string): Promise<string> {
  const j = await r.json().catch(() => null);
  return (j && typeof j.error === "string" && j.error) || padrao;
}

function Virar({ amb, item, aoFechar }: { amb: Ambiente; item: ItemCarteira; aoFechar: () => void }) {
  const padroes = amb.carga.padroes;
  const [opcoes, setOpcoes] = useState<Opcoes | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [busca, setBusca] = useState("");
  const [codccu, setCodccu] = useState(padroes.codccu ?? "");
  const [teamId, setTeamId] = useState(padroes.teamId ?? "");
  const [nucleoId, setNucleoId] = useState(padroes.nucleoId ?? "");
  const [donoId, setDonoId] = useState(item.responsavelId ?? "");
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState(item.prazo ?? "");
  const [primeiraTarefa, setPrimeiraTarefa] = useState(!!item.proximoPasso);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [criado, setCriado] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    fetch("/api/demandas/opcoes", { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error("falhou");
        return (await r.json()) as Partial<Opcoes>;
      })
      .then((o) => {
        if (!vivo) return;
        setOpcoes({
          centrosParaProjeto: o.centrosParaProjeto ?? [],
          equipes: o.equipes ?? [],
          nucleos: o.nucleos ?? [],
          pessoas: o.pessoas ?? [],
        });
      })
      .catch(() => {
        if (vivo) setFalhou(true);
      });
    return () => {
      vivo = false;
    };
  }, []);

  // os padroes guardados podem apontar para algo que nao existe mais: nesse caso volta para "escolher"
  useEffect(() => {
    if (!opcoes) return;
    if (codccu && !opcoes.centrosParaProjeto.some((c) => c.codccu === codccu)) setCodccu("");
    if (teamId && !opcoes.equipes.some((e) => e.id === teamId)) setTeamId("");
    if (nucleoId && !opcoes.nucleos.some((n) => n.id === nucleoId)) setNucleoId("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opcoes]);

  const centros = useMemo(() => {
    if (!opcoes) return [];
    const k = chaveTexto(busca);
    return opcoes.centrosParaProjeto.filter((c) => c.codccu === codccu || !k || chaveTexto(`${c.codccu} ${c.nome}`).includes(k));
  }, [opcoes, busca, codccu]);
  const grupos = useMemo(() => {
    const m = new Map<string, typeof centros>();
    for (const c of centros) {
      const lista = m.get(c.tipo) ?? [];
      lista.push(c);
      m.set(c.tipo, lista);
    }
    return Array.from(m.entries());
  }, [centros]);

  async function criar(e: FormEvent) {
    e.preventDefault();
    if (enviando) return;
    if (!codccu) {
      setErro("Escolha o centro de custo do projeto: é nele que caem as horas do Timesheet.");
      return;
    }
    if (inicio && fim && fim < inicio) {
      setErro("O fim não pode ser antes do início.");
      return;
    }
    setEnviando(true);
    setErro(null);
    try {
      const r = await fetch(`/api/carteira/itens/${item.id}/projeto`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codccu, teamId: teamId || null, nucleoId: nucleoId || null, donoId: donoId || null, inicio: inicio || null, fim: fim || null, primeiraTarefa: primeiraTarefa && !!item.proximoPasso }),
      });
      if (!r.ok) throw new Error(await lerErro(r, "Não foi possível criar o projeto."));
      const j = (await r.json()) as { projectId: string };
      setCriado(j.projectId);
      amb.avisar("Projeto criado no app e ligado ao item.");
      await amb.recarregar();
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível criar o projeto.");
    } finally {
      setEnviando(false);
    }
  }

  if (criado) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13.5px] text-emerald-900">O projeto foi criado e ligado ao item #{item.numero}. A partir de agora o andamento aparece na Carteira sozinho.</div>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={botao} onClick={aoFechar}>
            Fechar
          </button>
          <Link href={`/projetos/${criado}`} className={botaoPrimario}>
            Abrir o projeto
          </Link>
        </div>
      </div>
    );
  }

  if (falhou) return <Vazio>Não foi possível carregar as opções (centros de custo e equipes). Feche e tente de novo.</Vazio>;
  if (!opcoes) return <Vazio>Carregando as opções…</Vazio>;

  return (
    <form onSubmit={(e) => void criar(e)} className="space-y-4">
      <p className="rounded-lg bg-gray-50 px-3 py-2 text-[12.5px] leading-snug text-gray-600">
        Cria o projeto <b>{item.nome}</b> no app de projetos, com horizonte {item.horizonte ?? "não definido"}, e liga ao item #{item.numero}. Não altera nenhum projeto que já existe.
      </p>

      <Campo rotulo="Centro de custo (obrigatório)" dica="É nele que caem as horas do Timesheet automático do projeto.">
        <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por código ou nome…" aria-label="Buscar centro de custo" className={`${entrada} mb-2`} />
        <select value={codccu} onChange={(e) => setCodccu(e.target.value)} aria-label="Centro de custo" className={entrada}>
          <option value="">Escolher…</option>
          {grupos.map(([tipo, lista]) => (
            <optgroup key={tipo} label={cap(tipo)}>
              {lista.map((c) => (
                <option key={c.codccu} value={c.codccu}>
                  {c.codccu} · {c.nome}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </Campo>

      <div className="grid gap-4 sm:grid-cols-2">
        <Campo rotulo="Equipe" dica={opcoes.equipes.length ? undefined : "Você não gere nenhuma equipe: uma equipe nova será criada com você como gestor."}>
          <select value={teamId} onChange={(e) => setTeamId(e.target.value)} aria-label="Equipe" className={entrada}>
            <option value="">Criar uma equipe nova (você como gestor)</option>
            {opcoes.equipes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Campo>
        <Campo rotulo="Núcleo" dica="Só quem gere o núcleo (ou o administrador) pode associar.">
          <select value={nucleoId} onChange={(e) => setNucleoId(e.target.value)} aria-label="Núcleo" className={entrada}>
            <option value="">Nenhum</option>
            {opcoes.nucleos.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </select>
        </Campo>
        <Campo rotulo="Dono do projeto" dica="Por padrão, o responsável do item.">
          <select value={donoId} onChange={(e) => setDonoId(e.target.value)} aria-label="Dono do projeto" className={entrada}>
            <option value="">Eu</option>
            {opcoes.pessoas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Início">
            <input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} aria-label="Início" className={entrada} />
          </Campo>
          <Campo rotulo="Fim">
            <input type="date" value={fim} onChange={(e) => setFim(e.target.value)} aria-label="Fim" className={entrada} />
          </Campo>
        </div>
      </div>

      <label className={`flex items-start gap-2 text-[13px] ${item.proximoPasso ? "text-gray-700" : "text-gray-400"}`}>
        <input type="checkbox" className="mt-0.5" checked={primeiraTarefa && !!item.proximoPasso} disabled={!item.proximoPasso} onChange={(e) => setPrimeiraTarefa(e.target.checked)} />
        <span>
          Criar a primeira tarefa com o próximo passo
          <span className="block text-[11.5px] text-gray-400">{item.proximoPasso ? `“${item.proximoPasso}”${item.proximoPassoData ? ` · ${dataBr(item.proximoPassoData)}` : ""}` : "O item não tem próximo passo definido."}</span>
        </span>
      </label>

      {erro ? (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
          {erro}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={botao} onClick={aoFechar}>
          Cancelar
        </button>
        <button type="submit" className={botaoPrimario} disabled={enviando || !codccu}>
          {enviando ? "Criando…" : "Criar projeto no app"}
        </button>
      </div>
    </form>
  );
}

function Vincular({ amb, item, aoFechar }: { amb: Ambiente; item: ItemCarteira; aoFechar: () => void }) {
  const [projetos, setProjetos] = useState<ProjetoLista[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [busca, setBusca] = useState("");
  const [ligando, setLigando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    fetch("/api/carteira/projetos", { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error(await lerErro(r, "falhou"));
        return (await r.json()) as { projetos: ProjetoLista[] };
      })
      .then((j) => {
        if (vivo) setProjetos(j.projetos);
      })
      .catch(() => {
        if (vivo) setFalhou(true);
      });
    return () => {
      vivo = false;
    };
  }, []);

  const sugestoes = useMemo(() => (projetos ? sugerirProjetos(item, projetos) : []), [projetos, item]);
  const idsSugeridos = useMemo(() => new Set(sugestoes.map((s) => s.projeto.id)), [sugestoes]);
  const lista = useMemo(() => {
    if (!projetos) return [];
    const k = chaveTexto(busca);
    return projetos.filter((p) => (!k || chaveTexto(`${p.name} ${p.equipe}`).includes(k)) && (k || !idsSugeridos.has(p.id))).slice(0, 80);
  }, [projetos, busca, idsSugeridos]);

  async function ligar(p: ProjetoLista) {
    if (ligando) return;
    setLigando(p.id);
    setErro(null);
    try {
      const r = await fetch(`/api/carteira/itens/${item.id}/projeto`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId: p.id }) });
      if (!r.ok) throw new Error(await lerErro(r, "Não foi possível ligar ao projeto."));
      amb.avisar(`Item #${item.numero} ligado ao projeto “${p.name}”.`);
      await amb.recarregar();
      aoFechar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível ligar ao projeto.");
      setLigando(null);
    }
  }

  const linha = (p: ProjetoLista, parecido: boolean) => (
    <li key={p.id} className="flex items-center gap-3 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13.5px] font-medium text-gray-900">{p.name}</div>
        <div className="truncate text-[12px] text-gray-500">
          {p.equipe} · {ROTULO_STATUS_PROJETO[p.status as StatusProjeto] ?? p.status}
        </div>
      </div>
      {parecido ? <Chip tom="verde">Parecido</Chip> : null}
      <button type="button" className={botao} disabled={!!ligando} onClick={() => void ligar(p)}>
        {ligando === p.id ? "Ligando…" : "Ligar"}
      </button>
    </li>
  );

  if (falhou) return <Vazio>Não foi possível carregar os projetos. Feche e tente de novo.</Vazio>;
  if (!projetos) return <Vazio>Carregando os projetos…</Vazio>;

  return (
    <div className="space-y-3">
      <p className="rounded-lg bg-gray-50 px-3 py-2 text-[12.5px] leading-snug text-gray-600">
        Liga o item #{item.numero} a um projeto que já existe no app. O projeto não é alterado: a Carteira só lê o andamento dele. Aparecem os projetos que você pode ver e que ainda não estão em outro item.
      </p>
      {sugestoes.length && !busca ? (
        <div>
          <h4 className="mb-1 text-[11.5px] font-semibold uppercase tracking-wide text-gray-500">Parecem ser este item</h4>
          <ul className="divide-y divide-gray-100 rounded-xl border border-emerald-200 bg-emerald-50/40 px-3">{sugestoes.map((s) => linha(s.projeto, true))}</ul>
        </div>
      ) : null}
      <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar projeto por nome ou equipe…" aria-label="Buscar projeto" className={entrada} />
      {lista.length === 0 ? <Vazio>{busca ? "Nenhum projeto com essa busca." : "Não há outros projetos livres para ligar."}</Vazio> : <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 px-3">{lista.map((p) => linha(p, false))}</ul>}
      {erro ? (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
          {erro}
        </p>
      ) : null}
    </div>
  );
}

export default function DialogoProjeto({ amb, modo, itemId, aoFechar }: { amb: Ambiente; modo: Modo; itemId: string; aoFechar: () => void }) {
  const [aba, setAba] = useState<Modo>(modo);
  const item = amb.carga.itens.find((i) => i.id === itemId);
  // so' avisa "ja esta ligado" se ja estava ligado ao abrir: depois de criar o projeto aqui, o item passa a ter projeto e a mensagem de sucesso precisa continuar na tela
  const [ligadoAoAbrir] = useState(() => !!amb.carga.itens.find((i) => i.id === itemId)?.projectId);
  useEffect(() => {
    if (!item) aoFechar();
  }, [item, aoFechar]);
  if (!item) return null;
  return (
    <Dialogo titulo={`Levar ao app · #${item.numero} ${item.nome.length > 40 ? `${item.nome.slice(0, 40)}…` : item.nome}`} aoFechar={aoFechar} largura="max-w-2xl">
      {ligadoAoAbrir ? (
        <Vazio>Este item já está ligado a um projeto. Desligue-o antes (na gaveta do item) para escolher outro.</Vazio>
      ) : (
        <>
          <Segmentado<Modo>
            valor={aba}
            permiteLimpar={false}
            rotulo="O que fazer"
            aoMudar={(v) => setAba(v ?? "virar")}
            opcoes={[
              { valor: "virar", rotulo: "Criar projeto novo" },
              { valor: "vincular", rotulo: "Ligar a um projeto que já existe" },
            ]}
          />
          {item.tipo !== "PROJETO" ? <p className="text-[12.5px] text-amber-800">Este item é do tipo {ROTULO_TIPO[item.tipo].toLowerCase()}. Tem certeza de que ele precisa ser um projeto?</p> : null}
          {aba === "virar" ? <Virar amb={amb} item={item} aoFechar={aoFechar} /> : <Vincular amb={amb} item={item} aoFechar={aoFechar} />}
        </>
      )}
    </Dialogo>
  );
}
