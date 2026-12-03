"use client";

// Receita linha a linha, mes a mes: cada linha do P0 de receita (Coordenador, Biologo, ...) contra a MESMA linha do contrato no Senior (o medido
// nos pedidos). As duas planilhas descrevem as mesmas atividades; o pareamento e' feito pelo NOME (src/lib/p0/casarReceita.ts) e cada par leva o selo
// da certeza com que foi feito. O que nao tem par aparece a parte ("so' no P0", "so' no Senior"), de modo que o total da tabela fecha com o total do
// P0 e com o total medido. No fim, a soma das linhas e' conferida contra a receita bruta da aba Receita e Medicao (NF + ND + medido sem nota), que
// segue outro criterio e pode diferir mes a mes. So' le e apresenta: nada e' estimado.

import { Fragment, useMemo, useState } from "react";
import type { ContaDoContrato } from "@/lib/custos/agregacao";
import { mesCurto, mesLongo, moeda, moedaCompacta } from "@/lib/custos/formato";
import { casarReceita, compararReceitaPorLinha, itensDoP0, mesFechado, type CelulaMes, type Fechado, type LinhaComparada, type SecaoComparada, type TipoLinha } from "@/lib/p0/casarReceita";
import TabelaFixa from "@/components/custos/tabelaFixa";
import { corDeltaReceita, dinheiroComSinal, pctSinal } from "./comparativoComum";
import { useLinhasMedidas } from "./useLinhasMedidas";

const vc = (v: number) => moedaCompacta(v).replace("R$ ", "");
/** Valor compacto com sinal: "+12,3 mil" / "−4 mil" / "0". */
const vcSinal = (d: number) => `${d > 0.005 ? "+" : d < -0.005 ? "−" : ""}${vc(Math.abs(d))}`;
const VAZIO = <span className="text-gray-300">–</span>;
/** "▶" com o seletor de apresentacao de texto (U+FE0E): sem ele o Windows desenha o botao de play colorido, como emoji. */
const SETA_FECHADA = "▶︎";

const LARGURA_PRIMEIRA = 360; // minimo da primeira coluna (e' a unica elastica)
const LARGURA_MES = 96; // cada coluna de valor dentro de um mes (P0 ou Real)
const LARGURAS_FECHADOS = [136, 136, 140, 76]; // P0, Real, diferenca, % dos meses fechados

type Lado = TipoLinha | "total";
type SerieMes = ReadonlyArray<number | null>;

const SECAO: Record<TipoLinha, { titulo: string; ajuda: string }> = {
  par: { titulo: "Com par no Senior", ajuda: "Itens do P0 e linhas do contrato no Senior que descrevem a mesma atividade (pareadas pelo nome)" },
  soP0: { titulo: "Só no P0", ajuda: "Itens do P0 sem linha correspondente no contrato do Senior: têm previsto, mas não há onde medir" },
  soSenior: { titulo: "Só no Senior", ajuda: "Linhas do contrato no Senior sem item correspondente no P0: foram medidas sem previsão" },
};

const SELO_NOME = {
  parecido: { t: "parecido", c: "bg-amber-100 text-amber-800", ajuda: "O nome no Senior não é igual ao do P0 (palavras coladas, plural ou erro de digitação). Vale conferir." },
  contido: { t: "parcial", c: "bg-amber-100 text-amber-800", ajuda: "O nome de um lado está inteiro dentro do outro, que tem palavras a mais. Vale conferir." },
} as const;

const tituloLinha = (l: LinhaComparada) =>
  l.tipo !== "par" ? l.nome : `P0: ${l.itensP0.map((d) => d.nome).join(" + ")}\nSenior: ${l.linhasSenior.map((d) => d.descricao).join(" + ")}`;

