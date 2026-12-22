"use client";

// Novo item da carteira: so' o nome e' obrigatorio. O numero e' dado pelo sistema (o seguinte ao maior).
import { useState, type FormEvent } from "react";
import { dataIso } from "@/lib/carteira/regras";
import { HORIZONTES, LIMITE_NOME, PRIORIDADES, ROTULO_PRIORIDADE, ROTULO_TIPO, TIPOS, type AlteracaoItem, type Horizonte, type ItemCarteira, type Prioridade, type TipoItem } from "@/lib/carteira/tipos";
import type { Ambiente } from "./ambiente";
import { botao, botaoPrimario, Campo, COR_HORIZONTE, Dialogo, entrada, Segmentado, SeletorPessoa } from "./ui";

const OPC_TIPO: ReadonlyArray<{ valor: TipoItem; rotulo: string }> = TIPOS.map((t) => ({ valor: t, rotulo: ROTULO_TIPO[t] }));
const OPC_HORIZONTE: ReadonlyArray<{ valor: Horizonte; rotulo: string; titulo: string }> = HORIZONTES.map((h) => ({ valor: h, rotulo: h, titulo: COR_HORIZONTE[h].titulo }));
const OPC_PRIORIDADE: ReadonlyArray<{ valor: Prioridade; rotulo: string }> = PRIORIDADES.map((p) => ({ valor: p, rotulo: ROTULO_PRIORIDADE[p] }));

export default function NovoItem({ amb, aoFechar, aoCriar }: { amb: Ambiente; aoFechar: () => void; aoCriar: (id: string) => void }) {
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState<TipoItem>("PROJETO");
  const [horizonte, setHorizonte] = useState<Horizonte | null>(null);
  const [prioridade, setPrioridade] = useState<Prioridade | null>(null);
  const [responsavelId, setResponsavelId] = useState<string | null>(null);
  const [prazo, setPrazo] = useState("");
  const [proximoPasso, setProximoPasso] = useState("");
  const [precisa, setPrecisa] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function criar(e: FormEvent) {
    e.preventDefault();
    if (enviando) return;
    const n = nome.trim();
    if (!n) {
      setErro("Escreva o nome do item.");
      return;
    }
    if (prazo && !dataIso(prazo)) {
      setErro("Prazo inválido.");
      return;
    }
    const corpo: AlteracaoItem & { nome: string } = { nome: n, tipo };
    if (horizonte) corpo.horizonte = horizonte;
    if (prioridade) corpo.prioridade = prioridade;
    if (responsavelId) corpo.responsavelId = responsavelId;
    if (prazo) corpo.prazo = prazo;
    if (proximoPasso.trim()) corpo.proximoPasso = proximoPasso.trim();
    if (precisa.trim()) corpo.precisa = precisa.trim();
    setEnviando(true);
    setErro(null);
    try {
      const r = await fetch("/api/carteira/itens", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error((j && j.error) || "Não foi possível criar o item.");
      const criado = j as ItemCarteira;
      amb.avisar(`Item #${criado.numero} criado.`);
      aoCriar(criado.id);
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível criar o item.");
      setEnviando(false);
    }
  }

  return (
    <Dialogo
      titulo="Novo item da carteira"
      aoFechar={aoFechar}
      rodape={
        <>
          <button type="button" className={botao} onClick={aoFechar}>
            Cancelar
          </button>
          <button type="submit" form="form-novo-item" className={botaoPrimario} disabled={enviando || !nome.trim()}>
            {enviando ? "Criando…" : "Criar item"}
          </button>
        </>
      }
    >
      <form id="form-novo-item" onSubmit={(e) => void criar(e)} className="space-y-4">
        <Campo rotulo="Nome">
          <input autoFocus value={nome} onChange={(e) => setNome(e.target.value)} maxLength={LIMITE_NOME} placeholder="Como o time chama este item" aria-label="Nome do item" className={entrada} />
        </Campo>
        <Campo rotulo="Tipo" dica="Rotinas, manutenções e chamados ficam na carteira, mas não precisam virar projeto.">
          <Segmentado<TipoItem> valor={tipo} opcoes={OPC_TIPO} rotulo="Tipo" permiteLimpar={false} aoMudar={(v) => setTipo(v ?? "PROJETO")} />
        </Campo>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo="Horizonte" dica="Deixe vazio para decidir depois (fica na triagem).">
            <Segmentado<Horizonte> valor={horizonte} opcoes={OPC_HORIZONTE} rotulo="Horizonte" aoMudar={setHorizonte} />
          </Campo>
          <Campo rotulo="Prioridade">
            <Segmentado<Prioridade> valor={prioridade} opcoes={OPC_PRIORIDADE} rotulo="Prioridade" aoMudar={setPrioridade} />
          </Campo>
          <Campo rotulo="Responsável">
            <SeletorPessoa valor={responsavelId} pessoas={amb.carga.pessoas} rotulo="Responsável" aoMudar={setResponsavelId} />
          </Campo>
          <Campo rotulo="Prazo">
            <input type="date" value={prazo} onChange={(e) => setPrazo(e.target.value)} aria-label="Prazo" className={entrada} />
          </Campo>
        </div>
        <Campo rotulo="Próximo passo">
          <input value={proximoPasso} onChange={(e) => setProximoPasso(e.target.value)} placeholder="O que vem agora?" aria-label="Próximo passo" className={entrada} />
        </Campo>
        <Campo rotulo="O que precisa para andar">
          <textarea value={precisa} onChange={(e) => setPrecisa(e.target.value)} rows={2} placeholder="Decisão, acesso, pessoa, dado, aprovação…" aria-label="O que precisa" className={`${entrada} resize-y`} />
        </Campo>
        {erro ? (
          <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
            {erro}
          </p>
        ) : null}
      </form>
    </Dialogo>
  );
}
