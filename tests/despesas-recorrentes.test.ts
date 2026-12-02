// Despesas recorrentes (02/12/2026): calendario, validacao do cadastro, sugestoes a partir das PRV do Senior e geracao
// das PRV (adocao, criacao, falha do Senior, resposta perdida, mes ja vencido). Senior sempre simulado; banco: so' a base
// local de homologacao.
import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../src/lib/prisma";
import {
  competenciasDevidas, emailsDe, gerarPrevisoes, montarSugestoes, numTitPrv, prvsDaDespesa, rateioDoTitulo, regraDe, validarCadastro, vencimentoDe,
  type Dependencias, type PrvSenior,
} from "../src/lib/financeiro/despesasRecorrentes";

const url = new URL(process.env.DATABASE_URL ?? "");
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && url.pathname === "/consominas_gestao_itau_homologacao", "Testes permitidos somente na base local exclusiva de homologacao.");

test("vencimento: dia fixo, dia alem do fim do mes e n-esimo dia util", () => {
  assert.equal(vencimentoDe("2027-02", { tipo: "DIA", num: 10 }), "2027-02-10");
  assert.equal(vencimentoDe("2027-02", { tipo: "DIA", num: 31 }), "2027-02-28");
  assert.equal(vencimentoDe("2028-02", { tipo: "DIA", num: 30 }), "2028-02-29");
  // jan/2027 comeca numa sexta: 1o util = 01, 2o = 04 (segunda), 5o = 07
  assert.equal(vencimentoDe("2027-01", { tipo: "UTIL", num: 1 }), "2027-01-01");
  assert.equal(vencimentoDe("2027-01", { tipo: "UTIL", num: 2 }), "2027-01-04");
  assert.equal(vencimentoDe("2027-01", { tipo: "UTIL", num: 5 }), "2027-01-07");
  assert.equal(vencimentoDe("2027-01", { tipo: "UTIL", num: 23 }), "2027-01-29"); // so' 21 uteis: ultimo util
});

test("competencias: mensal, trimestral e anual a partir do inicio", () => {
  assert.deepEqual(competenciasDevidas("2026-11", 1, "2026-12", "2027-02"), ["2026-12", "2027-01", "2027-02"]);
  assert.deepEqual(competenciasDevidas("2026-11", 3, "2026-12", "2027-08"), ["2027-02", "2027-05", "2027-08"]);
  assert.deepEqual(competenciasDevidas("2026-03", 12, "2026-12", "2027-11"), ["2027-03"]);
  assert.deepEqual(competenciasDevidas("2027-06", 1, "2026-12", "2027-07"), ["2027-06", "2027-07"]);
  assert.equal(numTitPrv("CEMIG", "2027-01"), "CEMIG202701");
});

test("regra do vencimento deduzida das datas", () => {
  assert.deepEqual(regraDe(["2027-01-10", "2027-02-10", "2027-03-10"]), { tipo: "DIA", num: 10 });
  assert.deepEqual(regraDe(["2027-01-07", "2027-02-05", "2027-03-05"]), { tipo: "UTIL", num: 5 });
  assert.deepEqual(regraDe(["2027-01-12", "2027-02-15", "2027-03-15"]), { tipo: "DIA", num: 15 });
});

const valido = {
  descricao: "Energia sede", codFil: "1", codFor: "1234", serie: "cemig", valorEstimado: 700, regraTipo: "DIA", regraNum: 10,
  periodicidade: 1, mesInicio: "2026-12", diasAvisoNf: 5, rateio: [{ codCcu: "240", ctaFin: "65", numPrj: "1", codFpj: "1", perc: 100 }],
};

test("cadastro: aceita o valido e recusa serie, rateio e e-mail errados", () => {
  const ok = validarCadastro(valido);
  assert.ok(ok.ok && ok.dados.serie === "CEMIG");
  assert.equal(validarCadastro({ ...valido, serie: "CEMIG_SEDE" }).ok, false);
  assert.equal(validarCadastro({ ...valido, serie: "MUITOLONGA1" }).ok, false);
  assert.equal(validarCadastro({ ...valido, rateio: [] }).ok, false);
  assert.equal(validarCadastro({ ...valido, rateio: [{ ...valido.rateio[0], perc: 60 }] }).ok, false);
  assert.equal(validarCadastro({ ...valido, rateio: [{ ...valido.rateio[0], ctaFin: "" }] }).ok, false);
  assert.equal(validarCadastro({ ...valido, responsavelEmail: "sem-arroba" }).ok, false);
  assert.equal(validarCadastro({ ...valido, regraTipo: "UTIL", regraNum: 25 }).ok, false);
  assert.equal(validarCadastro(null).ok, false);
});

