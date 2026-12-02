// Despesas recorrentes, Fase 2 (02/12/2026): documento do mes (Senior/eDocs/upload) e aviso de documento nao recebido.
// Senior, eDocs e e-mail simulados; banco: so' a base local de homologacao.
import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import { prisma } from "../src/lib/prisma";
import {
  candidatosDoMes, enviarDocumento, escolherDocumento, desvincularDocumento, juntarFontes, precisaAvisar, removerArquivo, verificarDocumentos,
  type Documento, type Fontes,
} from "../src/lib/financeiro/documentosRecorrentes";
import { docNormalizado } from "../src/lib/financeiro/despesasRecorrentes";
import { devoVerificar } from "../src/lib/financeiro/agendadorRecorrentes";

const url = new URL(process.env.DATABASE_URL ?? "");
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && url.pathname === "/consominas_gestao_itau_homologacao", "Testes permitidos somente na base local exclusiva de homologacao.");

const HOJE = "2026-12-02";
const doc = (chave: string, emissao: string, fonte: Documento["fonte"] = "SENIOR", numero = chave): Documento => ({ fonte, chave, numero, valor: 100, emissao, descricao: `NF ${numero}` });

test("puras: janela do mes, documento ja usado, mesma NF nas duas fontes, aviso, agendador e CNPJ", () => {
  const l = candidatosDoMes("2026-12-10", [doc("a", "2026-10-25"), doc("b", "2026-10-26"), doc("c", "2026-12-20"), doc("d", "2026-12-21"), doc("e", "2026-11-20")], new Set(["e"]));
  assert.deepEqual(l.map((d) => d.chave), ["c", "b"]); // 45 dias antes (26/10) ate 10 depois (20/12); "e" ja esta em outro mes
  assert.deepEqual(juntarFontes([doc("s1", "2026-11-01", "SENIOR", "000123")], [doc("k1", "2026-11-01", "EDOCS", "123"), doc("k2", "2026-11-01", "EDOCS", "124")]).map((d) => d.chave), ["s1", "k2"]);
  const venc = new Date("2026-12-07T00:00:00Z");
  assert.equal(precisaAvisar({ docFonte: null, alertaEnviadoEm: null, prvVencimento: venc }, 5, HOJE), true);
  assert.equal(precisaAvisar({ docFonte: null, alertaEnviadoEm: null, prvVencimento: venc }, 4, HOJE), false);
  assert.equal(precisaAvisar({ docFonte: "UPLOAD", alertaEnviadoEm: null, prvVencimento: venc }, 5, HOJE), false);
  assert.equal(precisaAvisar({ docFonte: null, alertaEnviadoEm: new Date(), prvVencimento: venc }, 5, HOJE), false);
  assert.equal(devoVerificar(3, 9, HOJE, ""), true);
  assert.equal(devoVerificar(3, 7, HOJE, ""), false);
  assert.equal(devoVerificar(6, 9, HOJE, ""), false);
  assert.equal(devoVerificar(3, 9, HOJE, HOJE), false);
  assert.equal(docNormalizado("1715573000164"), "01715573000164");
  assert.equal(docNormalizado("52998224725"), "52998224725");
  assert.equal(docNormalizado(""), "");
});

// ---------- com banco ----------

const P = "TSTDOC";
async function limpar() {
  await prisma.despesaRecorrente.deleteMany({ where: { serie: { startsWith: P } } });
}
async function despesa(serie: string, codFor: string, extra: Record<string, unknown> = {}) {
  return prisma.despesaRecorrente.create({
    data: {
      descricao: `Teste ${serie}`, codFil: "1", codFor, serie: `${P}${serie}`, valorEstimado: 100, regraTipo: "DIA", regraNum: 7, mesInicio: "2026-12",
      rateio: "[]", diasAvisoNf: 5, ...extra,
    },
  });
}
const ciclo = (despesaId: string, venc = "2026-12-07") =>
  prisma.despesaRecorrenteCiclo.create({ data: { despesaId, competencia: venc.slice(0, 7), status: "PREVISTA", prvNumTit: "X", prvVencimento: new Date(`${venc}T00:00:00Z`), prvValor: 100, prvOrigem: "GERADA" } });

