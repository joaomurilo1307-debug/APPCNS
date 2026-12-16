import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/auditLog";
import { chaveFornecedor, chavePessoa, validarPessoaPj, type DadosPessoaPj } from "@/lib/pjs/mesclar";
import { ajustesDeNotasPj } from "@/lib/pjs/mesclarServidor";

// Carga das PESSOAS DEFINIDAS dos PJ (quem e' cada prestador e o codigo do fornecedor dele no Senior), feita fora com a mesma chave das outras cargas (x-sync-key).
// Cria ou corrige pela chave do nome; nao apaga ninguem. Recusa (422) a carga inteira se um fornecedor ficar ligado a duas pessoas. GET (mesma chave) devolve so' CONTAGENS:
// quantas pessoas, quantas ligadas a fornecedor, quantas pessoas dos lancamentos ainda sem ligacao e quanto a mescla tira de Custos por mes (sem nomes).

const bodySchema = z.object({
  pessoas: z
    .array(z.object({ nome: z.string(), razaoSocial: z.string().nullable().optional(), codFors: z.array(z.string()).max(10), ativo: z.boolean().optional() }))
    .min(1)
    .max(500),
});

const chaveValida = (req: Request) => {
  const chave = req.headers.get("x-sync-key");
  return !!chave && chave === process.env.SENIOR_SYNC_KEY;
};

export async function POST(req: Request) {
  if (!chaveValida(req)) return NextResponse.json({ error: "Nao autorizado" }, { status: 401 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Payload invalido", detalhes: parsed.error.flatten() }, { status: 422 });

  const problemas: string[] = [];
  const validos: DadosPessoaPj[] = [];
  parsed.data.pessoas.forEach((p, n) => {
    const v = validarPessoaPj(p);
    if (v.ok) validos.push(v.dados);
    else problemas.push(`item ${n + 1}: ${v.erros.join(" ")}`);
  });

  const chaves = new Set<string>();
  const donoDoFornecedor = new Map<string, string>();
  for (const d of validos) {
    if (chaves.has(d.chave)) problemas.push("pessoa repetida na carga");
    chaves.add(d.chave);
    for (const c of d.codFors.map(chaveFornecedor)) {
      const outro = donoDoFornecedor.get(c);
      if (outro && outro !== d.chave) problemas.push(`fornecedor ${c} ligado a duas pessoas na carga`);
      donoDoFornecedor.set(c, d.chave);
    }
  }
  const jaCadastradas = await prisma.pjPessoa.findMany({ select: { chave: true, codFors: true } });
  for (const e of jaCadastradas) {
    if (chaves.has(e.chave)) continue; // essa a carga corrige
    for (const c of e.codFors.map(chaveFornecedor)) if (donoDoFornecedor.has(c)) problemas.push(`fornecedor ${c} ja esta ligado a outra pessoa no cadastro`);
  }
  if (problemas.length) return NextResponse.json({ error: "Carga recusada: dados inconsistentes", problemas: problemas.slice(0, 30), total: problemas.length }, { status: 422 });

  await prisma.$transaction(
    validos.map((d) => {
      const dados = { nome: d.nome, razaoSocial: d.razaoSocial, codFors: d.codFors, ativo: d.ativo, atualizadoPor: null };
      return prisma.pjPessoa.upsert({ where: { chave: d.chave }, create: { chave: d.chave, ...dados, criadoPor: null }, update: dados });
    }),
  );
  await logAudit({ action: "pj.pessoas.carga", entityType: "PjPessoa", metadata: { pessoas: validos.length } });
  return NextResponse.json({ ok: true, gravadas: validos.length });
}

export async function GET(req: Request) {
  if (!chaveValida(req)) return NextResponse.json({ error: "Nao autorizado" }, { status: 401 });
  const [pessoas, linhas] = await Promise.all([
    prisma.pjPessoa.findMany({ select: { chave: true, codFors: true, ativo: true } }),
    prisma.pjCustoMes.findMany({ select: { pessoa: true } }),
  ]);
  const ligadas = new Set(pessoas.filter((p) => p.ativo && p.codFors.length > 0).map((p) => p.chave));
  const pessoasDosLancamentos = new Set(linhas.map((l) => chavePessoa(l.pessoa)));
  const mescla = await ajustesDeNotasPj(prisma);
  const porMes = new Map<string, { pagamento: number; competencia: number }>();
  for (const a of mescla.ajustes) {
    const m = porMes.get(a.mes) ?? { pagamento: 0, competencia: 0 };
    m[a.base] += a.valor;
    porMes.set(a.mes, m);
  }
  return NextResponse.json({
    pessoas: pessoas.length,
    ativas: pessoas.filter((p) => p.ativo).length,
    ligadasAFornecedor: ligadas.size,
    pessoasDosLancamentos: pessoasDosLancamentos.size,
    pessoasDosLancamentosSemLigacao: Array.from(pessoasDosLancamentos).filter((k) => !ligadas.has(k)).length,
    fornecedoresLigados: mescla.fornecedoresLigados,
    notasLidasDoSenior: mescla.notasLidas,
    notasQueSaemDeCustosPorMes: Array.from(porMes.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([mes, v]) => ({ mes, pagamento: Math.round(v.pagamento * 100) / 100, competencia: Math.round(v.competencia * 100) / 100 })),
  });
}
