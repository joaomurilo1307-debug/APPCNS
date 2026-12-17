import { test } from "node:test";
import assert from "node:assert/strict";
import { AREAS, AREA_POR_CCU, CENTROS, admDeArea, areaDoCentro, ccusDaArea, filtrarTitulosPorSelecao, gravarSelecao, lerArea, lerSelecao } from "../src/lib/areas";
import { aplicarSelecaoAoEscopo, escopoDeCustos, escopoDeVisao, limparCacheDeAcompanhamento, montarEscopo, podeVerCcu } from "../src/lib/custos/acesso";
import { lerCentrosDoSenior, nomesDosCentros } from "../src/lib/acesso/contratosDisponiveis";
import { MODULOS_POR_CENTRO_DE_CUSTO, modulosVisiveisNoMenu, type ModuloId } from "../src/lib/acesso/catalogo";

const todos = (codigos: string[], area: string) => codigos.forEach((c) => assert.equal(areaDoCentro(c), area, `CC ${c} deveria ser ${area}`));

test("areas: as regras do Joao (20/10/2026) estao no mapa", () => {
  // Engenharia: AGA (todos), MRN 4337 e 4343, Jaguar, Del Rey, SVPM, solos (MRN 3581), MRN 3484 e 215703, ALCOA PR 041 e PR 100
  todos(["140", "150", "160", "170", "102185", "102195", "102205"], "ENGENHARIA");
  todos(["102335", "102345", "102415", "102425", "102355", "280", "430", "102445", "240", "20", "102045", "330", "70"], "ENGENHARIA");
  // Ambiental: ALCOA (demais), AMG, MRN 3686 com BAQ/PLT02/PMRE, 3687, 3748, 3728, 4353, 4362
  todos(["110", "102215", "102435", "100", "350", "410", "102085", "102275", "102365", "102375"], "AMBIENTAL");
  todos(["190", "210", "220", "230", "310", "102225", "102235", "102245", "102385", "102395"], "AMBIENTAL");
  // SUDECAP como o financeiro: DJ 029 e 114 Civil; DJ 011 e 050 Ambiental
  todos(["90", "370"], "ENGENHARIA");
  todos(["130", "180"], "AMBIENTAL");
  // MACFROTAS e centros administrativos (os ADM tambem podem ser filtrados)
  todos(["102325", "11", "12", "13", "14", "15", "102265", "102315"], "ADMINISTRATIVO");
  todos(["102295"], "ENGENHARIA"); // ADM Engenharia
  todos(["102285"], "AMBIENTAL"); // ADM Meio Ambiente
  // contratos novos do Senior (09/12/2026), pelas mesmas regras: Jaguar = Engenharia; MRN 4430 (monitoramento ambiental), ALCOA 3263855 e AMG 709 = Ambiental
  todos(["102475", "102485", "102495"], "ENGENHARIA");
  todos(["102455", "102465", "102505"], "AMBIENTAL");
});

test("areas: 107 centros de custo com nome, cada um em uma area so'; centro desconhecido = sem area", () => {
  assert.equal(CENTROS.length, 107);
  assert.equal(new Set(CENTROS.map((c) => c.ccu)).size, 107);
  assert.ok(CENTROS.every((c) => c.nome.length > 2 && !c.nome.includes("\ufffd")), "todo centro tem nome legivel");
  assert.equal(Object.keys(AREA_POR_CCU).length, 107);
  for (const a of AREAS) assert.ok(ccusDaArea(a.valor).length > 0, a.valor);
  assert.equal(AREAS.reduce((s, a) => s + ccusDaArea(a.valor).length, 0), 107);
  assert.equal(CENTROS.filter((c) => c.area === "ADMINISTRATIVO").length, 20); // os ADM aparecem na lista para marcar (os 3 ADM de area ficam na area deles)
  assert.equal(areaDoCentro("999999"), null);
  assert.equal(areaDoCentro(null), null);
  assert.equal(areaDoCentro(" 190 "), "AMBIENTAL");
});

test("areas: ADM de area (17/12/2026) - ADM Engenharia em Engenharia; ADM Meio Ambiente e ADM Desenvolvimento Humano e Social em Ambiental", () => {
  assert.equal(admDeArea("102295"), "ENGENHARIA");
  assert.equal(admDeArea("102285"), "AMBIENTAL");
  assert.equal(admDeArea(" 102305 "), "AMBIENTAL");
  assert.equal(admDeArea("13"), null, "ADM da empresa nao e' ADM de area");
  assert.equal(admDeArea(null), null);
  for (const cc of ["102295", "102285", "102305"]) assert.equal(areaDoCentro(cc), admDeArea(cc), `o ADM de area ${cc} esta na area dele no cadastro`);
});

