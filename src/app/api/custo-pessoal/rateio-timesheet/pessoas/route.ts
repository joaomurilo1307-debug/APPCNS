import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { negarSemModulo } from "@/lib/acesso/servidor";
import { logAudit } from "@/lib/auditLog";
import { nomeDoCentro } from "@/lib/custoPessoal/escopo";
import { nomesDosCentros } from "@/lib/contratos/aoVivoServidor";
import { carregarLinhasSemRateio, custoRateado } from "@/lib/timesheet/servidor";
import { conferirRateioTimesheet } from "@/lib/timesheet/conferencia";
import { juntarHoras } from "@/lib/timesheet/horas";

// Pessoa a pessoa do rateio do timesheet num mes (aaaa-mm): quem teve o custo dividido, o centro de origem, as horas aprovadas, e as horas, a parcela e o valor em cada centro. Dado de remuneracao:
// so' o modulo restrito "custo_pessoal" le, e cada abertura fica registrada na auditoria (como a folha do centro). So' leitura.
export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  const usuario = session?.user as any;
  const negado = await negarSemModulo(usuario, "custo_pessoal");
  if (negado) return negado;

  const mes = new URL(req.url).searchParams.get("mes") ?? "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return NextResponse.json({ error: "Mês inválido (use aaaa-mm)" }, { status: 400 });

  const original = await carregarLinhasSemRateio(prisma);
  const rateado = await custoRateado(prisma, original);
  const doMes = conferirRateioTimesheet(original, rateado, true).pessoas.filter((p) => p.mes === mes);
  const comHoras = juntarHoras(doMes, rateado.planos ?? new Map());
  await logAudit({ userId: usuario?.id, action: "custo_pessoal.ver_rateio_timesheet", entityType: "Competencia", entityId: mes, metadata: { pessoas: doMes.length } });

  const codigos = Array.from(new Set(doMes.flatMap((p) => [...p.origem.map((o) => o.codccu), ...p.partes.map((x) => x.codccu)])));
  const nomes = codigos.length ? await nomesDosCentros(prisma, codigos).catch(() => new Map<string, string>()) : new Map<string, string>();
  const nomeDe = (cc: string) => nomeDoCentro(cc, nomes.get(cc));
  return NextResponse.json(
    {
      mes,
      pessoas: comHoras.map((p) => ({
        tipo: p.tipo,
        nome: p.nome,
        total: p.total,
        minutos: p.minutos,
        minutosSemCentro: p.minutosSemCentro,
        origem: p.origem.map((o) => ({ ...o, nome: nomeDe(o.codccu) })),
        partes: p.partes.map((x) => ({ ...x, nome: nomeDe(x.codccu) })),
      })),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