test("responsaveis: varios e-mails separados por ; ou , viram uma lista limpa; invalido ou excesso recusa", () => {
  const v = validarCadastro({ ...valido, responsavelEmail: "Ana@x.com; bia@x.com, ana@x.com  cris@x.com" });
  assert.ok(v.ok && v.dados.responsavelEmail === "ana@x.com; bia@x.com; cris@x.com");
  assert.deepEqual(emailsDe(""), []);
  assert.equal(emailsDe("ana@x.com; sem-arroba"), null);
  assert.equal(emailsDe("a@x.com;b@x.com;c@x.com;d@x.com;e@x.com;f@x.com"), null);
  assert.equal(validarCadastro({ ...valido, responsavelEmail: "a@x.com; ruim" }).ok, false);
  const sem = validarCadastro({ ...valido });
  assert.ok(sem.ok && sem.dados.responsavelEmail === null);
});

test("rateio do titulo soma o valor exato", () => {
  const l = rateioDoTitulo([{ codCcu: "1", ctaFin: "2", numPrj: "1", codFpj: "1", perc: 33.33 }, { codCcu: "3", ctaFin: "2", numPrj: "1", codFpj: "1", perc: 66.67 }], 100);
  assert.equal(l.length, 2);
  assert.equal(Math.round(l.reduce((s, x) => s + x.valor, 0) * 100) / 100, 100);
});

test("sugestoes: agrupa por fornecedor + serie, ignora PRV avulsa e traz o rateio da ultima", () => {
  const prv: PrvSenior[] = [
    { codFil: "1", codFor: "10", numTit: "CEMIG_01", valor: 700, vencimento: "2026-12-10" },
    { codFil: "1", codFor: "10", numTit: "CEMIG_02", valor: 750, vencimento: "2027-01-10" },
    { codFil: "1", codFor: "10", numTit: "AVULSA 1", valor: 50, vencimento: "2027-01-03" },
    { codFil: "1", codFor: "20", numTit: "ALUGUEL SEDE 07", valor: 9000, vencimento: "2026-12-05" },
    { codFil: "1", codFor: "20", numTit: "ALUGUEL SEDE 08", valor: 9000, vencimento: "2026-12-20" },
  ];
  const rat = [{ codFor: "10", numTit: "CEMIG_02", codCcu: "240", ctaFin: "65", numPrj: "1", codFpj: "1", perc: 100 }];
  const s = montarSugestoes(prv, rat, new Map([["10", { nome: "CEMIG", cnpj: "17155730000164" }]]));
  assert.equal(s.length, 2);
  const cemig = s.find((x) => x.codFor === "10")!;
  assert.equal(cemig.serieSenior, "CEMIG");
  assert.equal(cemig.valorEstimado, 750);
  assert.deepEqual(cemig.rateio, [{ codCcu: "240", ctaFin: "65", numPrj: "1", codFpj: "1", perc: 100 }]);
  const aluguel = s.find((x) => x.codFor === "20")!;
  assert.equal(aluguel.serie, "ALUGUELSE");
  assert.equal(aluguel.variosNoMes, true);
  assert.deepEqual(prvsDaDespesa({ serie: "CEMIG", serieSenior: "CEMIG" }, [...prv, { codFil: "1", codFor: "10", numTit: "CEMIG202703", valor: 1, vencimento: "2027-03-10" }]).map((p) => p.numTit), ["CEMIG_01", "CEMIG_02", "CEMIG202703"]);
});

// ---------- geracao com banco local + Senior simulado ----------

const FOR = "990777";
async function limpar() {
  await prisma.despesaRecorrente.deleteMany({ where: { codFor: FOR } });
  await prisma.auditLog.deleteMany({ where: { action: "DESPESA_RECORRENTE_PRV_CRIADA", metadata: { contains: "TSTPRV" } } });
}
async function nova(extra: Record<string, unknown> = {}) {
  const v = validarCadastro({ ...valido, codFor: FOR, serie: "TSTPRV", serieSenior: "TESTE", ...extra });
  assert.ok(v.ok);
  return prisma.despesaRecorrente.create({ data: { ...v.dados, rateio: JSON.stringify(v.dados.rateio) } });
}
function seniorFalso(existentes: PrvSenior[], modo: "ok" | "recusa" | "sem_resposta" = "ok") {
  const gravados: string[] = [];
  const deps: Dependencias = {
    lerPrv: async () => existentes,
    gravar: async (_d, _c, numTit) => {
      if (modo === "sem_resposta") throw new Error("timeout");
      if (modo === "ok") gravados.push(numTit);
      return { ok: modo === "ok", mensagem: modo === "ok" ? "Ok" : "Rateio obrigatório", erroExecucao: "" };
    },
    existe: async (_f, numTit) => {
      if (modo === "sem_resposta") throw new Error("Senior fora");
      return gravados.includes(numTit);
    },
  };
  return { deps, gravados };
}

