import { test } from "node:test";
import assert from "node:assert/strict";
import { gravarDetalhe, gravarItens } from "../src/lib/custos/atualizacaoCusto";
import type { ItemCusto, LinhaDetalheCusto } from "../src/lib/custos/motorCustoContrato";
import { NOME_OFICIAL_DO_CENTRO, nomeDoCentroNaTela } from "../src/lib/custos/nomeCentro";
import { CENTROS } from "../src/lib/areas";

// Banco em memoria so' com o que a gravacao usa (nada de Postgres): confere o que e' criado, atualizado e REMOVIDO.
type Linha = { id: string; codccu: string; contaFinanceira: string; competencia: Date; valor: number; contrato: string; teamId: string | null };

function bancoFalso(inicial: Linha[], times: { id: string; codccu: string }[] = []) {
  const contas = [...inicial];
  let detalhe: any[] = [];
  let seq = 100;
  const api: any = {
    team: { findMany: async () => times },
    custoContaFinanceira: {
      findMany: async () => contas.map((c) => ({ ...c })),
      deleteMany: async ({ where }: any) => {
        for (const id of where.id.in) {
          const i = contas.findIndex((c) => c.id === id);
          if (i >= 0) contas.splice(i, 1);
        }
      },
      update: async ({ where, data }: any) => Object.assign(contas.find((c) => c.id === where.id)!, data),
      createMany: async ({ data, skipDuplicates }: any) => {
        for (const d of data) {
          const dup = contas.some((c) => c.codccu === d.codccu && c.contaFinanceira === d.contaFinanceira && c.competencia.getTime() === d.competencia.getTime());
          if (dup && skipDuplicates) continue;
          contas.push({ id: "n" + seq++, ...d });
        }
      },
    },
    custoFinanceiroDetalhe: {
      deleteMany: async () => {
        detalhe = [];
      },
      createMany: async ({ data }: any) => {
        detalhe.push(...data);
      },
    },
    $transaction: async (fn: any) => fn(api),
  };
  return { api, contas, detalhe: () => detalhe };
}

const d = (m: string) => new Date(`${m}-01T00:00:00.000Z`);
const item = (codccu: string, conta: string, mes: string, valor: number): ItemCusto => ({ codccu, contaCodigo: "1", contaFinanceira: conta, competencia: `${mes}-01`, valor });

test("gravarItens: mantem o igual, atualiza o que mudou, cria o novo e remove o que sumiu da fonte (inclui nome antigo sem acento)", async () => {
  const banco = bancoFalso(
    [
      { id: "a", codccu: "190", contaFinanceira: "Internet", competencia: d("2026-01"), valor: 100, contrato: "190 - FLORA", teamId: "t1" },
      { id: "b", codccu: "190", contaFinanceira: "Combustível", competencia: d("2026-01"), valor: 50, contrato: "190 - FLORA", teamId: "t1" },
      { id: "c", codccu: "190", contaFinanceira: "Telefonia Fixa", competencia: d("2026-01"), valor: 9, contrato: "190 - FLORA", teamId: "t1" }, // sumiu da fonte
      { id: "e", codccu: "190", contaFinanceira: "Combustivel", competencia: d("2026-01"), valor: 50, contrato: "190 - FLORA", teamId: "t1" }, // nome antigo sem acento
    ],
    [{ id: "t1", codccu: "190" }, { id: "t2", codccu: "270" }]
  );
  const nome = (c: string) => (c === "190" ? "190 - FLORA" : `${c} - NOVO`);
  const r = await gravarItens(banco.api, [item("190", "Internet", "2026-01", 100), item("190", "Combustível", "2026-01", 75), item("270", "Internet", "2026-02", 5)], nome);
  assert.deepEqual(r, { criadas: 1, atualizadas: 1, removidas: 2 });
  const resumo = banco.contas.map((c) => `${c.codccu}|${c.contaFinanceira}|${c.competencia.toISOString().slice(0, 7)}|${c.valor}|${c.teamId}|${c.contrato}`).sort();
  assert.deepEqual(resumo, ["190|Combustível|2026-01|75|t1|190 - FLORA", "190|Internet|2026-01|100|t1|190 - FLORA", "270|Internet|2026-02|5|t2|270 - NOVO"]);
});

