"use client";

// Rito de Gestao, aba "Metas": a diretoria digita, mes a mes, o faturamento e a margem operacional de cada area e o custo ADM da empresa.
// O resultado operacional e o lucro da meta saem dessas contas (aparecem ao lado, so' para conferir). Quem so' consulta (nivel VER) ve a tabela sem poder alterar.

import { useMemo, useState } from "react";
import { Cartao } from "@/components/custos/ui";
import { dataHoraCurta, maiusculaInicial, mesLongo, moeda, moedaCompacta, percentual } from "@/lib/custos/formato";
import { derivarMetas, mesesDoAno, somar } from "@/lib/rito/calculos";
import { lerNumeroBR, numeroParaCampo, validarMetas, type MetasDoAno, type MetasGravadas } from "@/lib/rito/metas";
import { Aviso } from "./ui";

type Coluna = "engFat" | "engMar" | "ambFat" | "ambMar" | "adm";
type Campos = Record<Coluna, string[]>;
type Lido = { n: number; invalido: boolean };

const COLUNAS: ReadonlyArray<{ id: Coluna; grupo: string; rotulo: string; margem: boolean }> = [
  { id: "engFat", grupo: "Engenharia", rotulo: "Faturamento (R$)", margem: false },
  { id: "engMar", grupo: "Engenharia", rotulo: "Margem (%)", margem: true },
  { id: "ambFat", grupo: "Ambiental", rotulo: "Faturamento (R$)", margem: false },
  { id: "ambMar", grupo: "Ambiental", rotulo: "Margem (%)", margem: true },
  { id: "adm", grupo: "Empresa", rotulo: "Custo ADM (R$)", margem: false },
];

const iniciais = (m: MetasDoAno): Campos => ({
  engFat: m.areas.ENGENHARIA.faturamento.map((v) => numeroParaCampo(v)),
  engMar: m.areas.ENGENHARIA.margem.map((v) => numeroParaCampo(v * 100)),
  ambFat: m.areas.AMBIENTAL.faturamento.map((v) => numeroParaCampo(v)),
  ambMar: m.areas.AMBIENTAL.margem.map((v) => numeroParaCampo(v * 100)),
  adm: m.custoAdm.map((v) => numeroParaCampo(v)),
});

/** Campo vazio = zero (sem meta no mes). Texto que nao e' numero = invalido (a tela marca em vermelho e nao deixa gravar). */
function ler(texto: string): Lido {
  if (texto.trim() === "") return { n: 0, invalido: false };
  const n = lerNumeroBR(texto);
  return n === null ? { n: 0, invalido: true } : { n, invalido: false };
}

function montar(ano: number, c: Campos): { metas: MetasDoAno; invalidos: number } {
  let invalidos = 0;
  const coluna = (id: Coluna, fator: number): number[] => c[id].map((t) => {
    const r = ler(t);
    if (r.invalido) invalidos += 1;
    return r.n * fator;
  });
  const metas: MetasDoAno = {
    ano,
    areas: {
      ENGENHARIA: { faturamento: coluna("engFat", 1), margem: coluna("engMar", 0.01) },
      AMBIENTAL: { faturamento: coluna("ambFat", 1), margem: coluna("ambMar", 0.01) },
    },
    custoAdm: coluna("adm", 1),
  };
  return { metas, invalidos };
}