test("gerar: adota PRV existente, cria o que falta, nao duplica no segundo clique e pula mes vencido", async () => {
  await limpar();
  const d = await nova();
  const existentes: PrvSenior[] = [{ codFil: "1", codFor: FOR, numTit: "TESTE_01", valor: 680, vencimento: "2026-12-10" }];
  const { deps, gravados } = seniorFalso(existentes);
  const r = await gerarPrevisoes(d.id, "2026-12", "2027-03", "2026-12-02", null, deps);
  assert.equal(r.adotadas, 1);
  assert.deepEqual(r.criadas, ["TSTPRV202701", "TSTPRV202702", "TSTPRV202703"]);
  assert.deepEqual(r.erros, []);
  const ciclos = await prisma.despesaRecorrenteCiclo.findMany({ where: { despesaId: d.id }, orderBy: { competencia: "asc" } });
  assert.deepEqual(ciclos.map((c) => [c.competencia, c.status, c.prvOrigem]), [
    ["2026-12", "PREVISTA", "ADOTADA"], ["2027-01", "PREVISTA", "GERADA"], ["2027-02", "PREVISTA", "GERADA"], ["2027-03", "PREVISTA", "GERADA"],
  ]);
  const de2 = await gerarPrevisoes(d.id, "2026-12", "2027-03", "2026-12-02", null, deps);
  assert.equal(de2.criadas.length + de2.adotadas, 0);
  assert.equal(gravados.length, 3);
  // mes atual sem PRV e vencimento ja passado: nao cria
  await limpar();
  const d2 = await nova({ regraNum: 1 });
  const v = await gerarPrevisoes(d2.id, "2026-12", "2026-12", "2026-12-02", null, seniorFalso([]).deps);
  assert.equal(v.criadas.length, 0);
  assert.match(v.avisos[0], /já passou/);
  await limpar();
});

test("falha: Senior recusa -> libera o mes; sem resposta -> reserva fica marcada e a adocao confirma depois", async () => {
  await limpar();
  const d = await nova();
  const recusa = await gerarPrevisoes(d.id, "2027-01", "2027-01", "2026-12-02", null, seniorFalso([], "recusa").deps);
  assert.match(recusa.erros[0], /não criou a PRV TSTPRV202701 \(Rateio obrigatório\)/);
  assert.equal(await prisma.despesaRecorrenteCiclo.count({ where: { despesaId: d.id } }), 0);

  const perdida = await gerarPrevisoes(d.id, "2027-01", "2027-01", "2026-12-02", null, seniorFalso([], "sem_resposta").deps);
  assert.match(perdida.erros[0], /sem resposta confiável/);
  const c = await prisma.despesaRecorrenteCiclo.findFirstOrThrow({ where: { despesaId: d.id } });
  assert.equal(c.status, "GERANDO");
  // na proxima vez a PRV aparece no Senior: o mes vira PREVISTA sem gravar de novo
  const { deps, gravados } = seniorFalso([{ codFil: "1", codFor: FOR, numTit: "TSTPRV202701", valor: 700, vencimento: "2027-01-10" }]);
  await gerarPrevisoes(d.id, "2027-01", "2027-01", "2026-12-02", null, deps);
  assert.equal((await prisma.despesaRecorrenteCiclo.findFirstOrThrow({ where: { despesaId: d.id } })).status, "PREVISTA");
  assert.equal(gravados.length, 0);

  await assert.rejects(gerarPrevisoes(d.id, "2026-12", "2027-12", "2026-12-02", null, deps), /No máximo 12/);
  await prisma.despesaRecorrente.update({ where: { id: d.id }, data: { ativa: false } });
  await assert.rejects(gerarPrevisoes(d.id, "2027-02", "2027-02", "2026-12-02", null, deps), /desativada/);
  await limpar();
});

test.after(() => prisma.$disconnect());
