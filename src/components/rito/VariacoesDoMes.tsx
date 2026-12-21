"use client";

// Rito de Gestao: "O que mais mudou de um mes para o outro". Fica no fim das abas financeiras: as contas e os contratos (ou nucleos ADM) que mais subiram e que mais cairam do mes anterior (ou da
// media do ano) para o mes de referencia, no custo, no faturamento ou no resultado. Os numeros sao os do Senior, nos mesmos criterios da tela, e cada lista fecha ao centavo com o total.

import { useEffect, useMemo, useState } from "react";
import { Cartao } from "@/components/custos/ui";
import type { ContratoCusto, TipoCusto } from "@/lib/custos/agregacao";
import { mesLongo, moeda } from "@/lib/custos/formato";
import type { LinhaDoResultado, Opcoes } from "@/lib/resultado/calculo";
import { altasEQuedas, centrosDaConta, contasDoEscopo, listaPorCentro, listaPorConta, periodoDoMes, porImpacto, type Comparador, type ItemDeVariacao, type Medida, type MetricaId } from "@/lib/rito/variacao";
import { Aviso, Segmentado } from "./ui";
import { LinhaDeVariacao, PilulaDeVariacao, rotuloDaBase } from "./variacoes-ui";

const LIMITE = 5;
const LIMITE_TODOS = 25;
const METRICA_DA_MEDIDA: Record<"custo" | "faturamento" | "resultado", MetricaId> = { custo: "custo", faturamento: "fat", resultado: "ro" };
const ROTULO_DA_MEDIDA: Record<"custo" | "faturamento" | "resultado", string> = { custo: "Custo", faturamento: "Faturamento", resultado: "Resultado" };

type Props = {
  contratos: ReadonlyArray<LinhaDoResultado>;
  adm: ReadonlyArray<LinhaDoResultado> | null;
  custos: ReadonlyArray<ContratoCusto>;
  meses: ReadonlyArray<string>;
  tipo: TipoCusto;
  opcoes: Opcoes;
  mesChave: string;
  mesParcial: string;
  regime: string;
  /** Como chamar os centros da lista da direita: "contrato", "núcleo" ou "centro" (contratos e núcleos ADM). */
  rotuloCentro: "contrato" | "núcleo" | "centro";
  podeAbrir: (codccu: string) => boolean;
  onAbrirContrato: (codccu: string) => void;
  onAbrirMetrica: (metrica: MetricaId) => void;
};