export default function MetasEditor({ ano, metas, podeEditar, onSalvou }: { ano: number; metas: MetasGravadas; podeEditar: boolean; onSalvou: (m: MetasGravadas) => void }) {
  const [campos, setCampos] = useState<Campos>(() => iniciais(metas));
  const [sujo, setSujo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const meses = mesesDoAno(ano);

  const { metas: digitadas, invalidos } = useMemo(() => montar(ano, campos), [ano, campos]);
  const derivadas = useMemo(() => derivarMetas(digitadas), [digitadas]);
  const somaDe = (id: Coluna) => somar(campos[id].map((t) => ler(t).n));
  const roEng = somar(derivadas.areas.ENGENHARIA.resultado), fatEng = somar(derivadas.areas.ENGENHARIA.faturamento);
  const roAmb = somar(derivadas.areas.AMBIENTAL.resultado), fatAmb = somar(derivadas.areas.AMBIENTAL.faturamento);

  const editar = (col: Coluna, i: number, texto: string) => {
    setCampos((c) => ({ ...c, [col]: c[col].map((t, k) => (k === i ? texto : t)) }));
    setSujo(true);
    setErro(null);
  };
  const formatar = (col: Coluna, i: number) => {
    const r = ler(campos[col][i]);
    if (r.invalido || campos[col][i].trim() === "") return;
    const f = numeroParaCampo(r.n);
    if (f !== campos[col][i]) setCampos((c) => ({ ...c, [col]: c[col].map((t, k) => (k === i ? f : t)) }));
  };
  const repetirJaneiro = () => {
    setCampos((c) => {
      const n = { ...c };
      for (const k of Object.keys(c) as Coluna[]) n[k] = c[k].map(() => c[k][0]);
      return n;
    });
    setSujo(true);
    setErro(null);
  };
  const descartar = () => {
    setCampos(iniciais(metas));
    setSujo(false);
    setErro(null);
  };

  async function salvar() {
    setErro(null);
    if (invalidos > 0) return setErro("Há campos com número inválido (marcados em vermelho). Corrija antes de gravar.");
    const v = validarMetas(digitadas);
    if (!v.ok) return setErro(v.erro);
    setSalvando(true);
    try {
      const r = await fetch("/api/rito-de-gestao/metas", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v.metas) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(r.status === 403 ? "Você não tem permissão para alterar as metas." : j.error || "Não foi possível gravar as metas.");
      setSujo(false);
      onSalvou(j.metas as MetasGravadas);
    } catch (e: any) {
      setErro(e?.message || "Não foi possível gravar as metas.");
    } finally {
      setSalvando(false);
    }
  }

  const entrada = "w-full min-w-[104px] rounded-md border px-2 py-1 text-right text-[13px] tabular-nums focus:outline-none focus:ring-1";

  return (
    <div className="space-y-4">
      <Cartao titulo={`Metas de ${ano}`} subtitulo="Cadastre mês a mês. O que fica em branco vale zero (sem meta naquele mês)">
        <ul className="mb-4 list-disc space-y-1 pl-5 text-[13px] leading-relaxed text-gray-600">
          <li>Digite o faturamento do mês e a margem operacional de cada área, e o custo ADM da empresa (o teto de gasto do mês).</li>
          <li>O resultado operacional da meta é o faturamento vezes a margem. O lucro da meta é o resultado operacional menos o custo ADM. Os dois aparecem à direita só para conferência.</li>
          <li>As metas valem para o ano todo e podem ser alteradas a qualquer momento: os painéis passam a usar a meta nova na hora.</li>
        </ul>
        {!podeEditar && <div className="mb-4"><Aviso tom="info">Você pode consultar as metas, mas não alterar: seu acesso a este módulo é só de consulta. Quem tem o nível Editar grava as metas.</Aviso></div>}
        {podeEditar && (
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={repetirJaneiro} className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[13px] font-medium text-gray-700 hover:bg-gray-50">Repetir janeiro nos 12 meses</button>
            {sujo && <button type="button" onClick={descartar} className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[13px] font-medium text-gray-700 hover:bg-gray-50">Descartar alterações</button>}
            {sujo && <span className="text-[12.5px] font-medium text-amber-700">Alterações ainda não gravadas</span>}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px] border-collapse text-[13px]">
            <thead>
              <tr className="text-[11.5px] uppercase tracking-wide text-gray-500">
                <th rowSpan={2} className="border-b border-gray-200 px-2.5 py-2 text-left font-semibold">Mês</th>
                <th colSpan={2} className="border-b border-l border-gray-200 px-2.5 py-1.5 text-center font-semibold">Engenharia</th>
                <th colSpan={2} className="border-b border-l border-gray-200 px-2.5 py-1.5 text-center font-semibold">Ambiental</th>
                <th className="border-b border-l border-gray-200 px-2.5 py-1.5 text-center font-semibold">Empresa</th>
                <th colSpan={2} className="border-b border-l border-gray-200 bg-gray-50 px-2.5 py-1.5 text-center font-semibold text-gray-400">Calculado pelas metas</th>
              </tr>
              <tr className="border-b border-gray-200 text-[11.5px] text-gray-500">
                {COLUNAS.map((c) => <th key={c.id} className={`px-2.5 py-1 text-right font-medium ${c.id === "engFat" || c.id === "ambFat" || c.id === "adm" ? "border-l border-gray-200" : ""}`}>{c.rotulo}</th>)}
                <th className="border-l border-gray-200 bg-gray-50 px-2.5 py-1 text-right font-medium text-gray-400">Resultado oper. (R$)</th>
                <th className="bg-gray-50 px-2.5 py-1 text-right font-medium text-gray-400">Lucro (R$)</th>
              </tr>
            </thead>
            <tbody>
              {meses.map((m, i) => (
                <tr key={m} className="border-b border-gray-50">
                  <td className="whitespace-nowrap px-2.5 py-1 text-left text-gray-700">{maiusculaInicial(mesLongo(m).replace(/ de \d{4}$/, ""))}</td>
                  {COLUNAS.map((c) => {
                    const ruim = ler(campos[c.id][i]).invalido;
                    return (
                      <td key={c.id} className={`px-1.5 py-1 ${c.id === "engFat" || c.id === "ambFat" || c.id === "adm" ? "border-l border-gray-100" : ""}`}>
                        <input
                          type="text" inputMode="decimal" autoComplete="off" value={campos[c.id][i]} readOnly={!podeEditar} aria-invalid={ruim || undefined}
                          aria-label={`${c.grupo}: ${c.rotulo}, ${maiusculaInicial(mesLongo(m))}`}
                          onChange={(e) => editar(c.id, i, e.target.value)} onBlur={() => formatar(c.id, i)}
                          className={`${entrada} ${ruim ? "border-red-400 bg-red-50 focus:ring-red-400" : podeEditar ? "border-gray-200 bg-white focus:border-brand focus:ring-brand" : "border-transparent bg-transparent"}`}
                        />
                      </td>
                    );
                  })}
                  <td className="border-l border-gray-100 bg-gray-50/60 px-2.5 py-1 text-right tabular-nums text-gray-600" title={moeda(derivadas.empresa.resultado[i])}>{derivadas.empresa.resultado[i] === 0 ? "–" : moedaCompacta(derivadas.empresa.resultado[i])}</td>
                  <td className={`bg-gray-50/60 px-2.5 py-1 text-right tabular-nums ${derivadas.empresa.lucro[i] < 0 ? "text-red-600" : "text-gray-600"}`} title={moeda(derivadas.empresa.lucro[i])}>{derivadas.empresa.lucro[i] === 0 ? "–" : moedaCompacta(derivadas.empresa.lucro[i])}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-gray-200 bg-gray-50 font-semibold text-gray-900">
                <td className="whitespace-nowrap px-2.5 py-2 text-left">Total do ano</td>
                <td className="border-l border-gray-100 px-2.5 py-2 text-right tabular-nums" title={moeda(somaDe("engFat"))}>{moedaCompacta(somaDe("engFat"))}</td>
                <td className="px-2.5 py-2 text-right tabular-nums" title="Margem média ponderada pelo faturamento">{fatEng > 0 ? percentual(roEng / fatEng, 1) : "–"}</td>
                <td className="border-l border-gray-100 px-2.5 py-2 text-right tabular-nums" title={moeda(somaDe("ambFat"))}>{moedaCompacta(somaDe("ambFat"))}</td>
                <td className="px-2.5 py-2 text-right tabular-nums" title="Margem média ponderada pelo faturamento">{fatAmb > 0 ? percentual(roAmb / fatAmb, 1) : "–"}</td>
                <td className="border-l border-gray-100 px-2.5 py-2 text-right tabular-nums" title={moeda(somaDe("adm"))}>{moedaCompacta(somaDe("adm"))}</td>
                <td className="whitespace-nowrap border-l border-gray-100 px-2.5 py-2 text-right tabular-nums" title={moeda(somar(derivadas.empresa.resultado))}>{moedaCompacta(somar(derivadas.empresa.resultado))}</td>
                <td className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums" title={moeda(somar(derivadas.empresa.lucro))}>{moedaCompacta(somar(derivadas.empresa.lucro))}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        {erro && <div className="mt-3"><Aviso tom="erro">{erro}</Aviso></div>}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[12.5px] text-gray-500">
            {metas.atualizadoEm ? `Última gravação: ${dataHoraCurta(metas.atualizadoEm)}${metas.atualizadoPor ? `, por ${metas.atualizadoPor}` : ""}.` : `As metas de ${ano} ainda não foram gravadas.`}
          </p>
          {podeEditar && (
            <button type="button" onClick={salvar} disabled={salvando || !sujo} className="rounded-lg bg-brand px-5 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:opacity-90 disabled:opacity-50">
              {salvando ? "Gravando…" : `Gravar metas de ${ano}`}
            </button>
          )}
        </div>
      </Cartao>
      <p className="px-1 text-xs text-gray-500">Valores em reais. A margem é a porcentagem do faturamento: digite 12 para 12%.</p>
    </div>
  );
}
