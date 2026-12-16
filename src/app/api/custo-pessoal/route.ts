import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { negarSemModulo } from "@/lib/acesso/servidor";
import { grupoDoCentro, nomeDoCentro, NUCLEOS_ADM } from "@/lib/custoPessoal/escopo";
import { IDS_COMPONENTES, zerar, type Componentes } from "@/lib/custoPessoal/componentes";
import type { LinhaCentroMes } from "@/lib/custoPessoal/agregar";
import { pjEmLinhas, pjPorCentroEMes } from "@/lib/pjs/pjs";
import { nomesDosCentros } from "@/lib/contratos/aoVivoServidor";
import { custoRateado, pessoasDaLinha } from "@/lib/timesheet/servidor";

// Custo de pessoal CLT por centro de custo (todos os que tem folha; os 15 nucleos ADM aparecem sempre) e mes: so' totais por componente, os nomes ficam na rota
// de pessoas. Traz tambem os meses FECHADOS (a memoria: mes fechado nao muda). Modulo restrito "custo_pessoal".
// Com o timesheet aprovado, o custo da pessoa ja vem dividido entre os centros dos contratos (src/lib/timesheet): a soma dos centros e' a mesma de antes e `pessoas`
// passa a contar a parcela de cada pessoa em cada centro (quem divide meio a meio conta 0,5 em cada um; sem timesheet aprovado e' 1, como sempre).
export async function GET() {
  const session = await getServerSession(authOptions);
  const negado = await negarSemModulo(session?.user as any, "custo_pessoal");
  if (negado) return negado;

  const [rateado, ultima, fechamentos] = await Promise.all([
    custoRateado(prisma),
    prisma.custoPessoalMes.aggregate({ _max: { atualizadoEm: true } }),
    prisma.custoPessoalFechamento.findMany({ orderBy: { mes: "asc" }, select: { mes: true, fechadoEm: true, linhas: true, total: true } }),
  ]);
  const centavos = (v: number) => Math.round(v * 100) / 100;

  const acumulado = new Map<string, { codccu: string; mes: string; pessoas: number; soma: Componentes }>();
  const nomeDoSenior = new Map<string, string>();
  for (const r of rateado.clt) {
    const l = r.linha;
    const k = `${l.codccu}|${l.mes}`;
    const a = acumulado.get(k) ?? { codccu: l.codccu, mes: l.mes, pessoas: 0, soma: zerar() };
    a.pessoas += pessoasDaLinha(r);
    for (const id of IDS_COMPONENTES) a.soma[id] += l[id];
    acumulado.set(k, a);
    if (l.nomeCentro && !nomeDoSenior.has(l.codccu)) nomeDoSenior.set(l.codccu, l.nomeCentro);
  }
  const linhas: LinhaCentroMes[] = Array.from(acumulado.values())
    .map((a) => ({ codccu: a.codccu, mes: a.mes, pessoas: centavos(a.pessoas), ...(Object.fromEntries(IDS_COMPONENTES.map((id) => [id, centavos(a.soma[id])])) as Componentes) }))
    .sort((a, b) => a.mes.localeCompare(b.mes) || a.codccu.localeCompare(b.codccu));

  const codigos = new Set([...NUCLEOS_ADM.map((n) => n.codccu), ...linhas.map((l) => l.codccu), ...rateado.pj.map((r) => r.linha.codccu)]);
  // centro que passou a ter custo pelo rateio pode nao trazer nome da folha: busca o do contrato (os demais seguem como antes)
  const doRateio = new Set<string>();
  for (const r of rateado.clt) if (r.pct !== null) doRateio.add(r.linha.codccu);
  for (const r of rateado.pj) if (r.pct !== null) doRateio.add(r.linha.codccu);
  const semNome = Array.from(doRateio).filter((c) => !nomeDoSenior.has(c));
  const nomesExtras = semNome.length ? await nomesDosCentros(prisma, semNome).catch(() => new Map<string, string>()) : new Map<string, string>();
  const centros = Array.from(codigos).map((codccu) => ({ codccu, nome: nomeDoCentro(codccu, nomeDoSenior.get(codccu) ?? nomesExtras.get(codccu)), grupo: grupoDoCentro(codccu) }));
  // PJ cadastrados pelo DP (aba PJs): so' somas por centro e mes; sem cadastro, a lista vai vazia e nada muda.
  const pj = pjEmLinhas(pjPorCentroEMes(rateado.pj.map((r) => ({ codccu: r.linha.codccu, mes: r.linha.mes, pessoa: r.linha.pessoa, valor: r.linha.valor }))));
  const { ativo, desde, pessoasRateadas, porMes } = rateado.info;
  return NextResponse.json({
    centros,
    linhas,
    pj,
    fechamentos: fechamentos.map((f) => ({ mes: f.mes, fechadoEm: f.fechadoEm.toISOString(), linhas: f.linhas, total: f.total })),
    atualizadoEm: ultima._max.atualizadoEm?.toISOString() ?? null,
    rateio: { ativo, desde, pessoasRateadas, porMes }, // so' contagens e valores: nenhum nome sai daqui
  });
}
