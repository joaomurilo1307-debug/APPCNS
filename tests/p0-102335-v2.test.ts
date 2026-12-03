import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import { contasDoP0 } from "../src/lib/p0/montar";

// P0 do CCU 102335 (MRN CT 4337): a v2 so' move a conta "Serviços Geotécnicos / Laboratório" para a conta 84 (Serviços Terceiros PJ), a pedido da Denise
// (02/12/2026). O total do contrato nao pode mudar e nenhuma outra linha pode ser tocada.

type Linha = { tipo: "CUSTO_CONTRATO" | "CUSTO_PESSOAL" | "RECEITA"; codConta: number | null; conta: string; grupoCodigo: string; grupoNome: string; reembolsavel: boolean; competencia: string; valor: number; historico: string | null };
type P0Json = { codccu: string; versao: number; rotulo: string; origem?: string; linhas: Linha[] };

const PASTA = path.join(process.cwd(), "prisma", "data", "p0");
const carregar = (arq: string): P0Json => JSON.parse(fs.readFileSync(path.join(PASTA, arq), "utf-8"));
const GEO = "Serviços Geotécnicos / Laboratório";
const soma = (ls: Linha[], tipo: Linha["tipo"]) => ls.filter((l) => l.tipo === tipo).reduce((s, l) => s + l.valor, 0);

test("102335 v2: e' a versao 2 do mesmo contrato, sem perder nem inventar linha nem valor", () => {
  const v1 = carregar("102335_v1.json");
  const v2 = carregar("102335_v2.json");
  assert.equal(v2.codccu, "102335");
  assert.equal(v2.versao, 2);
  assert.match(v2.rotulo, /revisado/);
  assert.equal(v2.linhas.length, v1.linhas.length);
  assert.ok(Math.abs(soma(v2.linhas, "CUSTO_CONTRATO") - soma(v1.linhas, "CUSTO_CONTRATO")) < 1e-6);
  assert.ok(Math.abs(soma(v2.linhas, "CUSTO_PESSOAL") - soma(v1.linhas, "CUSTO_PESSOAL")) < 1e-6);
  assert.equal(v2.linhas.filter((l) => l.tipo === "RECEITA").length, 0);
});

test("102335 v2: Serviços Geotécnicos / Laboratório passou para a conta 84, 36 meses de R$ 5.685,63 (R$ 204.682,68), com o historico da mudanca", () => {
  const v1 = carregar("102335_v1.json");
  const v2 = carregar("102335_v2.json");
  const antes = v1.linhas.filter((l) => l.conta === GEO);
  assert.equal(antes.length, 36);
  assert.equal(v2.linhas.filter((l) => l.conta === GEO).length, 0);

  const movidas = v2.linhas.filter((l) => l.historico?.includes("P0 v2 (02/12/2026)"));
  assert.equal(movidas.length, 36);
  for (const l of movidas) {
    assert.equal(l.tipo, "CUSTO_CONTRATO");
    assert.equal(l.codConta, 84);
    assert.equal(l.conta, "Serviços Terceiros PJ");
    assert.equal(l.grupoCodigo, "206");
    assert.equal(l.grupoNome, "Pessoal");
    assert.equal(l.reembolsavel, false);
    assert.ok(Math.abs(l.valor - 5685.630909) < 1e-6);
  }
  assert.ok(Math.abs(movidas.reduce((s, l) => s + l.valor, 0) - 204682.68) < 0.05); // o total que a Denise informou (36 x 5.685,63)
  assert.deepEqual(movidas.map((l) => l.competencia).sort(), antes.map((l) => l.competencia).sort()); // os mesmos 36 meses

  // as telas somam as linhas da mesma conta no mes: a conta 84 passa a ter as parcelas lineares de sempre (39.874,57) mais a que veio de Geotecnicos
  const contas = contasDoP0(
    v2.linhas
      .filter((l) => l.tipo === "CUSTO_CONTRATO")
      .map((l) => ({ codConta: l.codConta, conta: l.conta, grupoCodigo: l.grupoCodigo, grupoNome: l.grupoNome, reembolsavel: l.reembolsavel, competencia: new Date(`${l.competencia}-01T00:00:00.000Z`), valor: l.valor }))
  );
  const c84 = contas.filter((c) => c.codigo === 84);
  assert.equal(c84.length, 1);
  assert.equal(c84[0].meses.length, 36);
  assert.ok(c84[0].meses.every((m) => m.valor === 45560.2));
  assert.equal(contas.some((c) => c.contaFinanceira === GEO), false);
  assert.equal(contas.some((c) => c.grupoCodigo === "semplano"), false); // o grupo "Sem correspondência no plano do Senior" deixa de existir neste P0
});

test("102335 v2: todas as outras linhas ficam iguais as da v1, na mesma ordem", () => {
  const v1 = carregar("102335_v1.json");
  const v2 = carregar("102335_v2.json");
  v1.linhas.forEach((a, i) => {
    const b = v2.linhas[i];
    if (a.conta === GEO) {
      assert.equal(b.valor, a.valor);
      assert.equal(b.competencia, a.competencia);
      assert.equal(b.tipo, a.tipo);
      assert.ok(b.historico?.startsWith(a.historico ?? ""));
    } else {
      assert.deepEqual(b, a);
    }
  });
});

test("P0: cada arquivo e' uma versao diferente (o banco nao aceita duas versoes iguais do mesmo CCU)", () => {
  const chaves = new Map<string, string>();
  for (const arq of fs.readdirSync(PASTA).filter((f) => f.endsWith(".json")).sort()) {
    const p0 = carregar(arq);
    const chave = `${p0.codccu}|${p0.versao}`;
    assert.equal(chaves.has(chave), false, `${arq} repete a versao de ${chaves.get(chave)}`);
    chaves.set(chave, arq);
    assert.equal(arq, `${p0.codccu}_v${p0.versao}.json`); // o nome do arquivo diz o CCU e a versao
  }
});
