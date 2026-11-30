"use client";

import { useEffect, useMemo, useState } from "react";
import { pendenciasOc } from "@/lib/senior/pendenciasOc";
import MapaOC, { type Aprovacao, type TituloVinculado } from "@/components/MapaOC";
import DossiesAutomaticos from "@/components/DossiesAutomaticos";
import EditarDossie from "@/components/EditarDossie";
import BotaoExcel from "@/components/BotaoExcel";
import type { AbaExcel } from "@/lib/exportarExcel";

// Conferência de OC: todas as OCs da Senior com vencimento no período (com ou sem
// título). O financeiro confere e baixa os dossiês.

type Oc = {
  numOcp: string;
  codFil: string;
  codFor: string;
  fornecedorNome: string | null;
  emissao: string | null;
  vencimento: string | null;
  valor: number;
  saldo: number; // VLRLIQ: o que falta receber; menor que o valor = OC atendida em parte
  sitApr: string;
  sitOcp: string;
  numTit: string | null;
  tituloGeradoAqui: boolean;
  temTitulo: boolean; // a Senior ja' tem titulo ligado a esta OC (NF, USU_NUMOCP, digitado, manual ou gerado aqui): sai da lista
  titulos: { numTit: string; codTpt: string; origemTexto: string }[];
  tituloProvavel: { numTit: string; codTpt: string; codFor: string; codFil: string; valor: number; vencimento: string | null; numNfc: string | null } | null;
  digitadoInexistente: boolean; // numero digitado na OC (USU_NUMTIT) que nao existe na Senior
  numNfc: string | null;
  descricao: string | null;
  dossieId: string | null;
  dossieStatus: string | null;
  dossieMotivo: string | null;
  nfs: string[];
  rateio: { linhas: number; valor: number; percentual: number } | null;
};

const SIT_LABEL: Record<string, string> = {
  APR: "Aprovada",
  ANA: "Em análise",
  PRE: "Pré-aprovada",
  REP: "Reprovada",
  CAN: "Cancelada",
};
const SIT_CLASSE: Record<string, string> = {
  APR: "bg-emerald-100 text-emerald-800",
  ANA: "bg-amber-100 text-amber-800",
  PRE: "bg-sky-100 text-sky-800",
  REP: "bg-red-100 text-red-700",
  CAN: "bg-gray-200 text-gray-600",
};

const moeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBr = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");
const hojeIso = (dias = 0) => new Date(Date.now() + dias * 86_400_000).toISOString().slice(0, 10);