export default function VariacoesDoMes(p: Props) {
  const { contratos, adm, custos, meses, tipo, opcoes, mesChave, mesParcial } = p;
  const [comparador, setComparador] = useState<Comparador>("anterior");
  const [medida, setMedida] = useState<"custo" | "faturamento" | "resultado">("custo");
  const [todos, setTodos] = useState(false);
  const [abertos, setAbertos] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => { setAbertos(new Set()); }, [medida, comparador, mesChave, todos]);

  const soCusto = contratos.length === 0; // aba Custo ADM: os centros administrativos nao tem faturamento nem resultado proprios
  const medidaAtiva = soCusto ? "custo" : medida;
  const sentido = medidaAtiva === "custo" ? "menor" : "maior";
  const escopo = useMemo(() => [...contratos, ...(adm ?? [])], [contratos, adm]);
  const centros = medidaAtiva === "custo" ? escopo : contratos;
  const per = useMemo(() => periodoDoMes(meses, mesChave, comparador, mesParcial), [meses, mesChave, comparador, mesParcial]);
  const base = per ? rotuloDaBase(per, meses) : null;
  const medidaDoMotor: Medida = medidaAtiva;
  const porCentro = useMemo(() => (per?.base ? listaPorCentro(centros, per, opcoes, medidaDoMotor) : null), [per, centros, opcoes, medidaDoMotor]);
  const contas = useMemo(() => (per?.base && medidaAtiva === "custo" ? contasDoEscopo(escopo, custos, meses, tipo, opcoes, per) : []), [per, medidaAtiva, escopo, custos, meses, tipo, opcoes]);
  const porConta = useMemo(() => (per?.base && medidaAtiva === "custo" ? listaPorConta(contas) : null), [per, medidaAtiva, contas]);

  const limite = todos ? LIMITE_TODOS : LIMITE;
  const alternar = (id: string) => setAbertos((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const verbos = medidaAtiva === "custo" ? { alta: "Aumentaram mais", queda: "Reduziram mais", vazioAlta: "Nenhum item aumentou.", vazioQueda: "Nenhum item reduziu." } : { alta: "Subiram mais", queda: "Caíram mais", vazioAlta: "Nenhum item subiu.", vazioQueda: "Nenhum item caiu." };
  // faturamento e resultado so' existem nos contratos: a lista da direita so' tem contratos; no custo ela tem tambem os nucleos ADM quando o escopo os inclui
  const nomeDoCentro = medidaAtiva !== "custo" || p.rotuloCentro === "contrato" ? "contrato" : p.rotuloCentro === "núcleo" ? "núcleo ADM" : "centro";

  const bloco = (id: string, titulo: string, itens: ItemDeVariacao[], vazio: string, escala: number, comDetalhe: boolean) => (
    <div data-lista={id}>
      <p className="text-[11.5px] font-semibold uppercase tracking-wide text-gray-500">{titulo} <span className="font-normal normal-case text-gray-400">({itens.length})</span></p>
      {itens.length === 0 ? <p className="py-3 text-[13px] text-gray-500">{vazio}</p> : (
        <ul>
          {itens.slice(0, limite).map((it) => {
            const filhos = comDetalhe && per ? porImpacto(centrosDaConta(contas, it.id).itens.filter((x) => x.delta !== null && Math.abs(x.delta) >= 0.005)).slice(0, 5) : [];
            const escFilhos = Math.max(0, ...filhos.map((x) => Math.abs(x.delta ?? 0)));
            return (
              <LinhaDeVariacao
                key={it.id} item={it} modo="mudou" sentido={sentido} escala={escala}
                aoAbrir={it.codccu && p.podeAbrir(it.codccu) ? () => p.onAbrirContrato(it.codccu as string) : undefined} tituloAbrir={`${it.rotulo} · abrir o contrato`}
                aoAlternar={comDetalhe ? () => alternar(`${id}:${it.id}`) : undefined} rotuloAlternar="Quais contratos" expandido={abertos.has(`${id}:${it.id}`)}
                filhos={comDetalhe ? (
                  <ul aria-label={`Contratos que mais pesaram em ${it.rotulo}`}>
                    {filhos.length === 0 ? <li className="py-2 text-[12.5px] text-gray-500">Nada a detalhar.</li> : filhos.map((f) => (
                      <LinhaDeVariacao key={f.id} item={f} modo="mudou" sentido={sentido} escala={escFilhos} aoAbrir={f.codccu && p.podeAbrir(f.codccu) ? () => p.onAbrirContrato(f.codccu as string) : undefined} tituloAbrir={`${f.rotulo} · abrir o contrato`} />
                    ))}
                  </ul>
                ) : undefined}
              />
            );
          })}
        </ul>
      )}
    </div>
  );

  const painel = (id: string, titulo: string, lista: { itens: ItemDeVariacao[] }, comDetalhe: boolean) => {
    const { altas, quedas } = altasEQuedas(lista.itens);
    const escala = Math.max(0, ...altas.slice(0, limite).map((x) => Math.abs(x.delta ?? 0)), ...quedas.slice(0, limite).map((x) => Math.abs(x.delta ?? 0)));
    return (
      <section aria-label={titulo} data-painel={id} className="min-w-0">
        <h3 className="text-[14px] font-semibold text-gray-900">{titulo}</h3>
        <div className="mt-2 space-y-4">
          {bloco(`${id}-altas`, verbos.alta, altas, verbos.vazioAlta, escala, comDetalhe)}
          {bloco(`${id}-quedas`, verbos.queda, quedas, verbos.vazioQueda, escala, comDetalhe)}
        </div>
      </section>
    );
  };

  const total = porCentro?.total ?? null;
  const emAndamento = mesChave === mesParcial;
  const tituloDaDireita = nomeDoCentro === "contrato" ? "Por contrato" : nomeDoCentro === "núcleo ADM" ? "Por núcleo ADM" : "Por contrato e núcleo ADM";

  return (
    <Cartao
      titulo="O que mais mudou de um mês para o outro"
      subtitulo={base ? `Contas e ${nomeDoCentro}s que mais pesaram na variação de ${base} para ${mesLongo(mesChave)}, nos números do Senior (${p.regime}). Clique para ver de onde vem.` : `Contas e ${nomeDoCentro}s que mais mudaram até ${mesLongo(mesChave)}.`}
      acao={
        <div className="flex flex-wrap items-center gap-3">
          <Segmentado<Comparador> rotulo="Contra" valor={comparador} onMudar={setComparador} opcoes={[{ id: "anterior", rotulo: "Mês anterior" }, { id: "media", rotulo: "Média do ano", ajuda: "Média dos meses fechados do ano antes do mês de referência" }]} />
          {!soCusto && <Segmentado<"custo" | "faturamento" | "resultado"> rotulo="Medir" valor={medida} onMudar={setMedida} opcoes={[{ id: "custo", rotulo: "Custo" }, { id: "faturamento", rotulo: "Faturamento" }, { id: "resultado", rotulo: "Resultado" }]} />}
        </div>
      }
    >
      <div data-bloco="variacoes" data-medida={medidaAtiva} data-comparador={comparador} className="space-y-4">
        {!per ? <Aviso tom="info">Ainda não há dados de {mesLongo(mesChave)} para comparar.</Aviso>
          : !per.base ? <Aviso tom="info">{per.semBase}</Aviso>
          : (
            <>
              {emAndamento && <Aviso tom="atencao">Este é o mês em andamento: os custos e o pessoal ainda estão sendo lançados, então as quedas podem ser só atraso de lançamento.</Aviso>}
              {total && total.delta !== null && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-gray-50 px-4 py-3 text-[13px] text-gray-700">
                  <span><b>{ROTULO_DA_MEDIDA[medidaAtiva]}{medidaAtiva === "custo" ? " total" : ""}</b>: <span className="tabular-nums" data-total-atual={total.atual}>{moeda(total.atual)}</span> em {mesLongo(mesChave)} · <span className="tabular-nums" data-total-base={total.base ?? ""}>{moeda(total.base ?? 0)}</span> em {base}</span>
                  <PilulaDeVariacao delta={total.delta} pct={total.pct} sentido={sentido} rotulo={`contra ${base}`} />
                  <button type="button" onClick={() => p.onAbrirMetrica(METRICA_DA_MEDIDA[medidaAtiva])} className="ml-auto rounded-md px-2 py-1 text-[12.5px] font-medium text-brand-dark hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">Ver composição ›</button>
                </div>
              )}
              <div className={`grid grid-cols-1 gap-x-10 gap-y-6 ${porConta ? "min-[1100px]:grid-cols-2" : ""}`}>
                {porConta && painel("conta", "Por conta", porConta, true)}
                {porCentro && painel("centro", tituloDaDireita, porCentro, false)}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3 text-[12.5px] text-gray-500">
                <button type="button" onClick={() => setTodos((t) => !t)} className="font-medium text-brand-dark hover:underline">{todos ? `Mostrar só os ${LIMITE} maiores` : `Mostrar até ${LIMITE_TODOS} de cada lista`}</button>
                <span data-nota-soma>{porConta ? "As contas somam o custo total, com impostos, pessoal e o que não tem conta no Senior em linhas próprias." : `Os ${nomeDoCentro}s somam o total acima.`}</span>
              </div>
            </>
          )}
      </div>
    </Cartao>
  );
}
