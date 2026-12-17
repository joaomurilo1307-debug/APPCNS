import { test } from "node:test";
import assert from "node:assert/strict";
import { gravarDetalhe, gravarItens } from "../src/lib/custos/atualizacaoCusto";
import type { ItemCusto, LinhaDetalheCusto } from "../src/lib/custos/motorCustoContrato";
import { alinharNomesDosContratos, limparNomeDoSenior, nomeDoCentroNaTela, nomeOficialDoCentro, nomesDeContratoATrocar } from "../src/lib/custos/nomeCentro";
import { NOMES_DE_EXIBICAO } from "../src/lib/contratos/nomesDeExibicao";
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

// ---- nome do centro (17/12/2026): vale o nome do cadastro do Senior (E044CCU); so' 210 e 230 tem nome de exibicao (decisao da diretoria, nomesDeExibicao.ts)
const SENIOR = new Map([
  ["1120", "ADM DIRETORIA"],
  ["1130", "ADM ECC MRN"],
  ["102325", "MACFROTAS CT 4336/2026"],
  ["70", "ALCOA PR 100/2022"],
  ["190", "MRN CT 3748/2023"],
  ["210", "MRN CT 3686/2023"],
  ["230", "MRN CT 3687/2023"],
]);
const oficial = (ccu: string) => nomeOficialDoCentro(ccu, SENIOR.get(ccu));

test("nomeDoCentroNaTela: o nome do Senior vale para todos os centros; 210 e 230 ficam com o nome de exibicao", () => {
  assert.equal(nomeDoCentroNaTela("1120", "ADM ECC MRN", "ADM DIRETORIA"), "ADM DIRETORIA");
  assert.equal(nomeDoCentroNaTela("1130", "ADM Geral (brindes/diversos)", "ADM ECC MRN"), "ADM ECC MRN");
  assert.equal(nomeDoCentroNaTela("102325", "ADM Frota (manutencao de veiculos)", "MACFROTAS CT 4336/2026"), "MACFROTAS CT 4336/2026");
  assert.equal(nomeDoCentroNaTela("70", "ALCOA JURUTI PR 100/2022", "  ALCOA PR 100/2022 "), "ALCOA PR 100/2022", "espacos sobrando saem");
  assert.equal(nomeDoCentroNaTela("210", "MRN CT 3686/2023", "MRN CT 3686/2023"), "MRN CT 3686 + 3687");
  assert.equal(nomeDoCentroNaTela("230", "MRN CT 3687 LT", "MRN CT 3687/2023"), "MRN CT 3687 LT");
});

test("nomeDoCentroNaTela: sem descricao do Senior fica o nome gravado; sem nada, CCU n", () => {
  assert.equal(nomeDoCentroNaTela("999", "Nome gravado", undefined), "Nome gravado");
  assert.equal(nomeDoCentroNaTela("999", "Nome gravado", "   "), "Nome gravado");
  assert.equal(nomeDoCentroNaTela("999", undefined, null), "CCU 999");
  assert.equal(nomeDoCentroNaTela("999", "", ""), "CCU 999");
  assert.equal(nomeOficialDoCentro("999", undefined), null);
  assert.equal(nomeOficialDoCentro("210", undefined), "MRN CT 3686 + 3687", "o nome de exibicao nao depende do Senior");
});

test("nomeDoCentroNaTela: o nome de exibicao de 210 e 230 e' o mesmo do catalogo de centros (areas.ts)", () => {
  for (const [ccu, nome] of Object.entries(NOMES_DE_EXIBICAO)) assert.equal(CENTROS.find((c) => c.ccu === ccu)?.nome, nome, `CC ${ccu}`);
});

test("gravarItens: os nomes dos centros passam a ser os do Senior, sem mexer em valor, e a segunda rodada nao muda mais nada", async () => {
  const banco = bancoFalso([
    { id: "a", codccu: "1120", contaFinanceira: "Internet", competencia: d("2026-01"), valor: 100, contrato: "ADM ECC MRN", teamId: null },
    { id: "b", codccu: "1120", contaFinanceira: "Internet", competencia: d("2026-02"), valor: 80, contrato: "ADM ECC MRN", teamId: null },
    { id: "c", codccu: "1130", contaFinanceira: "Internet", competencia: d("2026-01"), valor: 7, contrato: "ADM Geral (brindes/diversos)", teamId: null },
    { id: "e", codccu: "102325", contaFinanceira: "Internet", competencia: d("2026-01"), valor: 9, contrato: "ADM Frota (manutencao de veiculos)", teamId: null },
    { id: "f", codccu: "70", contaFinanceira: "Internet", competencia: d("2026-01"), valor: 4, contrato: "ALCOA JURUTI PR 100/2022", teamId: null },
    { id: "g", codccu: "190", contaFinanceira: "Internet", competencia: d("2026-01"), valor: 3, contrato: "MRN CT 3748/2023", teamId: null },
    { id: "h", codccu: "210", contaFinanceira: "Internet", competencia: d("2026-01"), valor: 2, contrato: "MRN CT 3686 + 3687", teamId: null },
    { id: "i", codccu: "230", contaFinanceira: "Internet", competencia: d("2026-01"), valor: 1, contrato: "MRN CT 3687 LT", teamId: null },
  ]);
  const guardado = new Map<string, string>();
  for (const c of banco.contas) guardado.set(c.codccu, c.contrato);
  const nome = (c: string) => nomeDoCentroNaTela(c, guardado.get(c), SENIOR.get(c));
  const itens = banco.contas.map((c) => item(c.codccu, c.contaFinanceira, c.competencia.toISOString().slice(0, 7), c.valor));
  const r1 = await gravarItens(banco.api, itens, nome);
  assert.deepEqual(r1, { criadas: 0, atualizadas: 5, removidas: 0 }, "1120 (2 linhas), 1130, 102325 e 70; 190, 210 e 230 ja estavam certos");
  const resumo = banco.contas.map((c) => `${c.codccu}|${c.competencia.toISOString().slice(0, 7)}|${c.valor}|${c.contrato}`).sort();
  assert.deepEqual(resumo, [
    "102325|2026-01|9|MACFROTAS CT 4336/2026",
    "1120|2026-01|100|ADM DIRETORIA",
    "1120|2026-02|80|ADM DIRETORIA",
    "1130|2026-01|7|ADM ECC MRN",
    "190|2026-01|3|MRN CT 3748/2023",
    "210|2026-01|2|MRN CT 3686 + 3687",
    "230|2026-01|1|MRN CT 3687 LT",
    "70|2026-01|4|ALCOA PR 100/2022",
  ]);
  for (const c of banco.contas) guardado.set(c.codccu, c.contrato); // segunda rodada: o nome gravado agora e' o novo
  const r2 = await gravarItens(banco.api, itens, nome);
  assert.deepEqual(r2, { criadas: 0, atualizadas: 0, removidas: 0 });
});

