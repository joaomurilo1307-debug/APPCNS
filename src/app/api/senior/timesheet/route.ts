import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/auditLog";
import { chavePessoa } from "@/lib/pjs/mesclar";
import { chaveContrato, MAX_MINUTOS_NO_MES, MES_TS } from "@/lib/timesheet/rateio";
import { custoRateado } from "@/lib/timesheet/servidor";

// Carga do TIMESHEET (Vindula) feita fora, com a mesma chave das outras cargas (x-sync-key). A rotina mensal le o relatorio no navegador do Joao e manda aqui:
//  - `meses`: os meses que esta carga cobre. A carga SUBSTITUI as horas e o status desses meses (espelho) e recusa linha de outro mes.
//  - `horas`: {m: aaaa-mm, n: nome, c: contrato, r: rateio, min: minutos} (ja somado por pessoa, mes e contrato).
//  - `status`: {m, n, s: Aberto|Pendente|Aprovado|Reprovado, por: quem avaliou}.
//  - `contratos` (lista do Vindula) e `mapa` ({n: contrato, ccu: centro de custo do sistema ou null}): o mapa e' o unico lugar onde se diz para qual centro vai cada contrato;
//    a carga de horas nunca apaga nem muda um centro ja mapeado. Contrato novo chega sem centro (as horas dele ficam no centro de origem) ate alguem mapear.
// Recusa (422) a carga que traz muito menos linhas que o banco ja tem num mes, a menos que venha `forcar: true`. GET (mesma chave) devolve o resumo e a conferencia do rateio.

const mesSchema = z.string().regex(MES_TS);
const bodySchema = z.object({
  meses: z.array(mesSchema).min(1).max(24),
  horas: z.array(z.object({ m: mesSchema, n: z.string().trim().min(1).max(200), c: z.string().trim().min(1).max(200), r: z.string().max(200).nullable().optional(), min: z.number().int().min(0).max(MAX_MINUTOS_NO_MES) })).max(30000),
  status: z.array(z.object({ m: mesSchema, n: z.string().trim().min(1).max(200), s: z.string().trim().min(1).max(40), por: z.string().max(200).nullable().optional() })).max(10000),
  contratos: z.array(z.object({ n: z.string().trim().min(1).max(200), st: z.string().max(40).nullable().optional(), area: z.string().max(40).nullable().optional() })).max(3000).optional(),
  mapa: z.array(z.object({ n: z.string().trim().min(1).max(200), ccu: z.string().regex(/^\d{1,9}$/).nullable() })).max(3000).optional(),
  forcar: z.boolean().optional(),
});

const chaveValida = (req: Request) => {
  const chave = req.headers.get("x-sync-key");
  return !!chave && chave === process.env.SENIOR_SYNC_KEY;
};
const dia = (mes: string) => new Date(`${mes}-01T00:00:00.000Z`);
const espaco = (s: string) => s.replace(/\s+/g, " ").trim();
/** "aprovado", "Aprovação pendente" etc. -> o texto padrao; o que nao for reconhecido segue como veio (e nao ratea). */
function statusPadrao(s: string): string {
  const k = chavePessoa(s);
  if (k === "aprovado") return "Aprovado";
  if (k === "pendente" || k === "aprovacao pendente") return "Pendente";
  if (k === "aberto") return "Aberto";
  if (k === "reprovado") return "Reprovado";
  return espaco(s);
}