test("gravarItens: duplicata na base e' removida e contrato/equipe corrigidos", async () => {
  const banco = bancoFalso(
    [
      { id: "a", codccu: "190", contaFinanceira: "Internet", competencia: d("2026-01"), valor: 100, contrato: "nome velho", teamId: null },
      { id: "dup", codccu: "190", contaFinanceira: "Internet", competencia: d("2026-01"), valor: 100, contrato: "nome velho", teamId: null },
    ],
    [{ id: "t1", codccu: "190" }]
  );
  const r = await gravarItens(banco.api, [item("190", "Internet", "2026-01", 100)], () => "190 - FLORA");
  assert.equal(r.removidas, 1);
  assert.equal(r.atualizadas, 1);
  assert.equal(banco.contas.length, 1);
  assert.equal(banco.contas[0].contrato, "190 - FLORA");
  assert.equal(banco.contas[0].teamId, "t1");
});

test("gravarItens: base vazia cria tudo", async () => {
  const banco = bancoFalso([]);
  const r = await gravarItens(banco.api, [item("1", "A", "2026-01", 1), item("1", "A", "2026-02", 2)], (c) => c);
  assert.deepEqual(r, { criadas: 2, atualizadas: 0, removidas: 0 });
});

test("gravarDetalhe: substitui tudo e preenche fornecedor/datas pelo titulo", async () => {
  const banco = bancoFalso([]);
  const linhas: LinhaDetalheCusto[] = [
    { codccu: "190", contaCodigo: "1", contaFinanceira: "Internet", competencia: "2026-01-01", numTit: "T1", codFil: "1", codTpt: "NFS", codFor: "100", valorRateado: 10.5, baixa: "PAGAMENTO", dataPagamento: "2026-01-20", competenciaNota: "2025-12-01" },
    { codccu: "190", contaCodigo: "1", contaFinanceira: "Internet", competencia: "2026-01-01", numTit: "T2", codFil: "1", codTpt: "ADT", codFor: "200", valorRateado: 3, baixa: "ADIANTAMENTO", dataPagamento: null, competenciaNota: null },
  ];
  await gravarDetalhe(banco.api, [{ ...linhas[0], numTit: "ANTIGO" }], new Map()); // conteudo anterior
  await gravarDetalhe(banco.api, linhas, new Map([["T1|100", { fornecedorNome: "FORN A", dataEntrada: "2026-01-05", dataVencimento: null }]]));
  const gravado = banco.detalhe();
  assert.equal(gravado.length, 2, "a substituicao apaga o anterior");
  assert.equal(gravado[0].fornecedorNome, "FORN A");
  assert.equal(gravado[0].dataEntrada.toISOString().slice(0, 10), "2026-01-05");
  assert.equal(gravado[0].dataVencimento, null);
  assert.equal(gravado[1].fornecedorNome, null);
  assert.equal(gravado[1].valorRateado, 3);
  assert.equal(gravado[0].baixa, "PAGAMENTO");
  assert.equal(gravado[0].dataPagamento.toISOString().slice(0, 10), "2026-01-20");
  assert.equal(gravado[0].competenciaNota.toISOString().slice(0, 10), "2025-12-01");
  assert.equal(gravado[0].codTpt, "NFS");
  assert.equal(gravado[1].baixa, "ADIANTAMENTO");
  assert.equal(gravado[1].dataPagamento, null);
});

// ---- nome do centro (17/12/2026): o 1120 (ADM DIRETORIA no Senior) aparecia como "ADM ECC MRN" e o 1130 (ADM ECC MRN) como "ADM Geral (brindes/diversos)"
test("nomeDoCentroNaTela: 1120 e 1130 usam sempre o nome oficial do Senior, mesmo com o nome trocado guardado", () => {
  assert.equal(nomeDoCentroNaTela("1120", "ADM ECC MRN", "ADM DIRETORIA"), "ADM DIRETORIA");
  assert.equal(nomeDoCentroNaTela("1130", "ADM Geral (brindes/diversos)", "ADM ECC MRN"), "ADM ECC MRN");
  assert.equal(nomeDoCentroNaTela("1120", undefined, undefined), "ADM DIRETORIA", "mesmo sem nome guardado e sem descricao do Senior");
  assert.equal(nomeDoCentroNaTela("1130", "", "qualquer outra descricao"), "ADM ECC MRN");
});

