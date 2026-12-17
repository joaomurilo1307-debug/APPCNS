// Comercial: regras de validacao, leitura das duas planilhas, indicadores e acesso. Dados INVENTADOS (nada real da empresa).

import test from "node:test";
import assert from "node:assert/strict";
import { anoDaProposta, chaveTexto, dataIso, ehAditivo, mudancasEntre, normalizarStatus, numeroBr, paraData, partesDoNome, partesDoNumero, proximoNumero, responsavelPrincipal, situacaoVigencia, validarContrato, validarProposta } from "../src/lib/comercial/regras";
import { lerContratos, lerPropostas, type ContratoImportado } from "../src/lib/comercial/importar";
import { anosDisponiveis, indicadoresContratos, indicadoresDoAno } from "../src/lib/comercial/indicadores";
import { apenasCampos, lerMudancas, lerNotaMes, lerNotas } from "../src/lib/comercial/tela";
import type { ContratoTela, PropostaLeve } from "../src/lib/comercial/tipos";
import { POR_ID, moduloPermitido } from "../src/lib/acesso/catalogo";

const serial = (a: number, m: number, d: number) => Math.round((Date.UTC(a, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000);
const HOJE = paraData("2026-12-17") as Date;

// ---------------------------------------------------------------------------------------------------- regras

test("normalizarStatus: aceita sem acento e em qualquer caixa; o resto vira null", () => {
  assert.equal(normalizarStatus("nao"), "NÃO");
  assert.equal(normalizarStatus(" Em andamento "), "EM ANDAMENTO");
  assert.equal(normalizarStatus("nao enviada"), "NÃO ENVIADA");
  assert.equal(normalizarStatus("cotacao"), "COTAÇÃO");
  assert.equal(normalizarStatus("talvez"), null);
  assert.equal(normalizarStatus(""), null);
  assert.equal(normalizarStatus(null), null);
});

test("numeroBr: reais do jeito da planilha; o que nao e' numero vira null", () => {
  assert.equal(numeroBr("1.234,56"), 1234.56);
  assert.equal(numeroBr("R$ 52.733.518,83"), 52733518.83);
  assert.equal(numeroBr("10,5"), 10.5);
  assert.equal(numeroBr("1500"), 1500);
  assert.equal(numeroBr(1500.5), 1500.5);
  for (const ruim of ["abc", "", null, undefined, "12,3,4", Number.NaN, "-5"]) assert.equal(numeroBr(ruim), null);
});

test("datas: serial do Excel, dd/mm/aaaa e ISO viram o mesmo dia; impossiveis viram null", () => {
  assert.equal(dataIso(serial(2026, 12, 17)), "2026-12-17");
  assert.equal(dataIso(46023), "2026-01-01");
  assert.equal(dataIso("17/12/2026"), "2026-12-17");
  assert.equal(dataIso("17/12/26"), "2026-12-17");
  assert.equal(dataIso("2026-12-17T10:00:00Z"), "2026-12-17");
  assert.equal(dataIso(new Date(Date.UTC(2026, 11, 17, 3))), "2026-12-17");
  for (const ruim of ["31/02/2026", "abc", "", 100, null]) assert.equal(paraData(ruim), null);
});

test("situacaoVigencia: hoje e 30 dias alertam, 31 nao; ontem finaliza; sem data fica sem vigencia", () => {
  assert.deepEqual(situacaoVigencia("2026-12-17", HOJE), { situacao: "VIGENTE", dias: 0, alerta: true });
  assert.deepEqual(situacaoVigencia("2027-01-16", HOJE), { situacao: "VIGENTE", dias: 30, alerta: true });
  assert.deepEqual(situacaoVigencia("2027-01-17", HOJE), { situacao: "VIGENTE", dias: 31, alerta: false });
  assert.deepEqual(situacaoVigencia("2026-12-16", HOJE), { situacao: "FINALIZADO", dias: null, alerta: false });
  assert.deepEqual(situacaoVigencia(null, HOJE), { situacao: "SEM VIGÊNCIA", dias: null, alerta: false });
});

test("numero da proposta: sequencia e ano, proximo livre, nome padronizado, responsavel", () => {
  assert.deepEqual(partesDoNumero("PR 096 2026"), { sequencia: 96, ano: 2026 });
  assert.deepEqual(partesDoNumero("PR 17/2020"), { sequencia: 17, ano: 2020 });
  assert.deepEqual(partesDoNumero("pr 001/2016_ad01"), { sequencia: 1, ano: 2016 });
  assert.deepEqual(partesDoNumero("PR 096"), { sequencia: null, ano: null });
  assert.equal(proximoNumero(2026, ["PR 001 2026", "PR 095 2026", "PR 096 2026", "PR 200 2025", "lixo"]), "PR 097 2026");
  assert.equal(proximoNumero(2027, ["PR 096 2026"]), "PR 001 2027");
  assert.deepEqual(partesDoNome("PR 007 2026 - ACME LTDA - Galpão - fase 2"), { cliente: "ACME LTDA", objeto: "Galpão - fase 2" });
  assert.deepEqual(partesDoNome("PR 007 2026"), { cliente: null, objeto: null });
  assert.equal(responsavelPrincipal("ab/ cd"), "AB");
  assert.equal(responsavelPrincipal(null), "—");
});

test("validarProposta: caminho feliz arruma numero, status, valor, setor e datas", () => {
  const r = validarProposta({ numero: " pr 007 2026 ", status: "sim", valor: "1.500,50", cliente: "  ACME   LTDA ", setor: "civ", dataSolicitacao: "2026-02-10", dataEnvio: "10/03/2026" });
  if (!r.ok) throw new Error(r.erros.join("; "));
  assert.equal(r.dados.numero, "PR 007 2026");
  assert.equal(r.dados.ano, 2026);
  assert.equal(r.dados.sequencia, 7);
  assert.equal(r.dados.status, "SIM");
  assert.equal(r.dados.valor, 1500.5);
  assert.equal(r.dados.cliente, "ACME LTDA");
  assert.equal(r.dados.setor, "CIV");
  assert.equal(dataIso(r.dados.dataSolicitacao), "2026-02-10");
  assert.equal(dataIso(r.dados.dataEnvio), "2026-03-10");
});

test("validarProposta: recusa numero vazio, status e setor invalidos, valor negativo e envio antes da solicitacao", () => {
  const r = validarProposta({ numero: "", status: "talvez", setor: "XYZ", valor: "-5", dataSolicitacao: "2026-03-10", dataEnvio: "2026-03-01" });
  if (r.ok) throw new Error("devia recusar");
  assert.equal(r.erros.length, 5);
  for (const parte of ["número", "status", "setor", "valor", "envio"]) assert.ok(r.erros.some((e) => e.includes(parte)), parte);
});

test("validarProposta: data impossivel e valor ilegivel sao recusados", () => {
  const r = validarProposta({ numero: "PR 001 2026", status: "SIM", valor: "abc", dataSolicitacao: "31/02/2026" });
  if (r.ok) throw new Error("devia recusar");
  assert.equal(r.erros.length, 2);
});

test("validarContrato: caminho feliz", () => {
  const r = validarContrato({ identificacao: "  CT-0001 / ACME ", item: "1º termo aditivo", emissao: "2026-04-01", vigenciaFim: "2027-03-31", area: "amb", fisicoNaPasta: "sim", digitalNaPasta: "nao", artPrincipal: "com pendencia", artEquipe: "" });
  if (!r.ok) throw new Error(r.erros.join("; "));
  assert.equal(r.dados.identificacao, "CT-0001 / ACME");
  assert.equal(r.dados.area, "AMB");
  assert.equal(dataIso(r.dados.vigenciaFim), "2027-03-31");
  assert.deepEqual([r.dados.fisicoNaPasta, r.dados.digitalNaPasta, r.dados.artPrincipal, r.dados.artEquipe], ["Sim", "Não", "Com pendência", null]);
});

test("validarContrato: recusa documento sem nome, vigencia antes da emissao e resposta fora de Sim/Nao/Com pendencia", () => {
  const r = validarContrato({ identificacao: "", item: "", area: "XX", emissao: "2026-05-01", vigenciaFim: "2026-01-01", fisicoNaPasta: "talvez" });
  if (r.ok) throw new Error("devia recusar");
  assert.equal(r.erros.length, 5);
  assert.ok(r.erros.some((e) => e.includes("antes da emissão")));
});

test("mudancasEntre: so' o que mudou; texto longo registra apenas que mudou", () => {
  const m = mudancasEntre({ status: "EM ANDAMENTO", valor: 100, observacao: "a", cliente: null }, { status: "SIM", valor: 100, observacao: "b", cliente: "ACME" }, ["status", "valor", "observacao", "cliente"], ["observacao"]);
  assert.deepEqual(m, [
    { campo: "status", antes: "EM ANDAMENTO", depois: "SIM" },
    { campo: "observacao", antes: null, depois: null },
    { campo: "cliente", antes: null, depois: "ACME" },
  ]);
});

test("validarProposta: um numero com ano impossivel cai no ano da data de solicitacao", () => {
  const r = validarProposta({ numero: "PR 043/2219", status: "SIM", dataSolicitacao: "2019-08-02" });
  if (!r.ok) throw new Error(r.erros.join("; "));
  assert.equal(r.dados.ano, 2019);
});

test("ehAditivo: reconhece AD no nome ou no numero, mas nao palavras que so' comecam com AD", () => {
  for (const sim of ["PR 084/2022 - ACME - FAUNA - AD03", "PR 090/2022 - ACME - FLORA - AD 04", "PR 068/2020 - ACME - TOPOGRAFIA - 3º AD", "PR 001/2016_AD01", "Termo aditivo de prazo"]) assert.equal(ehAditivo(sim), true, sim);
  for (const nao of ["PR 010 2026 - ACME - ADEQUAÇÃO DO GALPÃO", "PR 011 2026 - ACME - ADMINISTRAÇÃO", "PR 012 2026 - ACME - LOTE 12", "", null]) assert.equal(ehAditivo(nao), false, String(nao));
});

test("anoDaProposta: numero comum, erro de digitacao, aditivo com data, aditivo sem data e sem nenhuma pista", () => {
  const base = { anoNumero: 2026, anoData: 2026, aditivo: false, anoVizinho: 2026 };
  assert.equal(anoDaProposta(base), 2026);
  assert.equal(anoDaProposta({ ...base, anoNumero: 2018, anoData: 2019 }), 2018); // 1 ano de diferenca: vale o numero (virada de ano)
  assert.equal(anoDaProposta({ ...base, anoNumero: 2023, anoData: 2026 }), 2026); // numero digitado errado
  assert.equal(anoDaProposta({ ...base, anoNumero: 2219, anoData: 2019 }), 2019); // ano impossivel
  assert.equal(anoDaProposta({ ...base, anoNumero: 1018, anoData: null, anoVizinho: 2018 }), 2018);
  assert.equal(anoDaProposta({ anoNumero: 2022, anoData: null, aditivo: true, anoVizinho: 2026 }), 2026); // aditivo sem data segue as linhas ao redor
  assert.equal(anoDaProposta({ anoNumero: 2022, anoData: 2025, aditivo: true, anoVizinho: 2026 }), 2025); // aditivo com data: o ano em que foi pedido
  assert.equal(anoDaProposta({ anoNumero: 2022, anoData: null, aditivo: true, anoVizinho: null }), 2022);
  assert.equal(anoDaProposta({ anoNumero: null, anoData: null, aditivo: false, anoVizinho: null }), null);
});

// ---------------------------------------------------------------------------------------------------- leitura das planilhas

const CAB_PROP = ["Nome padronizado", "Nº PROPOSTA", "Data solicit.", "Data envio", "Receptor", "Referência", "Responsável", "Valor", "STATUS", "DATA STATUS", "Motivo", "OBS", "Setor", "Contatos diversos anteriores a janeiro/2026", "fev/26", "mar/26"];
const linhaProp = (v: Partial<Record<number, unknown>>): unknown[] => Array.from({ length: CAB_PROP.length }, (_, i) => v[i] ?? null);

const PROP: unknown[][] = [
  ["Controle de propostas (inventado)"],
  [],
  CAB_PROP,
  linhaProp({ 0: "PR 096 2026 - ACME LTDA - Galpão industrial", 1: "PR 096 2026", 2: serial(2026, 1, 1), 3: serial(2026, 1, 13), 4: "Fulano de Teste", 5: "Cobertura 20x30", 6: "AB", 7: "R$ 1.500.000,00", 8: "SIM", 9: serial(2026, 1, 18), 12: "CIV", 13: "ligou em dez", 14: "retorno em fev" }),
  linhaProp({ 0: "PR 096 2026 - OUTRA SA - Reforma", 1: "PR 096 2026", 2: serial(2026, 1, 8), 6: "CD", 7: 200000, 8: "TALVEZ", 12: "AMB" }),
  linhaProp({ 0: "PR 001 2026 - BETA - Teste", 1: "PR 001 2026", 2: serial(2026, 1, 18), 6: "AB", 7: "abc", 8: "NÃO", 10: "sem orçamento" }),
  linhaProp({}),
  linhaProp({ 2: serial(2026, 1, 18), 4: "Receptor sem proposta", 7: 100, 8: "SIM" }),
];

test("lerPropostas: acha o cabecalho pelo texto, le valores, datas e notas mensais, mantem numero repetido e conta o que ignorou", () => {
  const r = lerPropostas(PROP);
  if (!r.ok) throw new Error(r.erro);
  assert.equal(r.linhas.length, 3);
  assert.equal(r.ignoradas, 1);
  const [a, b, c] = r.linhas;
  assert.equal(a.numero, "PR 096 2026");
  assert.equal(a.ano, 2026);
  assert.equal(a.sequencia, 96);
  assert.equal(a.valor, 1500000);
  assert.equal(a.cliente, "ACME LTDA");
  assert.equal(a.objeto, "Galpão industrial");
  assert.equal(a.contato, "Fulano de Teste");
  assert.equal(a.setor, "CIV");
  assert.equal(a.status, "SIM");
  assert.equal(dataIso(a.dataSolicitacao), "2026-01-01");
  assert.equal(dataIso(a.dataEnvio), "2026-01-13");
  assert.equal(dataIso(a.dataStatus), "2026-01-18");
  assert.deepEqual(a.notasMensais, { antes: "ligou em dez", "2026-02": "retorno em fev" });
  assert.equal(b.numero, a.numero);
  assert.equal(b.status, "SEM STATUS");
  assert.equal(b.valor, 200000);
  assert.equal(b.setor, "AMB");
  assert.equal(b.cliente, "OUTRA SA");
  assert.equal(b.contato, null);
  assert.equal(c.valor, null);
  assert.equal(c.status, "NÃO");
  assert.equal(c.motivo, "sem orçamento");
  assert.ok(r.avisos.some((x) => x.includes("sem status")));
  assert.ok(r.avisos.some((x) => x.includes("ilegíveis")));
});

test("lerPropostas: o ano segue a planilha (aditivo sem data, numero digitado errado), nao so' o numero", () => {
  const r = lerPropostas([
    CAB_PROP,
    linhaProp({ 0: "PR 001 2026 - ACME - Obra A", 1: "PR 001 2026", 2: serial(2026, 1, 5), 7: 100, 8: "NÃO" }),
    linhaProp({ 0: "PR 009 2022 - ACME - Obra B - AD 02", 1: "PR 009 2022", 7: 300, 8: "SIM" }),
    linhaProp({ 0: "PR 032 2023 - BETA - Obra C", 1: "PR 032 2023", 2: serial(2026, 5, 7), 8: "NÃO ENVIADA" }),
    linhaProp({ 0: "PR 043/2219 - GAMA - Obra D", 1: "PR 043/2219", 2: serial(2019, 8, 2), 7: 50, 8: "SIM" }),
    linhaProp({ 0: "PR 002 2026 - ACME - Obra E - 3º AD", 1: "PR 002 2026", 2: serial(2025, 12, 1), 7: 70, 8: "SIM" }),
  ]);
  if (!r.ok) throw new Error(r.erro);
  assert.equal(r.linhas.length, 5);
  assert.deepEqual(r.linhas.map((x) => x.ano), [2026, 2026, 2026, 2019, 2025]);
});

test("lerPropostas: sem cabecalho ou sem nenhuma linha devolve erro", () => {
  assert.equal(lerPropostas([["a", "b"], ["c", "d"]]).ok, false);
  assert.equal(lerPropostas([CAB_PROP]).ok, false);
});

const CAB_CTR = ["IDENTIFICAÇÃO DO DOCUMENTO", "Item", "Emissão", "Vigência", "Área", "Objeto", "Cliente", "Contrato / Pedido", "Controle de distribuição", "Gerente", "Contrato (meio físico) na pasta", "Contrato (meio digital) na pasta", "ART Principal", "ART Equipe", "Data limite pleito de reajuste", "Status do pleito", "Controle de atualização", "OBS"];
const linhaCtr = (v: Partial<Record<number, unknown>>): unknown[] => Array.from({ length: CAB_CTR.length }, (_, i) => v[i] ?? null);

const CTR: unknown[][] = [
  ["Lista (inventada)"],
  CAB_CTR,
  linhaCtr({ 0: "CT-0001 ACME", 1: "Contrato inicial", 2: serial(2025, 7, 1), 3: serial(2026, 6, 30), 4: "CIV", 6: "ACME LTDA", 10: "Sim", 11: "Não", 12: "Com pendência", 15: "-" }),
  linhaCtr({ 0: "CT-0001 ACME", 1: "1º termo aditivo", 2: serial(2026, 7, 1), 3: serial(2027, 6, 30), 4: "CIV", 6: "ACME LTDA" }),
  linhaCtr({ 0: "CT-0002 BETA", 1: "Contrato inicial", 3: serial(2025, 12, 31), 4: "AMB" }),
  linhaCtr({ 0: "CT-0003 GAMA", 1: "Contrato inicial" }),
  linhaCtr({ 0: "CT-0004 DELTA", 1: "Contrato inicial", 3: serial(2026, 12, 27), 4: "AMB" }),
  linhaCtr({}),
  linhaCtr({ 6: "Cliente sem documento" }),
];

const paraTela = (c: ContratoImportado, i: number): ContratoTela => ({
  id: `c${i}`,
  identificacao: c.identificacao,
  item: c.item,
  emissao: dataIso(c.emissao) || null,
  vigenciaFim: dataIso(c.vigenciaFim) || null,
  area: c.area,
  objeto: c.objeto,
  cliente: c.cliente,
  contrato: c.contrato,
  distribuicao: c.distribuicao,
  gerente: c.gerente,
  fisicoNaPasta: c.fisicoNaPasta,
  digitalNaPasta: c.digitalNaPasta,
  artPrincipal: c.artPrincipal,
  artEquipe: c.artEquipe,
  dataLimiteReajuste: dataIso(c.dataLimiteReajuste) || null,
  statusReajuste: c.statusReajuste,
  controleAtualizacao: dataIso(c.controleAtualizacao) || null,
  observacao: c.observacao,
  origem: "planilha",
  atualizadoEm: "2026-12-17T12:00:00.000Z",
});

test("lerContratos: acha o cabecalho pelo texto, le as respostas Sim/Nao/Com pendencia e ignora '-' no pleito", () => {
  const r = lerContratos(CTR);
  if (!r.ok) throw new Error(r.erro);
  assert.equal(r.linhas.length, 5);
  assert.equal(r.ignoradas, 1);
  const [ini] = r.linhas;
  assert.equal(ini.identificacao, "CT-0001 ACME");
  assert.equal(ini.item, "Contrato inicial");
  assert.equal(dataIso(ini.vigenciaFim), "2026-06-30");
  assert.deepEqual([ini.fisicoNaPasta, ini.digitalNaPasta, ini.artPrincipal, ini.artEquipe], ["Sim", "Não", "Com pendência", null]);
  assert.equal(ini.statusReajuste, null);
  assert.ok(r.avisos.some((x) => x.includes("sem data de vigência")));
});

test("lerContratos: sem cabecalho ou sem nenhuma linha devolve erro", () => {
  assert.equal(lerContratos([["a"], ["b"]]).ok, false);
  assert.equal(lerContratos([CAB_CTR]).ok, false);
});

test("indicadoresContratos: contrato vigente se algum documento (inicial ou aditivo) ainda vale; conta alerta de 30 dias", () => {
  const r = lerContratos(CTR);
  if (!r.ok) throw new Error(r.erro);
  const ind = indicadoresContratos(r.linhas.map(paraTela), HOJE);
  assert.equal(ind.documentos, 5);
  assert.equal(ind.contratos, 4);
  assert.equal(ind.vigentes, 2);
  assert.equal(ind.documentosVigentes, 2);
  assert.equal(ind.vencemEm30, 1);
  assert.equal(ind.finalizados, 1);
  assert.equal(ind.semVigencia, 1);
  assert.deepEqual(ind.proximos.map((p) => [p.identificacao, p.dias]), [["CT-0004 DELTA", 10], ["CT-0001 ACME", 195]]);
  assert.equal(ind.porArea.reduce((s, a) => s + a.vigentes, 0), 2);
});

// ---------------------------------------------------------------------------------------------------- indicadores das propostas

const prop = (id: string, status: string, valor: number | null, extra: Partial<PropostaLeve> = {}): PropostaLeve => ({
  id,
  numero: `PR ${id} 2026`,
  ano: 2026,
  cliente: "ACME",
  objeto: null,
  contato: null,
  responsavel: "AB",
  setor: "CIV",
  valor,
  status,
  dataSolicitacao: "2026-03-10",
  dataEnvio: null,
  dataStatus: null,
  motivo: null,
  origem: "planilha",
  atualizadoEm: "2026-12-17T12:00:00.000Z",
  ...extra,
});

const PROPS: PropostaLeve[] = [
  prop("1", "SIM", 100_000),
  prop("2", "SIM", 200_000),
  prop("3", "NÃO", 500_000, { motivo: "preço" }),
  prop("4", "EM ANDAMENTO", 300_000),
  prop("5", "EM ANDAMENTO", null, { dataSolicitacao: "2026-01-05" }),
  prop("6", "CANCELADO", 100_000, { motivo: "Preço" }),
  prop("7", "SUSPENSO", 400_000, { motivo: "sem verba" }),
  prop("8", "COTAÇÃO", 50_000, { dataSolicitacao: "2026-02-01", responsavel: "cd/ef" }),
  prop("9", "NÃO ENVIADA", 70_000),
  prop("10", "ADITIVO", 10_000, { dataSolicitacao: null, setor: null }),
  { ...prop("11", "SIM", 999_999), ano: 2025, dataSolicitacao: "2025-03-10" },
];

test("indicadoresDoAno: taxa = ganho / apresentado (SIM, NAO, EM ANDAMENTO, CANCELADO, SUSPENSO); cotacao, nao enviada e aditivo ficam fora", () => {
  const ind = indicadoresDoAno(PROPS, 2026);
  assert.equal(ind.total, 10);
  assert.deepEqual(ind.apresentadas, { quantidade: 7, valor: 1_600_000 });
  assert.deepEqual(ind.fechadas, { quantidade: 2, valor: 300_000 });
  assert.equal(ind.taxaValor, 0.1875);
  assert.equal(ind.taxaQuantidade, 2 / 7);
  assert.equal(ind.metaAtingida, true);
  assert.deepEqual(ind.porStatus.map((s) => s.status), ["SIM", "NÃO", "EM ANDAMENTO", "SUSPENSO", "CANCELADO", "COTAÇÃO", "NÃO ENVIADA", "ADITIVO"]);
  assert.deepEqual(anosDisponiveis(PROPS), [2026, 2025]);
});

test("indicadoresDoAno: meses, setores, responsaveis, motivos e propostas em aberto", () => {
  const ind = indicadoresDoAno(PROPS, 2026);
  assert.equal(ind.semData, 1);
  const mar = ind.porMes[2];
  assert.deepEqual(mar.quantidade, { ganhas: 2, naoGanhas: 2, abertas: 2, naoEnviadas: 1 });
  assert.deepEqual(mar.valor, { ganhas: 300_000, naoGanhas: 600_000, abertas: 700_000 });
  assert.deepEqual(ind.porSetor.map((b) => [b.rotulo, b.apresentado, b.fechado]), [["CIV", 1_600_000, 300_000], ["—", 0, 0]]);
  assert.deepEqual(ind.porResponsavel.map((b) => b.rotulo), ["AB", "CD"]);
  assert.equal(ind.motivos.length, 2);
  assert.equal(ind.motivos[0].quantidade, 2);
  assert.equal(chaveTexto(ind.motivos[0].motivo), "PRECO");
  assert.deepEqual(ind.abertas.map((p) => p.id), ["5", "8", "4"]);
});

test("indicadoresDoAno: no limite de 12% a meta conta como atingida; abaixo nao; ano sem proposta nao tem taxa", () => {
  const no = indicadoresDoAno([prop("a", "SIM", 12_000), prop("b", "NÃO", 88_000)], 2026);
  assert.equal(no.taxaValor, 0.12);
  assert.equal(no.metaAtingida, true);
  const abaixo = indicadoresDoAno([prop("a", "SIM", 1_000), prop("b", "NÃO", 99_000)], 2026);
  assert.equal(abaixo.metaAtingida, false);
  const vazio = indicadoresDoAno([], 2026);
  assert.equal(vazio.total, 0);
  assert.equal(vazio.taxaValor, null);
  assert.equal(vazio.metaAtingida, null);
});

// ---------------------------------------------------------------------------------------------------- tela (conversoes) e acesso

test("lerNotaMes: aceita mes AAAA-MM ou 'antes'; recusa formato ruim; ausente e' null", () => {
  assert.equal(lerNotaMes(undefined), null);
  assert.equal(lerNotaMes(null), null);
  assert.deepEqual(lerNotaMes({ mes: "2026-12", texto: "  retorno  " }), { ok: true, mes: "2026-12", texto: "retorno" });
  assert.deepEqual(lerNotaMes({ mes: "antes", texto: "" }), { ok: true, mes: "antes", texto: null });
  assert.equal(lerNotaMes({ mes: "2026-13", texto: "a" })?.ok, false);
  assert.equal(lerNotaMes("x")?.ok, false);
});

test("lerNotas, lerMudancas e apenasCampos: so' o que e' valido; lixo vira vazio", () => {
  assert.deepEqual(lerNotas({ "2026-02": "ok", antes: "  ", x: 5 }), { "2026-02": "ok" });
  assert.deepEqual(lerNotas(null), {});
  assert.deepEqual(lerNotas([1]), {});
  assert.deepEqual(lerMudancas(null), []);
  assert.deepEqual(lerMudancas("não é json"), []);
  assert.deepEqual(lerMudancas(JSON.stringify({ mudancas: [{ campo: "status", antes: "A", depois: "B" }, { campo: "valor", antes: null, depois: 5 }, null, { depois: "x" }] })), [
    { campo: "status", antes: "A", depois: "B" },
    { campo: "valor", antes: null, depois: "5" },
  ]);
  assert.deepEqual(apenasCampos({ numero: "x", hack: 1, valor: 2 }, ["numero", "valor"]), { numero: "x", valor: 2 });
  assert.deepEqual(apenasCampos(null, ["a"]), {});
  assert.deepEqual(apenasCampos("texto", ["a"]), {});
});

test("modulo comercial: restrito (ADMIN entra; os demais so' com liberacao gravada)", () => {
  const def = POR_ID.get("comercial");
  assert.ok(def, "o modulo precisa estar no catalogo");
  assert.equal(def!.restrito, true);
  assert.equal(def!.href, "/comercial");
  assert.deepEqual([...def!.padraoPapeis], []);
  assert.equal(moduloPermitido(def!, "ADMIN", new Map()), true);
  assert.equal(moduloPermitido(def!, "DIRETOR", new Map()), false);
  assert.equal(moduloPermitido(def!, "COLABORADOR", new Map()), false);
  assert.equal(moduloPermitido(def!, "COLABORADOR", new Map([["comercial", true]])), true);
  assert.equal(moduloPermitido(def!, "GESTOR_PROJETO", new Map([["comercial", false]])), false);
});
