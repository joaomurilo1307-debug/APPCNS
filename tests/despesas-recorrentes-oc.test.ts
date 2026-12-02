// Despesas recorrentes, Fase 3 (02/12/2026): OC do mes pela porta GravarOrdensCompra_8. Senior simulado; banco: so' a base
// local de homologacao. Cobre envelope (ordem do XSD, ponto decimal, rateio em 2 niveis), sucesso com anexos no dossie,
// recusa do Senior (libera o mes), resposta perdida (fica reservado, "conferir" resolve) e bloqueios.
import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import { prisma } from "../src/lib/prisma";
import { lerRespostaOc, montarEnvelopeOc, rateioEmDoisNiveis, type OcServico } from "../src/lib/senior/gravarOrdemCompra";
import { conferirOcDoMes, criarOcDoMes, marcaDaOc, type DepsOc } from "../src/lib/financeiro/ocRecorrentes";
import { enviarDocumento } from "../src/lib/financeiro/documentosRecorrentes";

const url = new URL(process.env.DATABASE_URL ?? "");
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && url.pathname === "/consominas_gestao_itau_homologacao", "Testes permitidos somente na base local exclusiva de homologacao.");

test("rateio em 2 niveis: % da conta no item e % do CC dentro da conta", () => {
  const r = rateioEmDoisNiveis([
    { codCcu: "1", ctaFin: "65", numPrj: "1", codFpj: "1", valor: 30 },
    { codCcu: "2", ctaFin: "65", numPrj: "1", codFpj: "1", valor: 10 },
    { codCcu: "3", ctaFin: "99", numPrj: "1", codFpj: "1", valor: 60 },
  ], 100);
  assert.deepEqual(r.map((x) => [x.perCta, x.perRat, x.vlrCta]), [[40, 75, 40], [40, 25, 40], [60, 100, 60]]);
});

const base: OcServico = {
  codEmp: 1, codFil: 1, codFor: 7597, codCpg: "030", codFpg: 18, ideExt: 710000001, emissao: "2026-12-02", vencimento: "2026-12-10", valor: 712.35,
  obs: "DESPESA RECORRENTE ENERGIA 12/2026 & CIA [APPCNS-DR 710000001]", codSer: "945", tnsSer: "90402", uniMed: "UN", complemento: "ENERGIA 12/2026",
  rateio: rateioEmDoisNiveis([{ codCcu: "240", ctaFin: "65", numPrj: "1", codFpj: "1", valor: 712.35 }], 712.35),
  camposUsuario: [{ campo: "USU_DATVECT", valor: "10/12/2026" }],
};

test("envelope: ordem do XSD, ponto decimal, parcela unica, escape e recusas", () => {
  const x = montarEnvelopeOc(base, "N8N", "u", "s");
  const ordem = ["camposUsuarioDadosGerais", "<codCpg>", "<codEmp>", "<codFil>", "<codFor>", "<codFpg>", "<datEmi>", "<fechaOC>2", "<ideExt>", "<obsOcp>", "<parcelas>", "<servicos>", "<temPar>S", "<tipoProcessamento>1</tipoProcessamento></dadosGerais>", "<identificadorSistema>N8N"];
  let pos = -1;
  for (const t of ordem) { const p = x.indexOf(t, pos + 1); assert.ok(p > pos, `fora de ordem: ${t}`); pos = p; }
  assert.match(x, /<preUni>712\.35<\/preUni>/);
  assert.match(x, /<vctPar>10\/12\/2026<\/vctPar><vlrPar>712\.35<\/vlrPar>/);
  assert.match(x, /<rateiosServico><codCcu>240<\/codCcu><codFpj>1<\/codFpj><ctaFin>65<\/ctaFin><numPrj>1<\/numPrj><perCta>100\.0000<\/perCta><perRat>100\.0000<\/perRat>/);
  assert.match(x, /<cmpUsu>USU_DATVECT<\/cmpUsu><vlrUsu>10\/12\/2026<\/vlrUsu>/);
  assert.match(x, /&amp; CIA/);
  assert.throws(() => montarEnvelopeOc({ ...base, ideExt: 1_000_000_000 }, "N8N", "u", "s"), /9 dígitos/);
  assert.throws(() => montarEnvelopeOc({ ...base, valor: 700 }, "N8N", "u", "s"), /rateio precisa somar/);
  assert.deepEqual(lerRespostaOc("<x><numOcp>17100</numOcp><retorno>OK</retorno></x>").numOcp, "17100");
  assert.equal(lerRespostaOc("<x><numOcp>0</numOcp><retorno>Sigla de sistema desconhecida</retorno></x>").numOcp, null);
  assert.match(lerRespostaOc("<S:Fault><faultstring>ORA-01438</faultstring></S:Fault>").erroExecucao, /ORA-01438/);
});