function fontes(senior: Record<string, Documento[]>, opcoes: { edocs?: Record<string, Documento[]>; edocsErro?: string; emailOk?: boolean } = {}) {
  const emails: { para: string; texto: string }[] = [];
  const f: Fontes = {
    senior: async () => new Map(Object.entries(senior)),
    edocs: async () => (opcoes.edocsErro ? { porCnpj: null, erro: opcoes.edocsErro } : { porCnpj: new Map(Object.entries(opcoes.edocs ?? {})), erro: null }),
    avisar: async (para, _a, texto) => { emails.push({ para, texto }); return opcoes.emailOk ?? true; },
  };
  return { f, emails };
}

test("verificar: um candidato vincula sozinho; NF que serve a duas despesas nao; varios = escolher; aviso uma vez so'", async () => {
  await limpar();
  const a = await despesa("A", "990801", { responsavelEmail: "resp@teste.local" });
  const b1 = await despesa("B1", "990802"); // mesmo fornecedor que B2: a NF unica nao pode ir sozinha para um deles
  const b2 = await despesa("B2", "990802");
  const c = await despesa("C", "990803", { responsavelEmail: "resp@teste.local" });
  const d = await despesa("D", "990804", { responsavelEmail: "resp@teste.local", cnpj: "1715573000164" });
  const [ca, cb1, cb2, cc, cd] = await Promise.all([ciclo(a.id), ciclo(b1.id), ciclo(b2.id), ciclo(c.id), ciclo(d.id)]);
  const { f, emails } = fontes(
    { "990801": [doc("990801|1|U", "2026-11-20")], "990802": [doc("990802|9|U", "2026-11-20")], "990803": [doc("990803|1|U", "2026-11-18"), doc("990803|2|U", "2026-11-25")] },
    { edocs: { "01715573000164": [doc("1".repeat(44), "2026-11-28", "EDOCS", "555")] } }
  );
  const r = await verificarDocumentos(HOJE, f);
  assert.equal(r.vinculados, 2); // A (Senior) e D (eDocs, CNPJ sem o zero a esquerda no cadastro)
  const lido = async (id: string) => prisma.despesaRecorrenteCiclo.findUniqueOrThrow({ where: { id } });
  assert.equal((await lido(ca.id)).docFonte, "SENIOR");
  assert.equal((await lido(cd.id)).docFonte, "EDOCS");
  assert.equal((await lido(cb1.id)).docFonte, null);
  assert.equal(JSON.parse((await lido(cb2.id)).candidatos!).length, 1);
  assert.equal(JSON.parse((await lido(cc.id)).candidatos!).length, 2);
  // aviso: C (venc 07/12, 5 dias) para o responsavel; B1/B2 sem responsavel ficam registrados
  assert.equal(emails.length, 1);
  assert.match(emails[0].texto, /Teste C /);
  assert.equal(r.semAviso.length, 2);
  assert.ok((await lido(cc.id)).alertaEnviadoEm);
  assert.match((await lido(cb1.id)).alertaErro!, /Sem responsável/);
  const r2 = await verificarDocumentos(HOJE, f);
  assert.equal(r2.vinculados, 0);
  assert.equal(emails.length, 1); // nao repete o aviso

  // escolha manual: so' entre os candidatos; documento nao pode ir para dois meses
  await assert.rejects(escolherDocumento(cc.id, "990803|9|U", { nome: "Ana" }), /não está entre os candidatos/);
  await escolherDocumento(cc.id, "990803|2|U", { nome: "Ana" });
  assert.equal((await lido(cc.id)).docVinculadoPor, "Ana");
  await escolherDocumento(cb1.id, "990802|9|U", { nome: "Ana" });
  await assert.rejects(escolherDocumento(cb2.id, "990802|9|U", { nome: "Ana" }), /já está em outro mês/);
  await desvincularDocumento(cc.id);
  assert.equal((await lido(cc.id)).status, "PREVISTA");
  await limpar();
});