function tituloReal(nome: string, m: string, p: number | null, r: number | null, c: CelulaMes | undefined, mesAtual: string): string | undefined {
  if (r === null) return undefined;
  const base = `${nome} · ${mesCurto(m)}: realizado ${moeda(r)}`;
  if (c && c.delta !== null && p !== null) return `${base} − previsto ${moeda(p)} = ${dinheiroComSinal(c.delta)} (${pctSinal(c.pct)})`;
  if (m === mesAtual) return `${base} (mês em andamento: só entra no desvio quando fechar)`;
  return base;
}

/** P0 e Real de cada mes. Real em verde/vermelho so' em mes fechado de par (faturou mais/menos que o P0); o valor exato esta no title. */
function CelulasMes({ meses, previsto, realizado, celulas, nome, mesAtual }: { meses: ReadonlyArray<string>; previsto: SerieMes | null; realizado: SerieMes | null; celulas?: ReadonlyArray<CelulaMes>; nome: string; mesAtual: string }) {
  return (
    <>
      {meses.map((m, i) => {
        const p = previsto ? previsto[i] ?? null : null;
        const r = realizado ? realizado[i] ?? null : null;
        const c = celulas ? celulas[i] : undefined;
        const delta = c ? c.delta : null;
        return (
          <Fragment key={m}>
            <td className="tm-n border-l border-gray-100 text-gray-600" title={p === null ? undefined : `${nome} · ${mesCurto(m)}: previsto ${moeda(p)}`}>
              {p ? vc(p) : VAZIO}
            </td>
            <td className={`tm-n ${delta === null ? "text-gray-800" : `font-medium ${corDeltaReceita(delta)}`}`} title={tituloReal(nome, m, p, r, c, mesAtual)}>
              {/* zero so' aparece quando era esperado faturar (mes fechado com previsto): "faturou zero"; sem previsto e sem realizado e' traco */}
              {r === null || (r === 0 && !(delta !== null && p !== null && p > 0)) ? VAZIO : vc(r)}
            </td>
          </Fragment>
        );
      })}
    </>
  );
}

/** Os 4 numeros dos meses fechados: P0, Real, diferenca (R$) e %. Linha so' do P0 nao mostra Real; so' do Senior nao mostra P0. */
function BlocoFechado({ f, lado }: { f: Fechado | null; lado: Lado }) {
  // sem nada previsto nem realizado nos meses fechados (ex.: item que so' tem previsto mais adiante) a linha fica toda em traco, nao em "R$ 0,00"
  const semMovimento = !f || (f.previsto === 0 && f.realizado === 0);
  const delta = f && !semMovimento ? f.delta : null;
  const cor = delta === null ? "text-gray-300" : corDeltaReceita(delta);
  return (
    <>
      <td className="tm-n border-l border-gray-100 text-gray-700">{f && !semMovimento && lado !== "soSenior" && f.previsto !== 0 ? moeda(f.previsto) : VAZIO}</td>
      <td className="tm-n text-gray-900">{f && !semMovimento && lado !== "soP0" ? moeda(f.realizado) : VAZIO}</td>
      <td className={`tm-n font-semibold ${cor}`} title={f && delta !== null ? `Realizado ${moeda(f.realizado)} − previsto ${moeda(f.previsto)}` : undefined}>
        {delta === null ? "—" : dinheiroComSinal(delta)}
      </td>
      <td className={`tm-n ${cor}`}>{delta === null ? "—" : pctSinal(f ? f.pct : null)}</td>
    </>
  );
}

function BlocoDetalhe({ previsto, realizado }: { previsto: number | null; realizado: number | null }) {
  return (
    <>
      <td className="tm-n border-l border-gray-100">{previsto === null ? VAZIO : moeda(previsto)}</td>
      <td className="tm-n">{realizado === null ? VAZIO : moeda(realizado)}</td>
      <td className="tm-n">{VAZIO}</td>
      <td className="tm-n">{VAZIO}</td>
    </>
  );
}