test("nomesDeContratoATrocar: so' renomeia contrato que o administrador nunca editou e cujo nome difere do oficial", () => {
  const t = (h: number) => new Date(Date.UTC(2026, 11, 1, 12, 0, 0) + h * 3_600_000);
  const c = (id: string, codccu: string, nome: string, editado = false) => ({ id, codccu, nome, createdAt: t(0), updatedAt: editado ? t(48) : t(0) });
  const trocas = nomesDeContratoATrocar(
    [
      c("a", "1120", "ADM ECC MRN"), // errado e nunca editado: troca
      c("b", "1130", "ADM Geral (brindes/diversos)"),
      c("c", "102325", "ADM Frota (manutencao de veiculos)"),
      c("d", "70", "ALCOA JURUTI PR 100/2022", true), // o administrador ja mexeu na ficha: fica
      c("e", "210", "MRN CT 3686 + 3687", true), // nome de exibicao da diretoria (ficha editada): fica
      c("f", "190", "MRN CT 3748/2023"), // ja igual ao Senior: nada
      c("g", "999", "Centro sem descricao no Senior"), // sem nome oficial: nada
      c("h", "230", "MRN CT 3687/2023"), // nunca editado e ainda com o nome do Senior: vai para o nome de exibicao
    ],
    oficial
  );
  assert.deepEqual(trocas.map((x) => `${x.id}|${x.nome}`), ["a|ADM DIRETORIA", "b|ADM ECC MRN", "c|MACFROTAS CT 4336/2026", "h|MRN CT 3687 LT"]);
  assert.ok(trocas.every((x) => x.updatedAt.getTime() === t(0).getTime()), "a data de edicao nao muda");
});

test("alinharNomesDosContratos: grava so' as trocas, preserva a data de edicao e a segunda rodada nao troca nada", async () => {
  const criado = new Date("2026-12-01T12:00:00.000Z");
  const linhas = [
    { id: "a", codccu: "1120", nome: "ADM ECC MRN", createdAt: criado, updatedAt: criado },
    { id: "b", codccu: "70", nome: "ALCOA JURUTI PR 100/2022", createdAt: criado, updatedAt: new Date("2026-12-09T12:00:00.000Z") },
  ];
  const db: any = {
    contrato: {
      findMany: async () => linhas.map((l) => ({ ...l })),
      update: async ({ where, data }: any) => Object.assign(linhas.find((l) => l.id === where.id)!, data),
    },
  };
  assert.equal(await alinharNomesDosContratos(db, oficial), 1);
  assert.equal(linhas[0].nome, "ADM DIRETORIA");
  assert.equal(linhas[0].updatedAt.getTime(), criado.getTime(), "renomear sozinho nao conta como edicao");
  assert.equal(linhas[1].nome, "ALCOA JURUTI PR 100/2022", "ficha editada pelo administrador fica como esta");
  assert.equal(await alinharNomesDosContratos(db, oficial), 0);
});

test("limparNomeDoSenior: troca o travessao do Windows (U+0096) por hifen, tira controles e junta espacos; nome limpo nao muda", () => {
  assert.equal(limparNomeDoSenior("JAGUAR CT 1396/2026 \u0096 RG"), "JAGUAR CT 1396/2026 - RG", "102415");
  assert.equal(limparNomeDoSenior("JAGUAR CT 1396/2026\u0096RG"), "JAGUAR CT 1396/2026-RG");
  assert.equal(limparNomeDoSenior("MRN CT 4430/2026  MONITORAMENTO AMBIENTAL"), "MRN CT 4430/2026 MONITORAMENTO AMBIENTAL", "102455");
  assert.equal(limparNomeDoSenior("A\u0085B C"), "A B C");
  assert.equal(limparNomeDoSenior("  ADM DIRETORIA "), "ADM DIRETORIA");
  for (const limpo of ["AMG CT 20022/2020 - OS 001/2024", "CEMIG 8503/2021 - OS 010 BESS/JUATUBA", "ADM SUSTENTABILIDADE/RITUAL DE GESTAO", "SVPM CT 209_2026"]) assert.equal(limparNomeDoSenior(limpo), limpo);
  assert.equal(nomeDoCentroNaTela("102415", "JAGUAR CT 1396/2026 - RG", "JAGUAR CT 1396/2026 \u0096 RG"), "JAGUAR CT 1396/2026 - RG");
  assert.equal(CENTROS.find((c) => c.ccu === "102415")?.nome, "JAGUAR CT 1396/2026 - RG", "o catalogo de areas ja usa o nome limpo");
});