test("nomeDoCentroNaTela: os demais centros nao mudam (nome guardado vence; centro novo usa a descricao do Senior)", () => {
  assert.equal(nomeDoCentroNaTela("230", "MRN CT 3687 LT", "MRN CT 3687/2023"), "MRN CT 3687 LT", "apelido de proposito continua");
  assert.equal(nomeDoCentroNaTela("102315", "ADM Estrutura/Sede (aluguel, IPTU, juridico, contabil)", "ADM SEDE"), "ADM Estrutura/Sede (aluguel, IPTU, juridico, contabil)");
  assert.equal(nomeDoCentroNaTela("102510", undefined, "  NOVO CONTRATO CT 1/2027 "), "102510 - NOVO CONTRATO CT 1/2027");
  assert.equal(nomeDoCentroNaTela("102510", undefined, undefined), "CCU 102510");
  assert.equal(nomeDoCentroNaTela("102510", "", "   "), "CCU 102510");
});

test("nomeDoCentroNaTela: o nome oficial e' o mesmo do catalogo de centros (areas.ts) e nenhum nome se repete", () => {
  for (const [ccu, nome] of NOME_OFICIAL_DO_CENTRO) assert.equal(CENTROS.find((c) => c.ccu === ccu)?.nome, nome, `CC ${ccu}`);
  assert.equal(new Set(NOME_OFICIAL_DO_CENTRO.values()).size, NOME_OFICIAL_DO_CENTRO.size);
});

test("gravarItens: o nome trocado do 1120 e do 1130 e' corrigido na gravacao, sem mexer em valor, e a segunda rodada nao muda mais nada", async () => {
  const banco = bancoFalso([
    { id: "a", codccu: "1120", contaFinanceira: "Internet", competencia: d("2026-01"), valor: 100, contrato: "ADM ECC MRN", teamId: null },
    { id: "b", codccu: "1120", contaFinanceira: "Internet", competencia: d("2026-02"), valor: 80, contrato: "ADM ECC MRN", teamId: null },
    { id: "c", codccu: "1130", contaFinanceira: "Internet", competencia: d("2026-01"), valor: 7, contrato: "ADM Geral (brindes/diversos)", teamId: null },
    { id: "e", codccu: "230", contaFinanceira: "Internet", competencia: d("2026-01"), valor: 5, contrato: "MRN CT 3687 LT", teamId: null },
  ]);
  const guardado = new Map([
    ["1120", "ADM ECC MRN"],
    ["1130", "ADM Geral (brindes/diversos)"],
    ["230", "MRN CT 3687 LT"],
  ]);
  const nome = (c: string) => nomeDoCentroNaTela(c, guardado.get(c), undefined);
  const itens = [item("1120", "Internet", "2026-01", 100), item("1120", "Internet", "2026-02", 80), item("1130", "Internet", "2026-01", 7), item("230", "Internet", "2026-01", 5)];
  const r1 = await gravarItens(banco.api, itens, nome);
  assert.deepEqual(r1, { criadas: 0, atualizadas: 3, removidas: 0 });
  const resumo = banco.contas.map((c) => `${c.codccu}|${c.competencia.toISOString().slice(0, 7)}|${c.valor}|${c.contrato}`).sort();
  assert.deepEqual(resumo, ["1120|2026-01|100|ADM DIRETORIA", "1120|2026-02|80|ADM DIRETORIA", "1130|2026-01|7|ADM ECC MRN", "230|2026-01|5|MRN CT 3687 LT"]);
  // segunda rodada: o nome guardado agora e' o novo e nada mais muda
  for (const c of banco.contas) guardado.set(c.codccu, c.contrato);
  const r2 = await gravarItens(banco.api, itens, nome);
  assert.deepEqual(r2, { criadas: 0, atualizadas: 0, removidas: 0 });
});