function Selos({ l }: { l: LinhaComparada }) {
  if (l.tipo !== "par") return null;
  const k = l.itensP0.length;
  const n = l.linhasSenior.length;
  const nome = l.certeza === "parecido" || l.certeza === "contido" ? SELO_NOME[l.certeza] : null;
  return (
    <>
      {nome && (
        <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${nome.c}`} title={nome.ajuda}>
          {nome.t}
        </span>
      )}
      {l.certeza === "agrupado" ? (
        <span className="shrink-0 whitespace-nowrap rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-800" title={`O P0 tem um item só para esta função e o Senior detalha em ${n} linhas (por frente ou equipe): elas somam neste item.`}>
          {n} linhas
        </span>
      ) : (
        (k > 1 || n > 1) && (
          <span className="shrink-0 whitespace-nowrap rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600" title={`${k} ${k === 1 ? "item" : "itens"} do P0 com este nome contra ${n} ${n === 1 ? "linha" : "linhas"} do Senior: comparados pela soma.`}>
            {k} × {n}
          </span>
        )
      )}
    </>
  );
}

const Etiqueta = ({ t }: { t: "P0" | "Senior" }) => (
  <span className={`shrink-0 rounded px-1 py-px text-[10.5px] font-semibold uppercase tracking-wide ${t === "P0" ? "bg-brand-light text-brand-dark" : "bg-slate-200 text-slate-700"}`}>{t}</span>
);

function LinhaDaTabela({ l, meses, mesAtual, comBloco, multiContratos, aberta, onAlternar }: { l: LinhaComparada; meses: ReadonlyArray<string>; mesAtual: string; comBloco: boolean; multiContratos: boolean; aberta: boolean; onAlternar: () => void }) {
  // so' vale abrir quando ha' o que ver: nome diferente nos dois lados ou mais de um item/linha no par
  const expansivel = l.tipo === "par" && (l.certeza !== "igual" || l.itensP0.length > 1 || l.linhasSenior.length > 1);
  const conteudo = (
    <>
      <span className="line-clamp-2 min-w-0 flex-1 whitespace-normal font-medium leading-[1.2] text-gray-800">{l.nome}</span>
      <Selos l={l} />
    </>
  );
  return (
    <>
      <tr className="hover:bg-gray-50/70">
        <td className="tm-fixa pl-7" title={tituloLinha(l)}>
          {expansivel ? (
            <button type="button" aria-expanded={aberta} onClick={onAlternar} className="flex w-full items-center gap-1.5 text-left">
              <span className="w-3 shrink-0 text-xs text-gray-400">{aberta ? "▼" : SETA_FECHADA}</span>
              {conteudo}
            </button>
          ) : (
            <span className="flex items-center gap-1.5">
              <span className="w-3 shrink-0" />
              {conteudo}
            </span>
          )}
        </td>
        {comBloco && <BlocoFechado f={l.fechado} lado={l.tipo} />}
        <CelulasMes meses={meses} previsto={l.meses.map((c) => c.previsto)} realizado={l.meses.map((c) => c.realizado)} celulas={l.meses} nome={l.nome} mesAtual={mesAtual} />
      </tr>
      {aberta &&
        l.itensP0.map((d, i) => (
          <tr key={`p0|${i}|${d.nome}`} className="text-[12.5px] text-gray-600 [&>td]:bg-gray-50">
            <td className="tm-fixa pl-12" title={`P0: ${d.nome}`}>
              <span className="flex items-center gap-1.5">
                <Etiqueta t="P0" />
                <span className="line-clamp-2 min-w-0 flex-1 whitespace-normal leading-[1.2]">{d.nome}</span>
              </span>
            </td>
            {comBloco && <BlocoDetalhe previsto={d.fechado} realizado={null} />}
            <CelulasMes meses={meses} previsto={d.previstoMes} realizado={null} nome={d.nome} mesAtual={mesAtual} />
          </tr>
        ))}
      {aberta &&
        l.linhasSenior.map((d) => {
          const corte = d.id.lastIndexOf("/");
          const contrato = corte >= 0 ? d.id.slice(0, corte) : "";
          const seq = corte >= 0 ? d.id.slice(corte + 1) : d.id;
          return (
            <tr key={`senior|${d.id}`} className="text-[12.5px] text-gray-600 [&>td]:bg-gray-50">
              <td className="tm-fixa pl-12" title={`Senior${contrato ? ` · contrato ${contrato}` : ""} · linha ${seq}: ${d.descricao}`}>
                <span className="flex items-center gap-1.5">
                  <Etiqueta t="Senior" />
                  {multiContratos && contrato && <span className="shrink-0 text-[11px] text-gray-400">{contrato}</span>}
                  <span className="line-clamp-2 min-w-0 flex-1 whitespace-normal leading-[1.2]">{d.descricao}</span>
                </span>
              </td>
              {comBloco && <BlocoDetalhe previsto={null} realizado={d.fechado} />}
              <CelulasMes meses={meses} previsto={null} realizado={d.realizadoMes} nome={d.descricao} mesAtual={mesAtual} />
            </tr>
          );
        })}
    </>
  );
}

export type ReceitaPorLinhaP0Props = {
  /** as contas do P0 de receita (uma por item da planilha) */
  contas: ReadonlyArray<ContaDoContrato>;
  /** contratos do centro de custo no Senior (numero de medicao): as linhas de todos entram na comparacao */
  numCtrs: ReadonlyArray<string>;
  /** meses mostrados ("aaaa-mm", em ordem) */
  meses: ReadonlyArray<string>;
  periodo: { mesIni: string; mesFim: string };
  /** mes em andamento: o realizado vai ate' ele; o desvio so' conta os meses antes dele */
  mesAtual: string;
  /** receita bruta de cada mes (NF + ND + medido sem nota), para conferir contra a soma das linhas; sem ela nao ha' conferencia */
  receitaBruta?: ReadonlyMap<string, number> | null;
};

export default function ReceitaPorLinhaP0({ contas, numCtrs, meses, periodo, mesAtual, receitaBruta }: ReceitaPorLinhaP0Props) {
  const { mesIni, mesFim } = periodo;
  // `meses` pode chegar como um array novo a cada render do pai: o conteudo (a chave) e' que manda
  const chaveMeses = meses.join(",");
  const mesesE = useMemo(() => (chaveMeses ? chaveMeses.split(",") : []), [chaveMeses]);
  const de = mesesE[0] ?? "";
  const ultimo = mesesE[mesesE.length - 1] ?? "";
  const ate = ultimo && mesAtual && ultimo > mesAtual ? mesAtual : ultimo; // mes por vir nao tem realizado: nao se le
  const lidas = useLinhasMedidas(numCtrs, de, ate);
  const itens = useMemo(() => itensDoP0(contas), [contas]);
  const casamento = useMemo(() => casarReceita(itens, lidas.linhas), [itens, lidas.linhas]);
  const comp = useMemo(
    () => compararReceitaPorLinha({ casamento, meses: mesesE, periodo: { mesIni, mesFim }, mesAtual, realizadoDesde: lidas.lidoDesde ?? undefined }),
    [casamento, mesesE, mesIni, mesFim, mesAtual, lidas.lidoDesde]
  );
  const [recolhidas, setRecolhidas] = useState<ReadonlySet<TipoLinha>>(() => new Set());
  const [abertas, setAbertas] = useState<ReadonlySet<string>>(() => new Set());
  const alternarSecao = (t: TipoLinha) =>
    setRecolhidas((a) => {
      const n = new Set(a);
      if (n.has(t)) n.delete(t);
      else n.add(t);
      return n;
    });
  const alternarLinha = (id: string) =>
    setAbertas((a) => {
      const n = new Set(a);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  if (mesesE.length === 0 || itens.length === 0) return null;
  if (de > ate) {
    return <p className="rounded-xl bg-gray-50 px-4 py-6 text-center text-sm text-gray-600">Os meses escolhidos ainda não começaram: não há realizado do Senior para comparar linha a linha.</p>;
  }
  if (lidas.carregando) return <div className="h-40 animate-pulse rounded-xl bg-gray-100" aria-busy />;
  if (lidas.erro) {
    return (
      <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-[13px] text-amber-900">
        Não foi possível ler as linhas do contrato no Senior ({lidas.erro}). A comparação linha a linha volta quando a leitura funcionar; os totais por mês continuam valendo.
      </p>
    );
  }

  const { resumo } = comp;
  const par = comp.secoes.find((s) => s.tipo === "par");
  const somaDe = (tipo: TipoLinha, campo: "previsto" | "realizado") => comp.secoes.filter((s) => s.tipo === tipo).reduce((a, s) => a + s.linhas.reduce((b, l) => b + l[campo], 0), 0);
  const previstoSoP0 = somaDe("soP0", "previsto");
  const realizadoSoSenior = somaDe("soSenior", "realizado");
  const desvio = par?.fechado ?? null; // so' as linhas casadas: previsto e realizado da mesma atividade, nos meses fechados
  const comBloco = comp.fechados !== null;
  const emAndamento = mesesE.includes(mesAtual);
  const foraDoP0 = mesesE.filter((m) => m < mesIni || m > mesFim);
  const multiContratos = numCtrs.length > 1;
  // linhas sem previsto nem realizado nos meses mostrados nao entram na tabela (so' nos totais de cima): avisa quantas
  const linhasNaTabela = comp.secoes.reduce((s, x) => s + x.linhas.length, 0);
  const ocultas = casamento.pares.length + casamento.soP0.length + casamento.soSenior.length - linhasNaTabela;
  const limiteLido = lidas.lidoDesde !== null && lidas.lidoDesde > de ? lidas.lidoDesde : null;
  const larguras = [LARGURA_PRIMEIRA, ...(comBloco ? LARGURAS_FECHADOS : []), ...mesesE.flatMap(() => [LARGURA_MES, LARGURA_MES])];

  // conferencia com a receita bruta (aba Receita e Medicao): so' nos meses em que as linhas foram lidas
  const bruta = receitaBruta ?? null;
  const brutaMes = mesesE.map((m) => (bruta && m <= mesAtual && (!lidas.lidoDesde || m >= lidas.lidoDesde) ? bruta.get(m) ?? 0 : null));
  const ctxFechado = { periodo: { mesIni, mesFim }, mesAtual, realizadoDesde: lidas.lidoDesde ?? undefined };
  const brutaFechados = comBloco ? mesesE.reduce((s, m, i) => (mesFechado(m, ctxFechado) ? s + (brutaMes[i] ?? 0) : s), 0) : null;
  const linhasFechados = comp.total.fechado ? comp.total.fechado.realizado : null;

  const corDesvio = desvio && desvio.delta !== null ? corDeltaReceita(desvio.delta) : "text-gray-700";
  const fundoDesvio = desvio && desvio.delta !== null && desvio.delta > 0.005 ? "bg-emerald-50" : desvio && desvio.delta !== null && desvio.delta < -0.005 ? "bg-red-50" : "bg-gray-50";

  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-2 text-[13px] sm:grid-cols-4">
        <div className="rounded-xl bg-gray-50 px-3 py-2">
          <p className="text-gray-600">Linhas casadas pelo nome</p>
          <p className="text-lg font-semibold tabular-nums text-gray-900">
            {resumo.linhasCasadas} <span className="text-xs font-normal text-gray-500">de {resumo.linhas} do Senior</span>
          </p>
          <p className="text-xs text-gray-500">
            {resumo.itensCasados} de {resumo.itens} itens do P0
          </p>
        </div>
        <div className={`rounded-xl px-3 py-2 ${fundoDesvio}`}>
          <p className={corDesvio}>{!desvio || desvio.delta === null ? "Desvio das linhas casadas" : desvio.delta > 0.005 ? "Faturou mais que o P0" : desvio.delta < -0.005 ? "Faturou menos que o P0" : "Igual ao P0"}</p>
          <p className={`text-lg font-semibold tabular-nums ${corDesvio}`}>
            {desvio && desvio.delta !== null ? (
              <>
                {desvio.delta > 0.005 ? "+" : desvio.delta < -0.005 ? "−" : ""}
                {moedaCompacta(Math.abs(desvio.delta))} <span className="text-xs font-normal">{pctSinal(desvio.pct) === "—" ? "" : `(${pctSinal(desvio.pct)})`}</span>
              </>
            ) : (
              "—"
            )}
          </p>
          <p className="text-xs text-gray-500">{comp.fechados ? `${comp.fechados.n} ${comp.fechados.n === 1 ? "mês fechado" : "meses fechados"}, até ${mesCurto(comp.fechados.ate)}` : "nenhum mês fechado ainda"}</p>
        </div>
        <div className="rounded-xl bg-slate-100 px-3 py-2">
          <p className="text-slate-700">Só no P0</p>
          <p className="text-lg font-semibold tabular-nums text-slate-700">
            {resumo.soP0 === 0 ? (
              "Nenhum item"
            ) : (
              <>
                {moedaCompacta(previstoSoP0)} <span className="text-xs font-normal">{resumo.soP0} {resumo.soP0 === 1 ? "item" : "itens"}</span>
              </>
            )}
          </p>
          <p className="text-xs text-slate-600">{resumo.soP0 === 0 ? "todo item do P0 tem linha no Senior" : "previsto no período, sem linha no Senior"}</p>
        </div>
        <div className="rounded-xl bg-violet-50 px-3 py-2">
          <p className="text-violet-800">Só no Senior</p>
          <p className="text-lg font-semibold tabular-nums text-violet-800">
            {resumo.soSenior === 0 ? (
              "Nenhuma linha"
            ) : (
              <>
                {moedaCompacta(realizadoSoSenior)} <span className="text-xs font-normal">{resumo.soSenior} {resumo.soSenior === 1 ? "linha" : "linhas"}</span>
              </>
            )}
          </p>
          <p className="text-xs text-violet-700">{resumo.soSenior === 0 ? "toda linha do Senior tem item no P0" : "medido no período, sem item no P0"}</p>
        </div>
      </div>

      <div className="mb-3 space-y-2">
        {foraDoP0.length > 0 && (
          <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[13px] text-amber-950">
            O P0 cobre de <b>{mesCurto(mesIni)}</b> a <b>{mesCurto(mesFim)}</b>: em <b>{foraDoP0.map(mesCurto).join(", ")}</b> não há previsão, então o realizado desses meses aparece sem previsto e não entra no desvio.
          </p>
        )}
        {limiteLido && (
          <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[13px] text-amber-950">
            O Senior devolve no máximo 48 meses por consulta: antes de <b>{mesLongo(limiteLido)}</b> não há realizado lido, e esses meses ficam sem realizado e fora do desvio.
          </p>
        )}
        {lidas.avisos.length > 0 && (
          <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[13px] text-amber-950">
            {lidas.avisos.length === 1 ? "Um contrato não pôde ser lido e ficou" : `${lidas.avisos.length} contratos não puderam ser lidos e ficaram`} de fora da comparação: {lidas.avisos.join("; ")}.
          </p>
        )}
        {multiContratos && (
          <p className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-[13px] text-gray-700">
            Este centro de custo tem <b>{numCtrs.length} contratos</b> no Senior ({numCtrs.join(", ")}): as linhas dos contratos lidos entram juntas na comparação, e linhas de contratos diferentes com o mesmo nome somam no mesmo par.
          </p>
        )}
        {!comBloco && (
          <p className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-[13px] text-gray-700">Nenhum mês fechado nestes meses: o desvio de cada linha aparece quando o primeiro mês fechar.</p>
        )}
        {emAndamento && (
          <p className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-[13px] text-gray-700">
            <b>{mesCurto(mesAtual)}*</b> está em andamento: mostra o que já foi medido e só entra no desvio quando o mês fechar.
          </p>
        )}
      </div>

      {comp.secoes.length === 0 ? (
        <p className="py-6 text-center text-sm text-gray-500">Sem previsto nem realizado nas linhas destes meses.</p>
      ) : (
        <TabelaFixa larguras={larguras} rotulo="Receita prevista e realizada, linha a linha, mês a mês" className="rounded-xl border border-gray-100">
          <thead>
            <tr>
              <th rowSpan={2} className="tm-fixa">
                Linha
              </th>
              {comBloco && comp.fechados && (
                <th colSpan={4} className="border-l border-gray-200 text-center" title={`Soma dos meses fechados (${comp.fechados.n}, até ${mesCurto(comp.fechados.ate)}): só entram os meses antes do mês em andamento, dentro do P0`}>
                  Meses fechados · {comp.fechados.n} (até {mesCurto(comp.fechados.ate)})
                </th>
              )}
              {mesesE.map((m) => (
                <th key={m} colSpan={2} className="border-l border-gray-200 text-center" title={m < mesIni || m > mesFim ? `O P0 não cobre ${mesLongo(m)}` : m === mesAtual ? "Mês em andamento: só o já medido" : undefined}>
                  {mesCurto(m)}
                  {m === mesAtual ? "*" : ""}
                  {m < mesIni || m > mesFim ? " · fora do P0" : ""}
                </th>
              ))}
            </tr>
            <tr>
              {comBloco && (
                <>
                  <th className="tm-n border-l border-gray-200">P0</th>
                  <th className="tm-n">Real</th>
                  <th className="tm-n">Diferença</th>
                  <th className="tm-n">%</th>
                </>
              )}
              {mesesE.map((m) => (
                <Fragment key={m}>
                  <th className="tm-n border-l border-gray-200">P0</th>
                  <th className="tm-n">Real</th>
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {comp.secoes.map((s: SecaoComparada) => {
              const recolhida = recolhidas.has(s.tipo);
              return (
                <Fragment key={s.tipo}>
                  <tr className="tm-grupo cursor-pointer" onClick={() => alternarSecao(s.tipo)}>
                    <td className="tm-fixa" title={SECAO[s.tipo].ajuda}>
                      <button type="button" aria-expanded={!recolhida} className="flex w-full items-center gap-2 text-left">
                        <span className="w-3 shrink-0 text-xs font-normal text-gray-400">{recolhida ? SETA_FECHADA : "▼"}</span>
                        <span className="truncate text-gray-800">{SECAO[s.tipo].titulo}</span>
                        <span className="shrink-0 text-xs font-normal text-gray-400">
                          {s.linhas.length} {s.linhas.length === 1 ? "linha" : "linhas"}
                        </span>
                      </button>
                    </td>
                    {comBloco && <BlocoFechado f={s.fechado} lado={s.tipo} />}
                    <CelulasMes meses={mesesE} previsto={s.meses.map((c) => c.previsto)} realizado={s.meses.map((c) => c.realizado)} celulas={s.meses} nome={SECAO[s.tipo].titulo} mesAtual={mesAtual} />
                  </tr>
                  {!recolhida &&
                    s.linhas.map((l) => (
                      <LinhaDaTabela key={l.id} l={l} meses={mesesE} mesAtual={mesAtual} comBloco={comBloco} multiContratos={multiContratos} aberta={abertas.has(l.id)} onAlternar={() => alternarLinha(l.id)} />
                    ))}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="tm-total">
              <td className="tm-fixa" title="Todas as linhas juntas: fecha com o total do P0 e com o total medido nos pedidos">
                Total das linhas
              </td>
              {comBloco && <BlocoFechado f={comp.total.fechado} lado="total" />}
              <CelulasMes meses={mesesE} previsto={comp.total.meses.map((c) => c.previsto)} realizado={comp.total.meses.map((c) => c.realizado)} celulas={comp.total.meses} nome="Total das linhas" mesAtual={mesAtual} />
            </tr>
            {bruta && (
              <>
                <tr className="text-gray-600">
                  <td className="tm-fixa" title="Receita da aba Receita e Medição: notas fiscais e notas de débito mais o medido que ainda não virou nota">
                    Receita bruta (NF + ND + medido sem nota)
                  </td>
                  {comBloco && (
                    <>
                      <td className="tm-n border-l border-gray-100">{VAZIO}</td>
                      <td className="tm-n text-gray-800">{brutaFechados === null ? VAZIO : moeda(brutaFechados)}</td>
                      <td className="tm-n">{VAZIO}</td>
                      <td className="tm-n">{VAZIO}</td>
                    </>
                  )}
                  {mesesE.map((m, i) => (
                    <Fragment key={m}>
                      <td className="tm-n border-l border-gray-100">{VAZIO}</td>
                      <td className="tm-n text-gray-800" title={brutaMes[i] === null ? undefined : `${mesCurto(m)}: receita bruta ${moeda(brutaMes[i] ?? 0)}`}>
                        {brutaMes[i] === null ? VAZIO : vc(brutaMes[i] ?? 0)}
                      </td>
                    </Fragment>
                  ))}
                </tr>
                <tr className="text-gray-600">
                  <td className="tm-fixa" title="Receita bruta menos a soma das linhas. As linhas somam o medido nos pedidos; a receita bruta segue outro critério (notas e medido sem nota) e pode diferir de um mês para o outro">
                    Diferença: receita bruta − linhas
                  </td>
                  {comBloco && (
                    <>
                      <td className="tm-n border-l border-gray-100">{VAZIO}</td>
                      <td className="tm-n font-medium text-gray-700">{brutaFechados === null || linhasFechados === null ? VAZIO : dinheiroComSinal(Math.round((brutaFechados - linhasFechados) * 100) / 100)}</td>
                      <td className="tm-n">{VAZIO}</td>
                      <td className="tm-n">{VAZIO}</td>
                    </>
                  )}
                  {mesesE.map((m, i) => {
                    const linhasMes = comp.total.meses[i].realizado;
                    const b = brutaMes[i];
                    return (
                      <Fragment key={m}>
                        <td className="tm-n border-l border-gray-100">{VAZIO}</td>
                        <td className="tm-n font-medium text-gray-700" title={b === null || linhasMes === null ? undefined : `${mesCurto(m)}: receita bruta ${moeda(b)} − linhas ${moeda(linhasMes)}`}>
                          {b === null || linhasMes === null ? VAZIO : vcSinal(b - linhasMes)}
                        </td>
                      </Fragment>
                    );
                  })}
                </tr>
              </>
            )}
          </tfoot>
        </TabelaFixa>
      )}

      {comp.secoes.length > 0 && (
        <div className="mt-2 space-y-1 text-xs text-gray-500">
          <p>
            As linhas do P0 e as do contrato no Senior foram pareadas pelo nome. “parecido” e “parcial” = o nome não é idêntico nos dois lados, vale conferir; “N linhas” = o P0 tem um item só e o Senior detalha em N linhas, que somam nele; “2 × 3” = 2 itens do P0 contra 3 linhas do Senior, comparados pela soma. Clique numa linha com seta para ver o nome de cada lado.
          </p>
          <p>
            Real em verde ou vermelho = mês fechado em que o realizado ficou acima ou abaixo do P0 (passe o mouse para ver o valor exato). Diferença = realizado − previsto, só nos meses fechados.
            {ocultas > 0 ? ` ${ocultas === 1 ? "Uma linha sem previsto nem realizado" : `${ocultas} linhas sem previsto nem realizado`} nestes meses não aparece${ocultas === 1 ? "" : "m"} na tabela (os contadores de cima consideram todas).` : ""}
            {bruta ? " A soma das linhas é o medido nos pedidos de cada mês; a receita bruta (NF + ND + medido ainda sem nota) segue outro critério e pode diferir de um mês para o outro: a diferença está nas duas últimas linhas." : ""}
          </p>
        </div>
      )}
    </>
  );
}