test("areas: lerArea e lerSelecao aceitam so' o que e' valido; o resto e' sem filtro", () => {
  assert.equal(lerArea("engenharia"), "ENGENHARIA");
  for (const v of ["", "TODAS", "lixo", undefined, null, "ENG"]) assert.equal(lerArea(v as string | null | undefined), null);
  assert.deepEqual(lerSelecao("190,102185"), ["190", "102185"]);
  assert.deepEqual(lerSelecao(" 190 , 190, abc, 12x, 102185 "), ["190", "102185"]); // sem lixo, sem repetir
  for (const v of ["", "abc", ",,", undefined, null]) assert.equal(lerSelecao(v as string | null | undefined), null);
  assert.equal(lerSelecao(Array.from({ length: 500 }, (_, i) => String(i + 1)).join(","))!.length, 300);
});

test("filtro de contratos no escopo: quem ve tudo passa a ver so' os escolhidos; quem ve uma lista, a intersecao; sem escolha nao muda nada", () => {
  const admin = montarEscopo(true, []);
  const so = aplicarSelecaoAoEscopo(admin, ["102185", "190"]);
  assert.equal(so.todos, false);
  assert.equal(podeVerCcu(so, "102185"), true);
  assert.equal(podeVerCcu(so, "190"), true);
  assert.equal(podeVerCcu(so, "170"), false);
  assert.equal(so.quantidade, 2);
  const eng = aplicarSelecaoAoEscopo(admin, ccusDaArea("ENGENHARIA")); // "so' Engenharia" = marcar todos os centros da area
  assert.equal(eng.quantidade, 51);
  const lista = montarEscopo(false, ["190", "102185", "999999"]);
  assert.deepEqual([...aplicarSelecaoAoEscopo(lista, ["190", "170"]).ccus], ["190"]);
  assert.equal(aplicarSelecaoAoEscopo(lista, ["170"]).tipo, "nenhum"); // nenhum dos escolhidos esta na lista da pessoa
  assert.equal(aplicarSelecaoAoEscopo(admin, null), admin);
  assert.equal(aplicarSelecaoAoEscopo(admin, []), admin);
  assert.equal(aplicarSelecaoAoEscopo(lista, null), lista);
});

test("o acesso NAO muda: escopoDeCustos continua igual; a escolha so' estreita a visao de uma lista", async () => {
  limparCacheDeAcompanhamento();
  const banco = { user: { findUnique: async () => null }, contrato: { findMany: async () => [] } } as never;
  const admin = await escopoDeCustos(banco, { id: "1", role: "ADMIN" });
  assert.equal(admin.tipo, "todos"); // permissao, detalhe, exportacao e demanda seguem usando este escopo
  assert.equal(admin.todos, true);
  assert.equal(await escopoDeVisao(admin, { ignorarSelecao: true }, banco), admin);
  const visao = aplicarSelecaoAoEscopo(admin, ["190"]);
  assert.equal(podeVerCcu(visao, "190"), true);
  assert.equal(podeVerCcu(visao, "102185"), false);
  assert.equal(admin.todos, true); // o escopo original nao foi alterado
});

test("selecao dinamica preserva mais centros do que o catalogo inicial e limpa ao escolher todos", () => {
  const anterior = Object.getOwnPropertyDescriptor(globalThis, "document");
  const documento = { cookie: "" };
  Object.defineProperty(globalThis, "document", { configurable: true, value: documento });
  try {
    const selecao = Array.from({ length: CENTROS.length + 2 }, (_, i) => String(i + 1));
    gravarSelecao(selecao);
    const valor = decodeURIComponent(documento.cookie.split(";")[0].split("=")[1]);
    assert.deepEqual(lerSelecao(valor), selecao, "catalogo estatico nao converte uma selecao dinamica em todos");
    gravarSelecao(null);
    assert.match(documento.cookie, /max-age=0/);
  } finally {
    if (anterior) Object.defineProperty(globalThis, "document", anterior);
    else Reflect.deleteProperty(globalThis, "document");
  }
});

test("programacao de pagamento: filtra os titulos pelos centros escolhidos e refaz as somas; sem escolha nada muda; sem centro de custo some quando ha filtro", () => {
  const t = (codccu: string | null, pago: boolean, aberto: number, original: number) => ({ codccu, pago, valorAberto: aberto, valorOriginal: original });
  const lista = [t("102185", false, 100, 100), t("190", false, 50, 50), t("190", true, 0, 30), t("102185", true, 0, 20), t(null, false, 7, 7), t("999999", false, 5, 5)];
  assert.equal(filtrarTitulosPorSelecao(lista, null).titulos.length, 6);
  const eng = filtrarTitulosPorSelecao(lista, ["102185"]);
  assert.equal(eng.titulos.length, 2);
  assert.deepEqual([eng.totalAberto, eng.qtdAberto, eng.qtdPagos, eng.totalPago], [100, 1, 1, 20]);
  const dois = filtrarTitulosPorSelecao(lista, ["102185", "190"]);
  assert.deepEqual([dois.totalAberto, dois.qtdAberto, dois.qtdPagos, dois.totalPago], [150, 2, 2, 50]);
  assert.equal(filtrarTitulosPorSelecao(lista, ["102325"]).titulos.length, 0);
});