test("fornecedor generico (DIVERSOS): NF do fornecedor nao vira documento da despesa; varios responsaveis = um aviso", async () => {
  await limpar();
  const g = await despesa("G", "126400", { fornecedorNome: "FORNECEDORES DIVERSOS", responsavelEmail: "a@teste.local; b@teste.local" });
  const cg = await ciclo(g.id);
  const { f, emails } = fontes({ "126400": [doc("126400|1|U", "2026-11-20")] });
  const r = await verificarDocumentos(HOJE, f);
  assert.equal(r.vinculados, 0);
  const c = await prisma.despesaRecorrenteCiclo.findUniqueOrThrow({ where: { id: cg.id } });
  assert.equal(c.docFonte, null);
  assert.equal(c.candidatos, null);
  assert.equal(emails.length, 1);
  assert.equal(emails[0].para, "a@teste.local; b@teste.local");
  await limpar();
});

test("falhas: eDocs fora do ar nao impede a busca; e-mail recusado nao marca o aviso como enviado", async () => {
  await limpar();
  const a = await despesa("E", "990805", { responsavelEmail: "resp@teste.local", cnpj: "12345678000199" });
  const ca = await ciclo(a.id);
  const { f } = fontes({}, { edocsErro: "Login no Senior X recusado", emailOk: false });
  const r = await verificarDocumentos(HOJE, f);
  assert.match(r.avisos.join(" "), /eDocs não consultado/);
  assert.match(r.avisos.join(" "), /Não foi possível enviar o aviso/);
  const c = await prisma.despesaRecorrenteCiclo.findUniqueOrThrow({ where: { id: ca.id } });
  assert.equal(c.alertaEnviadoEm, null);
  assert.match(c.alertaErro!, /não foi enviado/);
  await limpar();
});

test("upload: PDF vira o documento do mes; arquivo que nao e' PDF/imagem e' recusado; remover o ultimo volta a 'sem documento'", async () => {
  await limpar();
  const a = await despesa("F", "990806");
  const ca = await ciclo(a.id);
  const pdf = await PDFDocument.create();
  pdf.addPage();
  const bytes = await pdf.save();
  const res = await enviarDocumento(ca.id, [{ nome: "fatura.pdf", bytes }, { nome: "virus.exe", bytes: new TextEncoder().encode("MZ nada") }], { numero: "123", valor: 99.9, emissao: "2026-11-30" }, { nome: "Ana" });
  assert.deepEqual(res.map((x) => x.ok), [true, false]);
  assert.match(res[1].erro!, /PDF, JPG ou PNG/);
  let c = await prisma.despesaRecorrenteCiclo.findUniqueOrThrow({ where: { id: ca.id }, include: { anexos: true } });
  assert.equal(c.status, "DOC_RECEBIDO");
  assert.equal(c.docFonte, "UPLOAD");
  assert.equal(c.docValor, 99.9);
  assert.equal(c.anexos.length, 1);
  await assert.rejects(enviarDocumento(ca.id, [{ nome: "x.pdf", bytes }], { valor: -1 }, { nome: "Ana" }), /Valor do documento inválido/);
  await removerArquivo(ca.id, c.anexos[0].id);
  c = await prisma.despesaRecorrenteCiclo.findUniqueOrThrow({ where: { id: ca.id }, include: { anexos: true } });
  assert.equal(c.status, "PREVISTA");
  assert.equal(c.anexos.length, 0);
  await limpar();
});

test.after(() => prisma.$disconnect());
