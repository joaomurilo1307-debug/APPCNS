import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { negarSemModulo } from "@/lib/acesso/servidor";
import { grupoDoCentro, nomeDoCentro } from "@/lib/custoPessoal/escopo";
import { nomesDosCentros } from "@/lib/contratos/aoVivoServidor";
import { carregarLinhasSemRateio, custoRateado } from "@/lib/timesheet/servidor";
import { conferirRateioTimesheet } from "@/lib/timesheet/conferencia";

// Aba "Rateio timesheet" do custo de pessoal (CONFERENCIA, so' leitura): quanto custo o timesheet aprovado dividiu em cada mes, o que cada centro enviou e recebeu, e se
// o total de antes e de depois e' o mesmo (tem que ser, ao centavo). So' contagens e valores: nenhum nome de pessoa sai daqui (a lista pessoa a pessoa fica em ./pessoas,
// que e' auditada). Modulo restrito "custo_pessoal".
export async function GET() {
  const session = await getServerSession(authOptions);
  const negado = await negarSemModulo(session?.user as any, "custo_pessoal");
  if (negado) return negado;

  const original = await carregarLinhasSemRateio(prisma);
  const rateado = await custoRateado(prisma, original);
  const conf = conferirRateioTimesheet(original, rateado, false);

  const [fechados, ultima] = await Promise.all([
    prisma.custoPessoalFechamento.findMany({ select: { mes: true } }),
    prisma.custoPessoalMes.aggregate({ _max: { atualizadoEm: true } }),
  ]);
  const codigos = Array.from(new Set(conf.movimentos.map((m) => m.codccu)));
  const nomes = codigos.length ? await nomesDosCentros(prisma, codigos).catch(() => new Map<string, string>()) : new Map<string, string>();
  const info = rateado.info;
  return NextResponse.json(
    {
      ativo: info.ativo,
      meses: conf.meses,
      movimentos: conf.movimentos.map((m) => ({ ...m, nome: nomeDoCentro(m.codccu, nomes.get(m.codccu)), grupo: grupoDoCentro(m.codccu) })),
      info: {
        pessoasRateadas: info.pessoasRateadas,
        semLigacao: info.semLigacao.length,
        aproximadas: info.aproximadas.length,
        conflitos: info.conflitos,
        homonimos: info.homonimos,
        contratosSemCentro: info.contratosSemCentro,
        erro: info.erro ?? null,
      },
      mesesFechados: fechados.map((f) => f.mes).sort(),
      atualizadoEm: ultima._max.atualizadoEm?.toISOString() ?? null,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