test("tela de acesso: contratos oferecidos = custo lido + ficha + lista oficial, sem repetir; o nome do que ja aparecia nao muda; contrato novo sem custo tambem aparece", () => {
  const nomes = nomesDosCentros(
    [{ codccu: "190", contrato: "190 - NOME VINDO DO CUSTO" }, { codccu: "777777", contrato: "777777 - SO COM CUSTO" }],
    [{ codccu: "190", nome: "NOME DA FICHA" }, { codccu: "888888", nome: "888888 - SO COM FICHA" }],
  );
  assert.equal(nomes.get("190"), "NOME VINDO DO CUSTO", "o custo lido do Senior vence a ficha e a lista oficial (o nome nao muda)");
  assert.equal(nomes.get("777777"), "SO COM CUSTO", "tira o codigo do comeco do nome");
  assert.equal(nomes.get("888888"), "SO COM FICHA", "contrato so' com ficha tambem aparece");
  for (const c of CENTROS) assert.ok(nomes.has(c.ccu), `centro da lista oficial sem custo e sem ficha (${c.ccu}) tambem aparece`);
  assert.equal(nomes.get("102475"), "JAGUAR CT 13962026 MTL", "contrato novo, ainda sem custo, aparece com o nome da lista oficial");
  assert.equal(nomes.size, CENTROS.length + 2, "so' soma: os oficiais mais 777777 e 888888, sem repetir");
  assert.equal(nomesDosCentros([], []).size, CENTROS.length, "banco sem custo nem ficha: a lista oficial sozinha ja' oferece todos");
});

test("centros novos do Senior (E044CCU lido na hora): so' analitico, numerico e com nome; entram na lista de acesso sem mudar o nome de quem ja aparecia", () => {
  const lidos = lerCentrosDoSenior([
    { CODCCU: " 102515 ", DESCCU: " CONTRATO NOVO CT 1/2026 ", ANASIN: "A" },
    { CODCCU: "102515", DESCCU: "REPETIDO", ANASIN: "A" }, // repetido: vale o primeiro
    { CODCCU: "9000", DESCCU: "GRUPO SINTETICO", ANASIN: "S" }, // sintetico e' so' agrupador
    { CODCCU: "ABC", DESCCU: "CODIGO NAO NUMERICO", ANASIN: "A" },
    { CODCCU: "102525", DESCCU: "   ", ANASIN: "A" }, // sem nome
    { CODCCU: "102535", DESCCU: "SEM TIPO INFORMADO" },
    { CODCCU: "190", DESCCU: "NOME DO SENIOR PARA O 190", ANASIN: "A" },
  ]);
  assert.deepEqual(lidos.map((c) => c.codccu), ["102515", "102535", "190"]);
  assert.equal(lidos[0].nome, "CONTRATO NOVO CT 1/2026");
  const nomes = nomesDosCentros([], [], lidos);
  assert.equal(nomes.get("102515"), "CONTRATO NOVO CT 1/2026", "centro criado hoje no Senior aparece para marcar, sem custo e sem estar em areas.ts");
  assert.equal(nomes.get("190"), "MRN CT 3748/2023", "o nome da lista oficial vence o do Senior: nao muda o que ja aparecia");
  assert.equal(nomes.size, CENTROS.length + 2, "so' soma os que ainda nao estavam (102515 e 102535)");
  assert.equal(nomesDosCentros([], [], []).size, CENTROS.length, "Senior fora do ar: segue com a lista da casa");
  assert.deepEqual(lerCentrosDoSenior([]), []);
});

test("menu: contratos, custos, medicao, previsao e P0 somem para quem nao tem nenhum centro de custo liberado; o resto fica", () => {
  const modulos: ModuloId[] = ["painel", "projetos", "contratos", "custos", "medicao", "previsao", "p0", "aprovacoes_oc", "chat"];
  assert.deepEqual(modulosVisiveisNoMenu(modulos, false), ["painel", "projetos", "aprovacoes_oc", "chat"]);
  assert.deepEqual(modulosVisiveisNoMenu(modulos, true), modulos, "com centro liberado, nada muda");
  assert.notEqual(modulosVisiveisNoMenu(modulos, true), modulos, "devolve copia");
  assert.deepEqual(modulosVisiveisNoMenu(["custos", "p0"], false), [], "Mariana sem centro nenhum: nenhum modulo, a tela inicial avisa");
  assert.deepEqual([...MODULOS_POR_CENTRO_DE_CUSTO].sort(), ["contratos", "custos", "medicao", "p0", "previsao", "resultado_operacional"]);
});
