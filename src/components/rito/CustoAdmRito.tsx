"use client";

// Rito de Gestao, aba "Custo ADM": quanto a estrutura administrativa custou mes a mes (contra a media do ano), de onde vem (por nucleo) e como o mes de referencia se compara com a media dos meses anteriores.
// Custo ADM = custos + pessoal dos centros administrativos (estrutura da empresa e ADM de area). Aqui ele nao e' dividido entre os contratos: o resultado dos contratos fica separado.

import { Cartao } from "@/components/custos/ui";
import { mesLongo, moeda, percentual } from "@/lib/custos/formato";
import { mesesDoAno, resumirNumero, somar, variacaoPct, type NucleoAdm, type RealizadoDoAno } from "@/lib/rito/calculos";
import { COR_DEMAIS, ColunasEmpilhadas, GraficoSerie, PALETA_NUCLEOS, SERIE, type SerieEmpilhada } from "./graficos";
import IndicadorCartao from "./IndicadorCartao";
import { VariacaoAno, abrevDoMes, compacto } from "./ui";
import type { AbrirDetalhe } from "./variacoes-ui";

const ROTULO_DE_AREA: Record<string, string> = { ENGENHARIA: "ADM de Engenharia", AMBIENTAL: "ADM de Ambiental" };

export default function CustoAdmRito({ ano, mesRef, mesParcial, real, realAnt, nucleos, regime, notaRateio, onAbrir }: {
  ano: number; mesRef: number; mesParcial: string; real: RealizadoDoAno; realAnt: RealizadoDoAno; nucleos: NucleoAdm[];
  /** Abre "de onde vem este numero" do custo ADM (por nucleo, por tipo de custo e por conta). */
  onAbrir?: AbrirDetalhe;
  /** "custos por data de pagamento" ou "custos por competência". */
  regime: string;
  /** Aviso curto quando o pessoal dos nucleos ADM esta dividido entre os contratos (o que aparece aqui e' o que sobrou nos nucleos). */
  notaRateio?: string;
}) {
  const meses = mesesDoAno(ano);
  const ate = Math.min(Math.max(mesRef, 0), 11);
  const mesChave = meses[ate];
  const resumo = resumirNumero(real.empresa.custoAdm, real.temDado, ate);
  const mensalAdm: (number | null)[] = meses.map((_, i) => (real.temDado[i] ? real.empresa.custoAdm[i] : null));
  const anteriorAdm = realAnt.temDado.some(Boolean) ? { rotulo: `Custo ADM em ${ano - 1}`, valores: meses.map((_, i): number | null => (realAnt.temDado[i] ? realAnt.empresa.custoAdm[i] : null)) } : null;
  // o mes em andamento fica fora da curva pequena do cartao (incompleto, parece uma queda) a menos que seja o mes de referencia
  const miniatura = mensalAdm.map((v, i) => (meses[i] === mesParcial && i !== ate ? null : v));
  // os cinco maiores nucleos do ano aparecem separados; o resto soma em "Demais nucleos"
  const principais = nucleos.slice(0, 5);
  const demais = nucleos.slice(5);
  const seriesNucleos: SerieEmpilhada[] = [
    ...principais.map((n, k) => ({ id: n.codccu, rotulo: n.nome, cor: PALETA_NUCLEOS[k], valores: n.total })),
    ...(demais.length ? [{ id: "demais", rotulo: `Demais núcleos (${demais.length})`, cor: COR_DEMAIS, valores: meses.map((_, i) => somar(demais.map((n) => n.total[i]))) }] : []),
  ];
  const totalCustos = somar(nucleos.map((n) => n.custo[ate]));
  const totalPessoal = somar(nucleos.map((n) => n.pessoal[ate]));
  const totalMes = somar(nucleos.map((n) => n.ultimoMes));
  const totalAcumulado = somar(nucleos.map((n) => n.acumulado));
  const maiorParte = Math.max(0.0001, ...nucleos.map((n) => Math.abs(n.participacao ?? 0)));
  const faturamentoAcumulado = somar(real.empresa.faturamento.slice(0, ate + 1));
  const pesoNoFaturamento = faturamentoAcumulado > 0 ? totalAcumulado / faturamentoAcumulado : null;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 min-[1100px]:grid-cols-[360px_minmax(0,1fr)]">
        <IndicadorCartao titulo="Custo ADM" cor={SERIE.adm} resumo={resumo} sentido="menor" mes={mesChave} mesRef={ate} anteriorAno={realAnt.temDado[ate] ? realAnt.empresa.custoAdm[ate] : null} serie={miniatura} nota={notaRateio} parcial={mesChave === mesParcial} onAbrir={onAbrir && (() => onAbrir("adm", null))} />
        <Cartao titulo="Custo ADM mês a mês" subtitulo={`Custos e pessoal dos centros administrativos, ${regime}. A linha tracejada é a média mensal até o mês de referência: abaixo dela é melhor`}>
          <GraficoSerie
            meses={meses} series={[{ id: "adm", rotulo: "Custo ADM", cor: SERIE.adm, valores: mensalAdm, area: true }]} mesRef={ate} parcial={mesParcial}
            referencia={resumo.media !== null ? { rotulo: "Média mensal", valor: resumo.media } : null} anterior={anteriorAdm} rotulo="Custo ADM"
          />
        </Cartao>
      </div>

      <Cartao titulo="De onde vem o custo, mês a mês" subtitulo="Cada coluna é o custo ADM do mês dividido por núcleo; os cinco maiores núcleos do ano aparecem separados">
        <ColunasEmpilhadas meses={meses} series={seriesNucleos} temDado={real.temDado} mesRef={ate} parcial={mesParcial} rotulo="Custo ADM por núcleo" />
      </Cartao>

      <Cartao
        titulo={`Composição no mês de ${mesLongo(mesChave)}`}
        subtitulo={`Custos e pessoal de cada núcleo administrativo, contra a média dos meses anteriores do ano${pesoNoFaturamento === null ? "" : `. No acumulado, o custo ADM equivale a ${percentual(pesoNoFaturamento, 1)} do faturamento`}`}
      >
        {nucleos.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-200 px-5 py-8 text-center text-sm text-gray-500">Nenhum núcleo administrativo com custo ou pessoal em {ano}.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-gray-200 text-[11.5px] uppercase tracking-wide text-gray-500">
                  <th className="px-2.5 py-2 text-left font-semibold">Núcleo</th>
                  <th className="px-2.5 py-2 text-right font-semibold">Custos</th>
                  <th className="px-2.5 py-2 text-right font-semibold">Pessoal</th>
                  <th className="px-2.5 py-2 text-right font-semibold">Total no mês</th>
                  <th className="px-2.5 py-2 text-right font-semibold" title="Média dos meses anteriores ao mês de referência, só dos que têm dado">Média anterior</th>
                  <th className="px-2.5 py-2 text-right font-semibold">Variação</th>
                  <th className="px-2.5 py-2 text-right font-semibold">Acumulado</th>
                  <th className="px-2.5 py-2 text-left font-semibold">Parte do custo ADM</th>
                </tr>
              </thead>
              <tbody>
                {nucleos.map((n) => (
                  <tr key={n.codccu} className="border-b border-gray-50 hover:bg-gray-50/70">
                    <td className="px-2.5 py-1.5 text-left">
                      <span className="font-medium text-gray-800">{n.nome}</span>
                      <span className="ml-2 text-[11.5px] text-gray-400">{`CCU ${n.codccu}`}</span>
                      {n.deArea && ROTULO_DE_AREA[n.deArea] && <span className="ml-2 rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-800">{ROTULO_DE_AREA[n.deArea]}</span>}
                    </td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums" title={moeda(n.custo[ate])}>{compacto(n.custo[ate])}</td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums" title={moeda(n.pessoal[ate])}>{compacto(n.pessoal[ate])}</td>
                    <td className="px-2.5 py-1.5 text-right font-medium tabular-nums text-gray-900" title={moeda(n.ultimoMes)}>{compacto(n.ultimoMes)}</td>
                    <td className="px-2.5 py-1.5 text-right tabular-nums text-gray-600" title={n.mediaAnteriores === null ? undefined : moeda(n.mediaAnteriores)}>{n.mediaAnteriores === null ? "–" : compacto(n.mediaAnteriores)}</td>
                    <td className="px-2.5 py-1.5 text-right">{n.mediaAnteriores === null ? <span className="text-gray-300">–</span> : <VariacaoAno v={variacaoPct(n.ultimoMes, n.mediaAnteriores)} subirE="ruim" />}</td>
                    <td className="px-2.5 py-1.5 text-right font-medium tabular-nums text-gray-900" title={moeda(n.acumulado)}>{compacto(n.acumulado)}</td>
                    <td className="px-2.5 py-1.5">
                      <span className="flex items-center gap-2">
                        <span className="h-2 w-24 shrink-0 overflow-hidden rounded-full bg-gray-100" aria-hidden><span className="block h-full rounded-full bg-sky-500" style={{ width: `${Math.min(100, (Math.abs(n.participacao ?? 0) / maiorParte) * 100)}%` }} /></span>
                        <span className="tabular-nums text-gray-600">{n.participacao === null ? "–" : percentual(n.participacao, 0)}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-gray-200 bg-gray-50 font-semibold text-gray-900">
                  <td className="px-2.5 py-2 text-left">Total do custo ADM</td>
                  <td className="px-2.5 py-2 text-right tabular-nums" title={moeda(totalCustos)}>{compacto(totalCustos)}</td>
                  <td className="px-2.5 py-2 text-right tabular-nums" title={moeda(totalPessoal)}>{compacto(totalPessoal)}</td>
                  <td className="px-2.5 py-2 text-right tabular-nums" title={moeda(totalMes)}>{compacto(totalMes)}</td>
                  <td className="px-2.5 py-2" />
                  <td className="px-2.5 py-2" />
                  <td className="px-2.5 py-2 text-right tabular-nums" title={moeda(totalAcumulado)}>{compacto(totalAcumulado)}</td>
                  <td className="px-2.5 py-2" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Cartao>

      {nucleos.length > 0 && (
        <Cartao titulo="Mês a mês por núcleo" subtitulo="Total (custos mais pessoal) de cada núcleo administrativo em cada mês do ano">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] border-collapse text-[12.5px]">
              <thead>
                <tr className="border-b border-gray-200 text-[11.5px] uppercase tracking-wide text-gray-500">
                  <th className="px-2.5 py-2 text-left font-semibold">Núcleo</th>
                  {meses.map((m, i) => <th key={m} className={`px-1.5 py-2 text-right font-semibold ${i === ate ? "bg-sky-50 text-sky-800" : ""}`}>{abrevDoMes(m)}{m === mesParcial ? "*" : ""}</th>)}
                  <th className="border-l border-gray-200 px-2.5 py-2 text-right font-semibold">Acumulado</th>
                </tr>
              </thead>
              <tbody>
                {nucleos.map((n) => (
                  <tr key={n.codccu} className="border-b border-gray-50 hover:bg-gray-50/70">
                    <td className="px-2.5 py-1.5 text-left font-medium text-gray-800">{n.nome}</td>
                    {n.total.map((v, i) => <td key={meses[i]} title={real.temDado[i] ? moeda(v) : undefined} className={`px-1.5 py-1.5 text-right tabular-nums ${i === ate ? "bg-sky-50/70 font-medium" : ""} ${i > ate ? "text-gray-400" : "text-gray-700"} ${meses[i] === mesParcial ? "italic" : ""}`}>{real.temDado[i] ? compacto(v) : <span className="text-gray-300">–</span>}</td>)}
                    <td className="border-l border-gray-100 px-2.5 py-1.5 text-right font-semibold tabular-nums text-gray-900" title={moeda(n.acumulado)}>{compacto(n.acumulado)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-gray-200 bg-gray-50 font-semibold text-gray-900">
                  <td className="px-2.5 py-2 text-left">Custo ADM</td>
                  {real.empresa.custoAdm.map((v, i) => <td key={meses[i]} className={`px-1.5 py-2 text-right tabular-nums ${i === ate ? "bg-sky-50" : ""}`}>{real.temDado[i] ? compacto(v) : <span className="text-gray-300">–</span>}</td>)}
                  <td className="border-l border-gray-200 px-2.5 py-2 text-right tabular-nums" title={moeda(totalAcumulado)}>{compacto(totalAcumulado)}</td>
                </tr>
                <tr className="text-gray-500">
                  <td className="px-2.5 py-1.5 text-left">Média mensal do ano</td>
                  <td colSpan={12} className="px-1.5 py-1.5 text-right tabular-nums">{resumo.media === null ? "–" : `${compacto(resumo.media)} por mês, de janeiro até ${abrevDoMes(mesChave)}`}</td>
                  <td className="border-l border-gray-200 px-2.5 py-1.5" />
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            {"Os núcleos marcados como ADM de Engenharia ou de Ambiental atendem uma área, mas continuam dentro do custo ADM da empresa neste painel. O custo de pessoal inclui folha, encargos, provisões e PJ da sede, como no Resultado Operacional."}
            {meses.includes(mesParcial) ? " * Mês em andamento." : ""}
          </p>
        </Cartao>
      )}
    </div>
  );
}