// ---------- com banco ----------

const P = "TSTOC";
const HOJE = "2026-12-02";
async function limpar() {
  const ciclos = await prisma.despesaRecorrenteCiclo.findMany({ where: { despesa: { serie: { startsWith: P } } }, select: { ocNumero: true } });
  const ocs = ciclos.map((c) => c.ocNumero).filter((n): n is string => !!n);
  const dossies = await prisma.dossieOC.findMany({ where: { numOcp: { in: ocs } }, select: { id: true } });
  await prisma.dossieAnexo.deleteMany({ where: { dossieId: { in: dossies.map((d) => d.id) } } });
  await prisma.dossieOC.deleteMany({ where: { numOcp: { in: ocs } } });
  await prisma.despesaRecorrente.deleteMany({ where: { serie: { startsWith: P } } });
}
async function mesComDocumento(extra: Record<string, unknown> = {}) {
  const d = await prisma.despesaRecorrente.create({
    data: {
      descricao: "Energia teste", codFil: "1", codFor: "990901", serie: `${P}${Math.floor(Math.random() * 1e4)}`, valorEstimado: 700, regraTipo: "DIA", regraNum: 10, mesInicio: "2026-12",
      rateio: JSON.stringify([{ codCcu: "240", ctaFin: "65", numPrj: "1", codFpj: "1", perc: 100 }]), codSer: "945", tnsSer: "90402", uniMed: "UN", codCpg: "030", codFpg: "18", ...extra,
    },
  });
  const c = await prisma.despesaRecorrenteCiclo.create({ data: { despesaId: d.id, competencia: "2026-12", status: "PREVISTA", prvNumTit: "X", prvVencimento: new Date("2026-12-10T00:00:00Z"), prvValor: 700, prvOrigem: "GERADA" } });
  const pdf = await PDFDocument.create(); pdf.addPage();
  await enviarDocumento(c.id, [{ nome: "fatura.pdf", bytes: await pdf.save() }], { numero: "451891561", valor: 712.35 }, { nome: "Ana" });
  return { d, c };
}
function senior(modo: "ok" | "recusa" | "perdida") {
  const enviados: OcServico[] = [];
  let criada: { ideExt: number; num: string } | null = null;
  const deps: DepsOc = {
    gravar: async (oc) => {
      enviados.push(oc);
      if (modo === "recusa") return { numOcp: null, mensagem: "Sigla de sistema desconhecida", erroExecucao: "" };
      criada = { ideExt: oc.ideExt, num: "17100" };
      if (modo === "perdida") throw new Error("timeout");
      return { numOcp: "17100", mensagem: "OK", erroExecucao: "" };
    },
    acharOc: async (_f, ide) => {
      if (modo === "perdida" && enviados.length === 1 && !(deps as any).recuperado) throw new Error("Senior fora");
      return criada && criada.ideExt === ide ? criada.num : null;
    },
    anexar: async (numOcp, cicloId, u) => (await import("../src/lib/financeiro/ocRecorrentes")).anexarNaOc(numOcp, cicloId, u),
  };
  return { deps, enviados };
}