export default function ConferenciaOcPage() {
  const [de, setDe] = useState(hojeIso());
  const [ate, setAte] = useState(hojeIso(7));
  const [ocs, setOcs] = useState<Oc[]>([]);
  const [titulosConferidos, setTitulosConferidos] = useState(true);
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const [busca, setBusca] = useState("");
  const [sitSel, setSitSel] = useState<string[]>([]); // vazio = todas
  const [selecionadas, setSelecionadas] = useState<Set<string>>(new Set());
  const [baixando, setBaixando] = useState(false);
  const [gerandoDossie, setGerandoDossie] = useState(false);
  const [detalhe, setDetalhe] = useState<any | null>(null);
  const [detalheOc, setDetalheOc] = useState<Oc | null>(null);
  const [notas, setNotas] = useState<any | null>(null);
  const [ocupadoNf, setOcupadoNf] = useState<string | null>(null);
  const [carregandoDetalhe, setCarregandoDetalhe] = useState<string | null>(null);

  const [ocAberta, setOcAberta] = useState<Aprovacao | null>(null);
  const [codToNomeOC, setCodToNomeOC] = useState<Record<string, string>>({});
  const [titulosDaOC, setTitulosDaOC] = useState<TituloVinculado[]>([]);
  const [carregandoOC, setCarregandoOC] = useState<string | null>(null);

  async function json(res: Response) {
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Erro na requisição");
    return data;
  }

  function carregar() {
    setLoading(true);
    setErro(null);
    fetch(`/api/conferencia-oc?de=${de}&ate=${ate}`)
      .then(json)
      .then((d) => {
        setOcs(d.ocs ?? []);
        setTitulosConferidos(d.titulosConferidos !== false);
        setSelecionadas(new Set());
      })
      .catch((e) => setErro(e.message))
      .finally(() => setLoading(false));
  }

  useEffect(carregar, []); // eslint-disable-line react-hooks/exhaustive-deps

  // O chip da OC abre o descritivo completo (base sincronizada do APPCNS). OC que ainda nao foi sincronizada
  // cai no painel Conferir, que le direto da Senior e funciona para qualquer OC.
  function abrirOC(oc: Oc) {
    const numOcp = oc.numOcp;
    setCarregandoOC(numOcp);
    fetch(`/api/senior/aprovacoes/${numOcp}`)
      .then(json)
      .then((d) => {
        setOcAberta(d.aprovacao);
        setCodToNomeOC(d.codToNome ?? {});
        setTitulosDaOC(d.titulosVinculados ?? []);
      })
      .catch((e) => {
        if (/n[aã]o encontrada/i.test(e.message)) conferir(oc);
        else setAviso(`OC ${numOcp}: ${e.message}`);
      })
      .finally(() => setCarregandoOC(null));
  }

  function carregarNotas(oc: Oc) {
    setNotas(null);
    fetch(`/api/conferencia-oc/notas?numOcp=${oc.numOcp}&codFil=${oc.codFil}`)
      .then(json)
      .then((d) => {
        setNotas(d);
        setOcs((l) => l.map((o) => (o.numOcp === oc.numOcp && o.codFil === oc.codFil ? { ...o, nfs: d.associadas.map((a: any) => a.numeroNf) } : o)));
      })
      .catch((e) => setNotas({ erro: e.message, associadas: [], sugestoes: [] }));
  }

  async function mudarAssociacao(oc: Oc, chaveAcesso: string, metodo: "POST" | "DELETE") {
    setOcupadoNf(chaveAcesso);
    try {
      await fetch("/api/conferencia-oc/associar-nf", {
        method: metodo,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ numOcp: oc.numOcp, codFil: oc.codFil, chaveAcesso }),
      }).then(json);
      carregarNotas(oc);
    } catch (e) {
      setAviso(`OC ${oc.numOcp}: ${(e as Error).message}`);
    } finally {
      setOcupadoNf(null);
    }
  }

  function conferir(oc: Oc) {
    setCarregandoDetalhe(oc.numOcp);
    setAviso(null);
    fetch(`/api/conferencia-oc/detalhe?numOcp=${oc.numOcp}&codFil=${oc.codFil}`)
      .then(json)
      .then((d) => {
        setDetalhe(d);
        setDetalheOc(oc);
        carregarNotas(oc);
      })
      .catch((e) => setAviso(`OC ${oc.numOcp}: ${e.message}`))
      .finally(() => setCarregandoDetalhe(null));
  }

  // Titulo provavel (mesmo fornecedor, valor e vencimento, sem nada ligando na Senior): a pessoa confirma e o vinculo vai para
  // TituloOcVinculo, o mesmo da Programacao de Pagamento. A OC sai desta lista e o titulo aparece ligado a ela la.
  async function confirmarProvavel(o: Oc) {
    const t = o.tituloProvavel;
    if (!t) return;
    const texto = `Ligar o título ${t.codTpt} ${t.numTit} (${moeda(t.valor)}, vence ${dataBr(t.vencimento)}) à OC ${o.numOcp}?\n\nA OC sai da Conferência e o título passa a aparecer ligado a ela na Programação de Pagamento.`;
    if (!window.confirm(texto)) return;
    setConfirmando(o.numOcp);
    setAviso(null);
    try {
      await fetch("/api/conferencia-oc/vincular-titulo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ numOcp: o.numOcp, codFil: o.codFil, numTit: t.numTit, codFor: t.codFor, codFilTitulo: t.codFil }),
      }).then(json);
      setOcs((l) => l.map((x) => (x.numOcp === o.numOcp && x.codFil === o.codFil ? { ...x, temTitulo: true, numTit: t.numTit, tituloProvavel: null } : x)));
      setAviso(`OC ${o.numOcp} ligada ao título ${t.numTit}. Ela segue na Programação de Pagamento.`);
    } catch (e) {
      setAviso(`OC ${o.numOcp}: ${(e as Error).message}`);
    } finally {
      setConfirmando(null);
    }
  }

  async function gerarDossies(lista: Oc[]) {
    if (!lista.length) return;
    setGerandoDossie(true);
    setAviso(null);
    try {
      const r = await fetch("/api/dossies/gerar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ocs: lista.map((o) => ({ numOcp: o.numOcp, codFil: o.codFil })) }),
      }).then(json);
      setOcs((l) => l.map((o) => (r.aceitas.includes(o.numOcp) ? { ...o, dossieStatus: "GERANDO", dossieMotivo: null } : o)));
      setAviso(`Gerando ${r.aceitas.length} dossiê(s), um por vez (cerca de 20 s cada)${r.jaGerando.length ? `; ${r.jaGerando.length} já estava(m) em geração` : ""}. A lista atualiza sozinha.`);
    } catch (e) {
      setAviso((e as Error).message);
    } finally {
      setGerandoDossie(false);
    }
  }

  async function cancelarDossie(o: Oc) {
    try {
      await fetch("/api/dossies/gerar", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ numOcp: o.numOcp, codFil: o.codFil }) }).then(json);
      setOcs((l) => l.map((x) => (x.numOcp === o.numOcp && x.codFil === o.codFil ? { ...x, dossieStatus: "ERRO", dossieMotivo: "Geração cancelada." } : x)));
    } catch (e) {
      setAviso(`OC ${o.numOcp}: ${(e as Error).message}`);
    }
  }

  // Enquanto houver dossiê sendo gerado, atualiza só o status dos dossiês: 8 s DEPOIS da resposta anterior (30/11/2026: com
  // setInterval as recargas se empilhavam quando a Senior demorava, cada uma uma consulta completa).
  const algumGerando = ocs.some((o) => o.dossieStatus === "GERANDO");
  useEffect(() => {
    if (!algumGerando) return;
    let vivo = true;
    let id: ReturnType<typeof setTimeout>;
    const proxima = () => { id = setTimeout(() => {
      fetch(`/api/conferencia-oc?de=${de}&ate=${ate}`)
        .then(json)
        .then((d) => setOcs((atual) => atual.map((o) => ({ ...o, ...(d.ocs.find((n: Oc) => n.numOcp === o.numOcp && n.codFil === o.codFil) ? { dossieId: d.ocs.find((n: Oc) => n.numOcp === o.numOcp && n.codFil === o.codFil).dossieId, dossieStatus: d.ocs.find((n: Oc) => n.numOcp === o.numOcp && n.codFil === o.codFil).dossieStatus, dossieMotivo: d.ocs.find((n: Oc) => n.numOcp === o.numOcp && n.codFil === o.codFil).dossieMotivo } : {}) }))))
        .catch(() => {})
        .finally(() => { if (vivo) proxima(); });
    }, 8000); };
    proxima();
    return () => { vivo = false; clearTimeout(id); };
  }, [algumGerando, de, ate]); // eslint-disable-line react-hooks/exhaustive-deps

  async function baixarDossies() {
    setBaixando(true);
    try {
      const res = await fetch("/api/conferencia-oc/dossies-zip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ocs: [...selecionadas] }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Erro ao gerar o ZIP");
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `dossies-oc-${hojeIso()}.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setAviso((e as Error).message);
    } finally {
      setBaixando(false);
    }
  }

  const doFiltro = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return ocs
      .filter((o) => !sitSel.length || sitSel.includes(o.sitApr))
      .filter((o) => !t || o.numOcp.includes(t) || (o.fornecedorNome ?? "").toLowerCase().includes(t) || (o.numTit ?? "").toLowerCase().includes(t));
  }, [ocs, busca, sitSel]);
  // so' OCs sem titulo (filtro da Renata, 20/10): a que ja' virou titulo na Senior segue na Programacao de Pagamento.
  // Numero digitado na OC que nao existe na Senior conta como sem titulo.
  const filtradas = useMemo(() => doFiltro.filter((o) => !o.temTitulo), [doFiltro]);
  const jaComTitulo = doFiltro.length - filtradas.length;

  const total = useMemo(() => filtradas.reduce((s, o) => s + o.valor, 0), [filtradas]);
  const chave = (o: Oc) => o.numOcp;

  // planilha: as OCs que estao na tela (respeita o periodo, a busca e as situacoes marcadas), com as pendencias de cada uma
  const statusDossie = (o: Oc) => (o.dossieStatus === "GERANDO" ? "gerando" : o.dossieId ? "pronto" : o.dossieStatus === "ERRO" ? "falhou" : "sem dossiê");
  const textoTitulo = (o: Oc) =>
    o.tituloProvavel ? `provável: ${o.tituloProvavel.numTit} (sem vínculo)` : o.digitadoInexistente && o.numTit ? `${o.numTit} (não existe na Senior)` : "";
  function abasExcel(): AbaExcel[] {
    return [{
      nome: "Conferência de OC",
      observacao: `OCs sem título com vencimento de ${dataBr(de)} até ${dataBr(ate)}${sitSel.length ? ` · situação: ${sitSel.map((s) => SIT_LABEL[s]).join(", ")}` : ""}${busca.trim() ? ` · busca: ${busca.trim()}` : ""}`,
      colunas: [
        { titulo: "Vencimento", tipo: "data" }, { titulo: "OC", largura: 10 }, { titulo: "Filial", largura: 7 }, { titulo: "Fornecedor", largura: 44 }, { titulo: "Valor", tipo: "moeda" },
        { titulo: "Aprovação", largura: 14 }, { titulo: "NF", largura: 18 }, { titulo: "Título", largura: 14 }, { titulo: "Pendências", largura: 36 }, { titulo: "Dossiê", largura: 12 }, { titulo: "Descrição", largura: 50 },
      ],
      linhas: filtradas.map((o) => [o.vencimento, o.numOcp, o.codFil, o.fornecedorNome || `Fornecedor ${o.codFor}`, o.valor, SIT_LABEL[o.sitApr] ?? o.sitApr, o.nfs.join(", "), textoTitulo(o), pendenciasOc(o).join(" · "), statusDossie(o), o.descricao ?? ""]),
      rodape: ["", "", "", "TOTAL", total, "", "", "", "", "", ""],
    }];
  }
  const todasMarcadas = filtradas.length > 0 && filtradas.every((o) => selecionadas.has(chave(o)));

  function alternar(o: Oc) {
    setSelecionadas((s) => {
      const n = new Set(s);
      n.has(chave(o)) ? n.delete(chave(o)) : n.add(chave(o));
      return n;
    });
  }

  return (
    <div className="p-6">
      <div className="mb-5">
        <h1 className="text-xl font-semibold">Conferência de OC</h1>
        <p className="mt-0.5 text-sm text-gray-500">
          Todas as ordens de compra da Senior com vencimento no período que ainda não têm título. Confira a OC e a aprovação.
        </p>
      </div>

      <DossiesAutomaticos />

      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-gray-100 bg-white p-3.5 shadow-sm">
        <span className="text-[11px] font-medium uppercase tracking-wide text-gray-400">Vencimento</span>
        <input type="date" value={de} onChange={(e) => setDe(e.target.value)} className="rounded-lg border border-gray-200 px-2 py-1.5 text-sm" />
        <span className="text-sm text-gray-500">até</span>
        <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} className="rounded-lg border border-gray-200 px-2 py-1.5 text-sm" />
        <button onClick={carregar} disabled={loading || !de || !ate || de > ate} className="rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">
          {loading ? "Consultando a Senior…" : "Buscar"}
        </button>
        <input type="text" placeholder="OC, fornecedor ou título…" value={busca} onChange={(e) => setBusca(e.target.value)} className="ml-2 w-56 rounded-lg border border-gray-200 px-3 py-1.5 text-sm" />
        <div className="flex flex-wrap items-center gap-1.5">
          {Object.keys(SIT_LABEL).map((s) => (
            <button
              key={s}
              onClick={() => setSitSel((a) => (a.includes(s) ? a.filter((x) => x !== s) : [...a, s]))}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${sitSel.includes(s) ? "border-brand bg-brand text-white" : "border-gray-200 bg-white text-gray-500 hover:bg-gray-50"}`}
            >
              {SIT_LABEL[s]}
            </button>
          ))}
        </div>
        <button
          onClick={() => gerarDossies(ocs.filter((o) => selecionadas.has(o.numOcp)))}
          disabled={!selecionadas.size || gerandoDossie}
          title="Gera (ou gera de novo) o dossiê das OCs marcadas, pelo próprio sistema"
          className="ml-auto rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 disabled:opacity-40"
        >
          {gerandoDossie ? "Enviando…" : `Gerar dossiês (${selecionadas.size})`}
        </button>
        <button
          onClick={baixarDossies}
          disabled={!selecionadas.size || baixando}
          className="rounded-lg border border-brand px-3 py-1.5 text-sm font-medium text-brand disabled:opacity-40"
        >
          {baixando ? "Montando ZIP…" : `Baixar dossiês (${selecionadas.size})`}
        </button>
      </div>

      {erro && <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{erro}</div>}
      {!titulosConferidos && !erro && ocs.length > 0 && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          A Senior não respondeu a conferência dos títulos agora: a lista usou só o número digitado na OC e pode trazer OC que já tem título (pela NF ou vínculo). Busque de novo em instantes.
        </div>
      )}
      {aviso && (
        <div className="mb-4 cursor-pointer rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900" onClick={() => setAviso(null)}>
          {aviso} <span className="text-amber-600">(clique pra fechar)</span>
        </div>
      )}

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-gray-500">
          {filtradas.length} OC{filtradas.length === 1 ? "" : "s"} · total {moeda(total)}
          {jaComTitulo > 0 && (
            <span className="text-gray-400" title="Já têm título na Senior (pela NF de compra, pelo campo OC do título, pelo número digitado na OC ou por vínculo confirmado). Seguem na Programação de Pagamento.">
              {" "}· {jaComTitulo} já com título (seguem na Programação de Pagamento)
            </span>
          )}
        </p>
        <BotaoExcel arquivo="conferencia-de-oc" gerar={abasExcel} desabilitado={filtradas.length === 0} />
      </div>

      <div className="overflow-x-auto rounded-xl border border-gray-100 bg-white shadow-sm">
        <table className="w-full text-[13px]">
          <thead className="bg-gray-50 text-left text-[11px] uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-3 py-2">
                <input
                  type="checkbox"
                  checked={todasMarcadas}
                  onChange={() => setSelecionadas(todasMarcadas ? new Set() : new Set(filtradas.map(chave)))}
                  aria-label="Selecionar todas"
                />
              </th>
              <th className="px-3 py-2 font-medium">Vencimento</th>
              <th className="px-3 py-2 font-medium">OC</th>
              <th className="px-3 py-2 font-medium">Fornecedor</th>
              <th className="px-3 py-2 text-right font-medium">Valor</th>
              <th className="px-3 py-2 font-medium">Aprovação</th>
              <th className="px-3 py-2 font-medium">NF</th>
              <th className="px-3 py-2 font-medium">Título</th>
              <th className="px-3 py-2 font-medium">Dossiê</th>
            </tr>
          </thead>
          <tbody>
            {filtradas.map((o, i) => {
              const pend = pendenciasOc(o);
              return (
              <tr key={`${o.codFil}-${o.numOcp}`} className={pend.length ? "bg-red-50" : i % 2 === 1 ? "bg-gray-50/60" : undefined}>
                <td className="px-3 py-1.5">
                  <input type="checkbox" checked={selecionadas.has(chave(o))} onChange={() => alternar(o)} aria-label={`Selecionar OC ${o.numOcp}`} />
                </td>
                <td className="px-3 py-1.5 tabular-nums text-gray-500">{dataBr(o.vencimento)}</td>
                <td className="px-3 py-1.5">
                  <button
                    onClick={() => abrirOC(o)}
                    disabled={carregandoOC === o.numOcp}
                    title={o.descricao ?? "Abrir o descritivo da OC"}
                    className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-700 underline decoration-dotted underline-offset-2 disabled:opacity-50"
                  >
                    OC {o.numOcp}
                    {carregandoOC === o.numOcp && "…"}
                  </button>
                  {pend.length > 0 && (
                    <div className="mt-0.5 text-[11px] font-medium text-red-700" title="Pendências desta OC">
                      ⚠ {pend.join(" · ")}
                    </div>
                  )}
                </td>
                <td className="max-w-[240px] truncate px-3 py-1.5" title={o.fornecedorNome ?? ""}>
                  {o.fornecedorNome || `Fornecedor ${o.codFor}`}
                </td>
                <td className="px-3 py-1.5 text-right tabular-nums">
                  {moeda(o.valor)}
                  {o.saldo > 0 && o.saldo < o.valor - 0.005 && (
                    <div className="text-[11px] text-gray-400" title="OC atendida em parte pela NF de compra: este é o saldo que ainda falta (VLRLIQ)">
                      saldo {moeda(o.saldo)}
                    </div>
                  )}
                </td>
                <td className="px-3 py-1.5">
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${SIT_CLASSE[o.sitApr] ?? "bg-gray-100 text-gray-700"}`}>
                    {SIT_LABEL[o.sitApr] ?? (o.sitApr || "—")}
                  </span>
                </td>
                <td className="px-3 py-1.5 text-gray-600">{o.nfs.length ? o.nfs.join(", ") : <span className="text-gray-300">—</span>}</td>
                <td className="px-3 py-1.5">
                  {o.tituloProvavel ? (
                    <div className="flex flex-col items-start gap-1">
                      <span
                        className="rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 text-[11px] font-medium text-sky-900"
                        title={`Título aberto na Senior do mesmo fornecedor, ${o.tituloProvavel.numNfc && o.tituloProvavel.numNfc === o.numNfc ? `com a NF ${o.numNfc} digitada na OC` : "com o mesmo vencimento e valor compatível"}, mas nada liga os dois (nem a NF de compra, nem o campo OC do título, nem o número digitado na OC). Confira e confirme para não gerar um título duplicado.`}
                      >
                        provável: {o.tituloProvavel.codTpt} {o.tituloProvavel.numTit} · {moeda(o.tituloProvavel.valor)}
                      </span>
                      <button
                        onClick={() => confirmarProvavel(o)}
                        disabled={confirmando === o.numOcp}
                        className="text-[11px] text-sky-800 underline decoration-dotted underline-offset-2 disabled:opacity-50"
                      >
                        {confirmando === o.numOcp ? "Ligando…" : "é este: ligar à OC"}
                      </button>
                    </div>
                  ) : o.digitadoInexistente && o.numTit ? (
                    <button
                      onClick={() => conferir(o)}
                      disabled={carregandoDetalhe === o.numOcp}
                      title={`O título ${o.numTit} foi digitado na OC (USU_NUMTIT), mas não existe na Senior para este fornecedor nem para outro do mesmo grupo. Clique para conferir a OC.`}
                      className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-900 disabled:opacity-50"
                    >
                      {carregandoDetalhe === o.numOcp ? "Consultando…" : `${o.numTit} · não existe no Senior`}
                    </button>
                  ) : o.temTitulo && o.numTit ? (
                    <span className="font-medium text-gray-800" title={o.titulos.map((t) => `${t.codTpt} ${t.numTit}: ${t.origemTexto}`).join("\n") || undefined}>
                      {o.numTit}
                    </span>
                  ) : (
                    <button
                      onClick={() => conferir(o)}
                      disabled={carregandoDetalhe === o.numOcp}
                      className="rounded-lg border border-brand px-2.5 py-1 text-[11px] font-medium text-brand disabled:opacity-50"
                    >
                      {carregandoDetalhe === o.numOcp ? "Consultando…" : "Conferir"}
                    </button>
                  )}
                </td>
                <td className="px-3 py-1.5">
                  {o.dossieStatus === "GERANDO" ? (
                    <div className="flex flex-col items-start gap-0.5">
                      <span className="text-amber-700">gerando…</span>
                      <button onClick={() => cancelarDossie(o)} className="text-[11px] text-gray-500 underline decoration-dotted underline-offset-2 hover:text-red-600">
                        cancelar
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col items-start gap-0.5">
                      {o.dossieId ? (
                        <>
                          <a href={`/api/dossies/${o.dossieId}/arquivo`} target="_blank" rel="noreferrer" className="text-brand underline decoration-dotted underline-offset-2">
                            abrir PDF
                          </a>
                          <EditarDossie dossieId={o.dossieId} rotulo={`OC ${o.numOcp}${o.fornecedorNome ? ` — ${o.fornecedorNome}` : ""}`} />
                        </>
                      ) : (
                        <span className={o.dossieStatus === "ERRO" ? "text-red-700" : "text-gray-400"} title={o.dossieMotivo ?? undefined}>
                          {o.dossieStatus === "ERRO" ? "falhou" : "sem dossiê"}
                        </span>
                      )}
                      <button onClick={() => gerarDossies([o])} className="text-[11px] text-gray-500 underline decoration-dotted underline-offset-2 hover:text-gray-700">
                        {o.dossieId ? "gerar de novo" : o.dossieStatus === "ERRO" ? "tentar de novo" : "gerar"}
                      </button>
                    </div>
                  )}
                </td>
              </tr>
              );
            })}
            {!filtradas.length && (
              <tr>
                <td colSpan={9} className="px-4 py-6 text-center text-gray-400">
                  {loading ? "Consultando a Senior…" : "Nenhuma OC com vencimento nesse período/filtro."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {detalhe && detalheOc && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" onClick={() => setDetalhe(null)}>
          <div className="my-6 w-full max-w-3xl rounded-xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">
                  OC {detalhe.oc.numOcp} — {detalhe.oc.fornecedorNome ?? `Fornecedor ${detalhe.oc.codFor}`}
                </h2>
                <p className="text-sm text-gray-500">
                  Vencimento {dataBr(detalhe.oc.vencimento)} · {moeda(detalhe.oc.valor)}
                  {detalhe.oc.saldo > 0 && detalhe.oc.saldo < detalhe.oc.valor - 0.005 ? ` (saldo ${moeda(detalhe.oc.saldo)})` : ""} · filial {detalhe.oc.codFil}
                </p>
              </div>
              <button onClick={() => setDetalhe(null)} className="text-gray-400 hover:text-gray-600" aria-label="Fechar">
                ✕
              </button>
            </div>
            {detalhe.oc.descricao && <p className="mb-3 rounded-lg bg-gray-50 p-2.5 text-[13px] text-gray-700">{detalhe.oc.descricao}</p>}

            <h3 className="mb-1.5 text-sm font-semibold">Aprovação multinível</h3>
            {detalhe.aprovacao ? (
              <div className="mb-4 text-[13px]">
                <p className={`mb-2 rounded-lg px-3 py-2 font-medium ${detalhe.aprovacao.completa ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
                  {detalhe.aprovacao.completa
                    ? `Totalmente aprovada (níveis exigidos: ${detalhe.aprovacao.nivelExigido ?? "—"})`
                    : detalhe.aprovacao.motivoIncompleta}
                </p>
                {detalhe.aprovacao.eventos.length > 0 && (
                  <table className="mb-2 w-full">
                    <thead className="text-left text-[11px] uppercase text-gray-500">
                      <tr>
                        <th className="py-1">Nível</th>
                        <th>Centro de custo</th>
                        <th>Aprovador</th>
                        <th>Data</th>
                        <th>Situação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detalhe.aprovacao.eventos.map((e: any, i: number) => (
                        <tr key={i} className="border-t border-gray-100">
                          <td className="py-1">{e.nivel}</td>
                          <td>{e.codCcu}</td>
                          <td>{e.por.nome}</td>
                          <td>{dataBr(e.data)}</td>
                          <td className={e.situacao === "APR" ? "text-emerald-700" : "text-red-700"}>{e.situacao === "APR" ? "Aprovou" : "Reprovou"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {detalhe.aprovacao.niveisPendentes.length > 0 && (
                  <p className="mb-2 text-amber-800">Nível(is) sem aprovação: {detalhe.aprovacao.niveisPendentes.join(", ")}</p>
                )}
                <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-gray-400">Aprovadores cadastrados por centro de custo</p>
                {detalhe.aprovacao.ccus.map((c: any) => (
                  <p key={c.codCcu} className="text-gray-600">
                    <strong>{c.codCcu}</strong> {c.descricao ?? ""} ({c.percentual}% · {moeda(c.valor)}):{" "}
                    {c.aprovadoresCadastrados.map((n: any) => `N${n.nivel} ${n.pessoas.map((p: any) => p.nome).join("/") || "—"}`).join(" · ")}
                  </p>
                ))}
              </div>
            ) : (
              <p className="mb-4 text-sm text-red-700">Não foi possível ler a aprovação desta OC.</p>
            )}

            <h3 className="mb-1.5 text-sm font-semibold">Nota fiscal</h3>
            <div className="mb-4 text-[13px]">
              {!notas ? (
                <p className="text-gray-500">Buscando notas no eDocs…</p>
              ) : (
                <>
                  {notas.erro && <p className="mb-2 text-red-700">{notas.erro}</p>}
                  {notas.avisoEdocs && <p className="mb-2 text-amber-800">{notas.avisoEdocs}</p>}
                  {notas.associadas.length > 0 && (
                    <div className="mb-2">
                      <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-gray-400">Associadas a esta OC</p>
                      {notas.associadas.map((a: any) => (
                        <div key={a.chaveAcesso} className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 py-1.5">
                          <span>
                            <strong>NF {a.numeroNf}</strong> série {a.serie} · {a.emitente} · {moeda(a.valor)} · emitida {dataBr(a.emissao ? String(a.emissao).slice(0, 10) : null)}
                            <br />
                            <span className="text-gray-500">
                              {a.naSenior?.lancada ? "Lançada no Senior" : "Ainda não lançada no Senior"}
                              {a.naSenior?.tituloDaNf ? ` · título gerado pela NF: ${a.naSenior.tituloDaNf}` : ""} · associada por {a.associadoPor}
                            </span>
                          </span>
                          <button onClick={() => mudarAssociacao(detalheOc, a.chaveAcesso, "DELETE")} disabled={ocupadoNf === a.chaveAcesso} className="text-[12px] text-red-700 underline disabled:opacity-50">
                            desfazer
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-gray-400">Sugestões do eDocs (você escolhe)</p>
                  {notas.sugestoes.length === 0 && <p className="text-gray-500">Nenhuma nota recebida bate com o fornecedor desta OC. Sem NF ainda (compra pela internet ou fatura internacional), associe depois.</p>}
                  {notas.sugestoes.map((s: any) => (
                    <div key={s.nota.chave} className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 py-1.5">
                      <span>
                        <strong>NF {s.nota.numero}</strong> série {s.nota.serie} · {s.nota.emitente} · {moeda(s.nota.valor)} · {dataBr(s.nota.emissao)}
                        <br />
                        <span className="text-gray-500">
                          {s.motivos.join(" · ")} ({s.pontos} pts)
                          {s.tambemAssociadaA.length ? ` · já associada à OC ${s.tambemAssociadaA.join(", ")}` : ""}
                        </span>
                      </span>
                      <button onClick={() => mudarAssociacao(detalheOc, s.nota.chave, "POST")} disabled={ocupadoNf === s.nota.chave} className="rounded-lg border border-brand px-2.5 py-1 text-[12px] font-medium text-brand disabled:opacity-50">
                        Associar
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>

            <h3 className="mb-1.5 text-sm font-semibold">Dados de pagamento que vão no título</h3>
            <div className="mb-4 space-y-0.5 text-[13px] text-gray-700">
              <p>Forma de pagamento: {detalhe.pagamento.formaPagamento ?? detalhe.pagamento.codFpg ?? "—"}</p>
              <p>
                Conta:{" "}
                {detalhe.pagamento.conta
                  ? `banco ${detalhe.pagamento.conta.banco} · ag. ${detalhe.pagamento.conta.agencia} · conta ${detalhe.pagamento.conta.conta} (${detalhe.pagamento.conta.fonte === "oc" ? "digitada na OC" : "cadastro do fornecedor"})`
                  : "não identificada"}
              </p>
              <p>PIX: {detalhe.pagamento.pix ? `${detalhe.pagamento.pix.valor} (tipo ${detalhe.pagamento.pix.tipo})` : "não informado"}</p>
              <p>Favorecido (CPF/CNPJ, só para conferência — não vai no título): {detalhe.pagamento.documentoFavorecido ?? "—"}</p>
              {detalhe.pagamento.avisos.map((a: string, i: number) => (
                <p key={i} className="text-amber-800">
                  ⚠ {a}
                </p>
              ))}
            </div>

            {(() => {
              const assoc: any[] = notas?.associadas ?? [];
              const comTitulo = assoc.find((a) => a.naSenior?.tituloDaNf);
              const naoLancada = assoc.filter((a) => !a.naSenior?.lancada);
              if (comTitulo)
                return <p className="mb-2 rounded-lg bg-emerald-50 px-3 py-2 text-[13px] text-emerald-800">A NF {comTitulo.numeroNf} já gerou o título {comTitulo.naSenior.tituloDaNf} na Senior — siga na Programação de Pagamento.</p>;
              if (naoLancada.length)
                return <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-900">NF {naoLancada.map((a) => a.numeroNf).join(", ")} ainda não lançada na Senior. Lance a NF na Senior (o título nasce da entrada).</p>;
              return null;
            })()}
            {detalhe.titulos?.length > 0 && (
              <div className="mb-2 rounded-lg bg-emerald-50 px-3 py-2 text-[13px] text-emerald-800">
                {detalhe.titulos.map((t: any) => (
                  <p key={`${t.codFor}-${t.numTit}`}>
                    Título {t.codTpt} <strong>{t.numTit}</strong> · {moeda(t.valor)} · vence {dataBr(t.vencimento)} — {t.origemTexto}.
                  </p>
                ))}
                <p>Esta OC já tem título na Senior: siga na Programação de Pagamento.</p>
              </div>
            )}
            {!detalhe.titulos?.length && detalhe.tituloProvavel && (
              <p className="mb-2 rounded-lg bg-sky-50 px-3 py-2 text-[13px] text-sky-900">
                Título provável: {detalhe.tituloProvavel.codTpt} <strong>{detalhe.tituloProvavel.numTit}</strong> · {moeda(detalhe.tituloProvavel.valor)} · vence {dataBr(detalhe.tituloProvavel.vencimento)} — mesmo fornecedor, sem nada ligando à OC na Senior. Confira antes de gerar outro título.
              </p>
            )}
            {detalhe.titulosConferidos === false && (
              <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-900">Não foi possível conferir agora na Senior se esta OC já tem título (pela NF ou vínculo).</p>
            )}
            <div className="flex items-center justify-end gap-2">
              {detalhe.numTit && !detalhe.titulos?.length && (
                <span className="text-sm text-gray-600">
                  Número digitado na OC: <strong>{detalhe.numTit}</strong>
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {ocAberta && <MapaOC aprovacao={ocAberta} codToNome={codToNomeOC} titulosVinculados={titulosDaOC} onClose={() => setOcAberta(null)} />}
    </div>
  );
}
