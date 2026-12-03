import { test } from "node:test";
import assert from "node:assert/strict";
import { criarIndiceDossies } from "../src/lib/dossieTitulo";

const d = (id: string, codFor: string | null, titulos: string[]) => ({ id, numOcp: id, codFor, titulos, status: "PUBLICADO", motivo: null, arquivoPath: "x", geradoEm: new Date() });
const idx = criarIndiceDossies([d("1", "100", ["1234"]), d("2", null, ["9999"])]);

test("mesmo fornecedor acha", () => assert.equal(idx.dossieDoTitulo({ numTit: "1234", codFor: "100" })?.id, "1"));
test("outro fornecedor com mesmo numTit NÃO acha", () => assert.equal(idx.dossieDoTitulo({ numTit: "1234", codFor: "200" }), null));
test("dossiê sem fornecedor ainda casa", () => assert.equal(idx.dossieDoTitulo({ numTit: "9999", codFor: "200" })?.id, "2"));