test("criar OC: vai com o valor do documento, marca na observacao, arquivo no dossie; segunda vez recusa", async () => {
  await limpar();
  const { c } = await mesComDocumento();
  const { deps, enviados } = senior("ok");
  // anexarNaOc precisa da filial: sem AprovacaoSenior, o dossie vazio le a E420OCP -- aqui criamos a aprovacao local
  await prisma.aprovacaoSenior.upsert({ where: { numOcp: "17100" }, update: {}, create: { numOcp: "17100", codFil: "1", dataEmissao: new Date(), fornecedorCodigo: "990901", valor: 712.35, numApr: "1", situacaoAtual: "ANA" } });
  const r = await criarOcDoMes(c.id, { valor: 712.35, vencimento: "2026-12-10" }, HOJE, { nome: "Ana" }, deps);
  assert.equal(r.ok, true, r.mensagem + r.avisos.join());
  assert.equal(r.numOcp, "17100");
  assert.equal(enviados[0].valor, 712.35);
  assert.ok(enviados[0].obs.includes(marcaDaOc(enviados[0].ideExt)));
  assert.ok(enviados[0].ideExt > 710_000_000 && enviados[0].ideExt < 1_000_000_000);
  assert.deepEqual(enviados[0].camposUsuario, [{ campo: "USU_DATVECT", valor: "10/12/2026" }, { campo: "USU_NUMNFC", valor: "451891561" }]);
  const lido = await prisma.despesaRecorrenteCiclo.findUniqueOrThrow({ where: { id: c.id } });
  assert.equal(lido.status, "OC_CRIADA");
  const dossie = await prisma.dossieOC.findFirstOrThrow({ where: { numOcp: "17100" }, include: { anexos: true } });
  assert.deepEqual(dossie.anexos.map((a) => a.nome), ["fatura.pdf"]);
  await assert.rejects(criarOcDoMes(c.id, { valor: 712.35, vencimento: "2026-12-10" }, HOJE, { nome: "Ana" }, deps), /já tem a OC 17100/);
  await prisma.aprovacaoSenior.delete({ where: { numOcp: "17100" } });
  await limpar();
});

test("falhas: recusa libera o mes; resposta perdida fica reservada e 'conferir' confirma; bloqueios de cadastro e data", async () => {
  await limpar();
  const { c } = await mesComDocumento();
  const recusa = await criarOcDoMes(c.id, { valor: 712.35, vencimento: "2026-12-10" }, HOJE, { nome: "Ana" }, senior("recusa").deps);
  assert.equal(recusa.ok, false);
  assert.match(recusa.mensagem, /Sigla de sistema desconhecida/);
  let lido = await prisma.despesaRecorrenteCiclo.findUniqueOrThrow({ where: { id: c.id } });
  assert.equal(lido.status, "DOC_RECEBIDO");
  assert.equal(lido.ocIdeExt, null);

  const s = senior("perdida");
  const perdida = await criarOcDoMes(c.id, { valor: 712.35, vencimento: "2026-12-10" }, HOJE, { nome: "Ana" }, { ...s.deps, anexar: async () => [] });
  assert.match(perdida.mensagem, /Sem confirmação/);
  lido = await prisma.despesaRecorrenteCiclo.findUniqueOrThrow({ where: { id: c.id } });
  assert.equal(lido.status, "OC_GERANDO");
  await assert.rejects(criarOcDoMes(c.id, { valor: 712.35, vencimento: "2026-12-10" }, HOJE, { nome: "Ana" }, s.deps), /Conferir no Senior/);
  (s.deps as any).recuperado = true;
  const conf = await conferirOcDoMes(c.id, { nome: "Ana" }, { ...s.deps, anexar: async () => [] });
  assert.equal(conf.numOcp, "17100");
  assert.equal(s.enviados.length, 1); // nao gravou de novo

  const sem = await mesComDocumento({ codSer: null, codCpg: null });
  await assert.rejects(criarOcDoMes(sem.c.id, { valor: 10, vencimento: "2026-12-10" }, HOJE, { nome: "Ana" }, senior("ok").deps), /serviço, condição de pagamento/);
  const ok = await mesComDocumento();
  await assert.rejects(criarOcDoMes(ok.c.id, { valor: 10, vencimento: "2026-11-30" }, HOJE, { nome: "Ana" }, senior("ok").deps), /passado/);
  await assert.rejects(criarOcDoMes(ok.c.id, { valor: 0, vencimento: "2026-12-10" }, HOJE, { nome: "Ana" }, senior("ok").deps), /Valor da OC inválido/);
  const semDoc = await prisma.despesaRecorrenteCiclo.create({ data: { despesaId: ok.d.id, competencia: "2027-01", status: "PREVISTA" } });
  await assert.rejects(criarOcDoMes(semDoc.id, { valor: 10, vencimento: "2027-01-10" }, HOJE, { nome: "Ana" }, senior("ok").deps), /Receba o documento/);
  await limpar();
});

test.after(() => prisma.$disconnect());
