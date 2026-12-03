import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { chaveDoTitulo, montarCapaSemOc } from "../src/lib/dossie/semOc";
import { criarIndiceDossies } from "../src/lib/dossieTitulo";

const t = { numTit: "1234", codFil: "1", codFor: "100", fornecedorNome: "Fornecedor Ação Ltda" };

test("capa é um PDF de 1 página (acentos não quebram)", async () => {
  assert.equal((await PDFDocument.load(await montarCapaSemOc(t))).getPageCount(), 1);
});
test("capa sem nome de fornecedor também gera", async () => {
  assert.equal((await PDFDocument.load(await montarCapaSemOc({ ...t, fornecedorNome: null }))).getPageCount(), 1);
});
test("o dossiê sem OC é achado pelo título do mesmo fornecedor e não pelo de outro", () => {
  const idx = criarIndiceDossies([{ id: "d", numOcp: null, codFor: t.codFor, titulos: [t.numTit], status: "SEM_OC", motivo: null, arquivoPath: "x", geradoEm: new Date() }]);
  assert.equal(idx.dossieDoTitulo({ numTit: "1234", codFor: "100" })?.id, "d");
  assert.equal(idx.dossieDoTitulo({ numTit: "1234", codFor: "200" }), null);
  assert.equal(chaveDoTitulo(t), "TIT|1|100|1234");
});
