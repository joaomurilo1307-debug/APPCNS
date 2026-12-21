"use client";

// Rito de Gestao, aba "Custo ADM": o custo de UM nucleo administrativo, conta a conta, mes a mes (a visao do pacote da Diretoria no relatorio antigo: contas nas linhas, meses nas colunas,
// total no fim). Escolhe-se o nucleo; as contas sao as do Senior (as mesmas da tela Custos), mais os impostos da empresa e o pessoal. A soma de tudo fecha com o custo do nucleo mes a mes.

import { useMemo, useState, type ReactNode } from "react";
import { Cartao } from "@/components/custos/ui";
import type { ContratoCusto, TipoCusto } from "@/lib/custos/agregacao";
import { moeda } from "@/lib/custos/formato";
import type { LinhaDoResultado } from "@/lib/resultado/calculo";
import { mesesDoAno, somar, type NucleoAdm } from "@/lib/rito/calculos";
import { contasDoNucleo } from "@/lib/rito/categorias";
import { abrevDoMes, compacto } from "./ui";

const celula = (v: number, tem: boolean): ReactNode => (!tem || Math.abs(v) < 0.005 ? <span className="text-gray-300">–</span> : compacto(v));

export default function CustoPorConta({ nucleos, linhas, contratosBase, meses, ano, mesRef, mesParcial, tipo, comPessoal, temDado, regime }: {
  nucleos: NucleoAdm[]; linhas: ReadonlyArray<LinhaDoResultado>; contratosBase: ReadonlyArray<ContratoCusto>; meses: ReadonlyArray<string>; ano: number; mesRef: number; mesParcial: string;
  tipo: TipoCusto; comPessoal: boolean; temDado: ReadonlyArray<boolean>; regime: string;
}) {
  const [ccu, setCcu] = useState("");
  const escolhido = nucleos.find((n) => n.codccu === ccu) ?? nucleos[0];
  const mesesAno = useMemo(() => mesesDoAno(ano), [ano]);
  const ate = Math.min(Math.max(mesRef, 0), 11);
  const idxDoAno = useMemo(() => mesesAno.map((m) => meses.indexOf(m)), [mesesAno, meses]);
  const quadro = useMemo(() => {
    if (!escolhido) return null;
    const linha = linhas.find((l) => l.codccu === escolhido.codccu);
    if (!linha) return null;
    const doAno = (serie: ReadonlyArray<number> | null | undefined): number[] | null => (serie ? idxDoAno.map((p) => (p >= 0 ? serie[p] ?? 0 : 0)) : null);
    return contasDoNucleo({ contratos: contratosBase.filter((c) => c.codccu === escolhido.codccu), meses, idxDoAno, tipo, impostosDoCentro: doAno(linha.impostos), pessoalDoCentro: comPessoal ? doAno(linha.pessoal) : null });
  }, [escolhido, linhas, contratosBase, meses, idxDoAno, tipo, comPessoal]);

  if (!escolhido || !quadro) return null;
  const acumulado = (xs: ReadonlyArray<number>): number => somar(xs.slice(0, ate + 1));
  const totalAcumulado = acumulado(quadro.total);
  const diferenca = Math.round((totalAcumulado - escolhido.acumulado) * 100) / 100;
  const grupos: { nome: string; contas: typeof quadro.contas }[] = [];
  for (const c of quadro.contas) {
    const g = grupos[grupos.length - 1];
    if (g && g.nome === c.grupo) g.contas.push(c);
    else grupos.push({ nome: c.grupo, contas: [c] });
  }
  // A linha de impostos da empresa so' aparece no centro que tem imposto no ano (o ADM Financeiro); nos outros ela seria uma linha de tracos
  const linhaDeImpostos = quadro.impostos && quadro.impostos.some((v) => Math.abs(v) >= 0.005) ? quadro.impostos : null;
  const temTabela = quadro.contas.length > 0 || !!linhaDeImpostos || !!quadro.pessoal;

  return (
    <Cartao
      titulo="Custo de um núcleo, conta a conta"
      subtitulo={`As contas do Senior de um núcleo administrativo, mês a mês, ${regime}. Escolha o núcleo; o total de cada mês é o custo dele (custos mais pessoal)`}
      acao={
        <label className="flex items-center gap-2 text-[13px] text-gray-600">
          <span className="text-[11.5px] font-semibold uppercase tracking-wide text-gray-500">Núcleo</span>
          <select aria-label="Núcleo" value={escolhido.codccu} onChange={(e) => setCcu(e.target.value)} className="max-w-[320px] rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[13px] focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand">
            {nucleos.map((n) => <option key={n.codccu} value={n.codccu}>{n.nome} (CCU {n.codccu})</option>)}
          </select>
        </label>
      }
    >
      {!temTabela ? (
        <p className="rounded-xl border border-dashed border-gray-200 px-5 py-8 text-center text-sm text-gray-500">Este núcleo não tem contas com valor em {ano}.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px] border-separate border-spacing-0 text-[12.5px]" aria-label={`Custo do núcleo ${escolhido.nome} por conta`}>
            <thead>
              <tr className="text-[11.5px] uppercase tracking-wide text-gray-500">
                <th className="sticky left-0 z-[2] min-w-[230px] border-b border-gray-200 bg-white px-2.5 py-2 text-left font-semibold">Conta</th>
                {mesesAno.map((m, i) => <th key={m} className={`border-b border-gray-200 px-1 py-2 text-right font-semibold ${i === ate ? "bg-sky-50 text-sky-800" : ""}`}>{abrevDoMes(m)}{m === mesParcial ? "*" : ""}</th>)}
                <th className="border-b border-l border-gray-200 px-2.5 py-2 text-right font-semibold">Acumulado</th>
              </tr>
            </thead>
            <tbody>
              {grupos.map((g) => {
                const sub = mesesAno.map((_, i) => somar(g.contas.map((c) => c.meses[i])));
                return (
                  <FragmentoDoGrupo key={g.nome} nome={g.nome} sub={sub} ate={ate} temDado={temDado} mesParcial={mesParcial} mesesAno={mesesAno} acumulado={acumulado}>
                    {g.contas.map((c) => (
                      <tr key={c.id} data-conta={c.id} className="hover:bg-gray-50/70">
                        <td className="sticky left-0 z-[1] border-b border-gray-50 bg-white px-2.5 py-1.5 pl-5 text-left text-gray-700"><span className="block max-w-[260px] truncate" title={c.rotulo}>{c.rotulo}</span></td>
                        {c.meses.map((v, i) => <td key={mesesAno[i]} title={temDado[i] ? moeda(v) : undefined} className={`border-b border-gray-50 px-1 py-1.5 text-right tabular-nums ${i === ate ? "bg-sky-50/60 font-medium" : ""} ${i > ate ? "text-gray-400" : "text-gray-700"} ${mesesAno[i] === mesParcial ? "italic" : ""}`}>{celula(v, temDado[i])}</td>)}
                        <td className="border-b border-l border-gray-100 px-2.5 py-1.5 text-right font-semibold tabular-nums text-gray-900" title={moeda(acumulado(c.meses))}>{compacto(acumulado(c.meses))}</td>
                      </tr>
                    ))}
                  </FragmentoDoGrupo>
                );
              })}
              {linhaDeImpostos && (
                <tr data-conta="impostos" className="hover:bg-gray-50/70">
                  <td className="sticky left-0 z-[1] border-b border-gray-50 bg-white px-2.5 py-1.5 text-left font-medium text-gray-800">Impostos da empresa</td>
                  {linhaDeImpostos.map((v, i) => <td key={mesesAno[i]} title={temDado[i] ? moeda(v) : undefined} className={`border-b border-gray-50 px-1 py-1.5 text-right tabular-nums ${i === ate ? "bg-sky-50/60 font-medium" : ""} ${i > ate ? "text-gray-400" : "text-gray-700"}`}>{celula(v, temDado[i])}</td>)}
                  <td className="border-b border-l border-gray-100 px-2.5 py-1.5 text-right font-semibold tabular-nums text-gray-900" title={moeda(acumulado(linhaDeImpostos))}>{compacto(acumulado(linhaDeImpostos))}</td>
                </tr>
              )}
              {quadro.pessoal && (
                <tr data-conta="pessoal" className="hover:bg-gray-50/70">
                  <td className="sticky left-0 z-[1] border-b border-gray-50 bg-white px-2.5 py-1.5 text-left font-medium text-gray-800" title="Folha CLT, encargos, provisões e PJ da sede, com o timesheet e o rateio ADM">Pessoal</td>
                  {quadro.pessoal.map((v, i) => <td key={mesesAno[i]} title={temDado[i] ? moeda(v) : undefined} className={`border-b border-gray-50 px-1 py-1.5 text-right tabular-nums ${i === ate ? "bg-sky-50/60 font-medium" : ""} ${i > ate ? "text-gray-400" : "text-gray-700"}`}>{celula(v, temDado[i])}</td>)}
                  <td className="border-b border-l border-gray-100 px-2.5 py-1.5 text-right font-semibold tabular-nums text-gray-900" title={moeda(acumulado(quadro.pessoal))}>{compacto(acumulado(quadro.pessoal))}</td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="font-semibold text-gray-900">
                <td className="sticky left-0 z-[1] border-t-2 border-gray-200 bg-gray-50 px-2.5 py-2 text-left">Custo do núcleo</td>
                {quadro.total.map((v, i) => <td key={mesesAno[i]} title={temDado[i] ? moeda(v) : undefined} className={`border-t-2 border-gray-200 bg-gray-50 px-1 py-2 text-right tabular-nums ${i === ate ? "bg-sky-50" : ""}`}>{celula(v, temDado[i])}</td>)}
                <td className="border-l border-t-2 border-gray-200 bg-gray-50 px-2.5 py-2 text-right tabular-nums" title={moeda(totalAcumulado)}>{compacto(totalAcumulado)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {Math.abs(diferenca) >= 0.015 && <p className="mt-2 text-xs font-medium text-amber-800" role="alert">A soma das contas ({moeda(totalAcumulado)}) não fecha com o custo do núcleo na tabela acima ({moeda(escolhido.acumulado)}): diferença de {moeda(diferenca)}. Confira os filtros de custo.</p>}
      <p className="mt-2 text-xs text-gray-500">{"Contas do plano financeiro do Senior, agrupadas por tipo de conta. Os impostos pagos pela empresa ficam numa linha própria (como na DRE) e o pessoal é o do Resultado Operacional. Meses depois do mês de referência aparecem esmaecidos e ficam fora do acumulado."}{mesesAno.includes(mesParcial) ? " * Mês em andamento." : ""}</p>
    </Cartao>
  );
}

/** Linha de subtotal de um tipo de conta seguida das contas dele. */
function FragmentoDoGrupo({ nome, sub, ate, temDado, mesParcial, mesesAno, acumulado, children }: {
  nome: string; sub: number[]; ate: number; temDado: ReadonlyArray<boolean>; mesParcial: string; mesesAno: ReadonlyArray<string>; acumulado: (xs: ReadonlyArray<number>) => number; children: ReactNode;
}) {
  return (
    <>
      <tr data-grupo={nome} className="bg-gray-50/90 font-semibold text-gray-900">
        <td className="sticky left-0 z-[1] border-b border-gray-100 bg-gray-50 px-2.5 py-1.5 text-left">{nome}</td>
        {sub.map((v, i) => <td key={mesesAno[i]} title={temDado[i] ? moeda(v) : undefined} className={`border-b border-gray-100 px-1 py-1.5 text-right tabular-nums ${i > ate ? "opacity-60" : ""} ${mesesAno[i] === mesParcial ? "italic" : ""}`}>{celula(v, temDado[i])}</td>)}
        <td className="border-b border-l border-gray-100 px-2.5 py-1.5 text-right tabular-nums" title={moeda(acumulado(sub))}>{compacto(acumulado(sub))}</td>
      </tr>
      {children}
    </>
  );
}