export async function POST(req: Request) {
  if (!chaveValida(req)) return NextResponse.json({ error: "Nao autorizado" }, { status: 401 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Payload invalido", detalhes: parsed.error.flatten() }, { status: 422 });
  const d = parsed.data;

  const meses = new Set(d.meses);
  const problemas: string[] = [];
  if (d.horas.some((h) => !meses.has(h.m))) problemas.push("ha horas de um mes que nao esta em `meses`");
  if (d.status.some((s) => !meses.has(s.m))) problemas.push("ha status de um mes que nao esta em `meses`");

  // horas: soma por mes, pessoa, contrato e rateio (nomes que so' diferem em acento/caixa/espaco viram a mesma pessoa)
  const horas = new Map<string, { competencia: Date; chave: string; nome: string; contrato: string; rateio: string; minutos: number }>();
  for (const h of d.horas) {
    const nome = espaco(h.n);
    const contrato = espaco(h.c);
    const rateio = espaco(h.r ?? "");
    const chave = chavePessoa(nome);
    const k = [h.m, chave, chaveContrato(contrato), chavePessoa(rateio)].join("|");
    const ja = horas.get(k);
    if (ja) ja.minutos += h.min;
    else horas.set(k, { competencia: dia(h.m), chave, nome, contrato, rateio, minutos: h.min });
  }
  for (const h of horas.values()) if (h.minutos > MAX_MINUTOS_NO_MES * 2) problemas.push("pessoa com horas demais num contrato do mes (dado errado)");

  const status = new Map<string, { competencia: Date; chave: string; nome: string; status: string; avaliadoPor: string | null }>();
  for (const s of d.status) {
    const nome = espaco(s.n);
    const chave = chavePessoa(nome);
    status.set(`${s.m}|${chave}`, { competencia: dia(s.m), chave, nome, status: statusPadrao(s.s), avaliadoPor: s.por ? espaco(s.por) || null : null });
  }

  // protecao contra carga incompleta: um mes que ja tem bastante linha nao pode voltar com menos da metade
  if (!d.forcar) {
    const existentes = await prisma.timesheetHoras.groupBy({ by: ["competencia"], where: { competencia: { in: d.meses.map(dia) } }, _count: { _all: true } });
    for (const e of existentes) {
      const mes = e.competencia.toISOString().slice(0, 7);
      const novas = Array.from(horas.values()).filter((h) => h.competencia.getTime() === e.competencia.getTime()).length;
      if (e._count._all >= 20 && novas < e._count._all * 0.5) problemas.push(`mes ${mes}: a carga traz ${novas} linhas e o banco ja tem ${e._count._all}`);
    }
  }
  if (problemas.length) return NextResponse.json({ error: "Carga recusada: dados inconsistentes", problemas: problemas.slice(0, 30), total: problemas.length }, { status: 422 });

  // contratos: todo nome usado ou listado existe na tabela (sem centro, se novo); o mapa so' muda o que veio nele
  const nomesDeContrato = new Map<string, { nome: string; area: string | null; ativo: boolean }>();
  for (const c of d.contratos ?? []) nomesDeContrato.set(espaco(c.n), { nome: espaco(c.n), area: c.area ? espaco(c.area) : null, ativo: (c.st ?? "Ativo") !== "Inativo" });
  for (const h of horas.values()) if (!nomesDeContrato.has(h.contrato)) nomesDeContrato.set(h.contrato, { nome: h.contrato, area: null, ativo: true });
  const mapa = (d.mapa ?? []).map((m) => ({ nome: espaco(m.n), codccu: m.ccu }));

  const mesesLista = Array.from(meses).map(dia);
  await prisma.$transaction([
    prisma.timesheetHoras.deleteMany({ where: { competencia: { in: mesesLista } } }),
    prisma.timesheetStatus.deleteMany({ where: { competencia: { in: mesesLista } } }),
    prisma.timesheetHoras.createMany({ data: Array.from(horas.values()) }),
    prisma.timesheetStatus.createMany({ data: Array.from(status.values()) }),
    prisma.timesheetContrato.createMany({ data: Array.from(nomesDeContrato.values()), skipDuplicates: true }),
    ...mapa.map((m) => prisma.timesheetContrato.upsert({ where: { nome: m.nome }, create: { nome: m.nome, codccu: m.codccu }, update: { codccu: m.codccu } })),
  ]);
  await logAudit({ action: "timesheet.carga", entityType: "Timesheet", metadata: { meses: Array.from(meses).sort(), horas: horas.size, status: status.size, contratos: nomesDeContrato.size, mapeados: mapa.length } });
  return NextResponse.json({ ok: true, meses: Array.from(meses).sort(), horas: horas.size, status: status.size, contratos: nomesDeContrato.size, mapeados: mapa.length });
}

export async function GET(req: Request) {
  if (!chaveValida(req)) return NextResponse.json({ error: "Nao autorizado" }, { status: 401 });
  const [horas, status, contratos, rateio] = await Promise.all([
    prisma.timesheetHoras.findMany({ select: { competencia: true, chave: true, minutos: true } }),
    prisma.timesheetStatus.findMany({ select: { competencia: true, status: true } }),
    prisma.timesheetContrato.findMany({ select: { codccu: true } }),
    custoRateado(prisma),
  ]);
  const porMes = new Map<string, { pessoas: Set<string>; minutos: number; status: Record<string, number> }>();
  const mes = (dt: Date) => dt.toISOString().slice(0, 7);
  const linha = (m: string) => porMes.get(m) ?? porMes.set(m, { pessoas: new Set(), minutos: 0, status: {} }).get(m)!;
  for (const h of horas) {
    const l = linha(mes(h.competencia));
    l.pessoas.add(h.chave);
    l.minutos += h.minutos;
  }
  for (const s of status) {
    const l = linha(mes(s.competencia));
    l.status[s.status] = (l.status[s.status] ?? 0) + 1;
  }
  return NextResponse.json({
    meses: Array.from(porMes.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([m, v]) => ({ mes: m, pessoasComHoras: v.pessoas.size, horas: Math.round(v.minutos / 60), status: v.status })),
    contratos: { total: contratos.length, comCentro: contratos.filter((c) => (c.codccu ?? "").trim()).length },
    rateio: rateio.info,
  });
}
