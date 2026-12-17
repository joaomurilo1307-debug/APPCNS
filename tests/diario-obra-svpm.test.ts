// Diario de Obra SVPM: regras puras do RDO (src/lib/diarioObra/rdo.ts) e a chave de acesso do modulo. Dados inventados.
import test from "node:test";
import assert from "node:assert/strict";
import { dataValida, duracao, hora, limitesDoMes, mesValido, normalizarRdo, problemasDoRdo, rdoDoBanco, rdoParaBanco, rdoTemConteudo, rdoVazio, semanasDoMes, somarMeses } from "../src/lib/diarioObra/rdo";
import { BLOCOS_DO_PAINEL, MODULOS, POR_ID, moduloPermitido, nivelDoModulo } from "../src/lib/acesso/catalogo";

test("relatorio em branco traz as linhas da folha de papel e nao conta como preenchido", () => {
  const r = rdoVazio();
  assert.equal(r.equipe.length, 5);
  assert.equal(r.marcos.length, 2);
  assert.equal(r.pontosApoio.length, 3);
  assert.equal(rdoTemConteudo(normalizarRdo(r)), false);
});

test("normalizar: corta linhas vazias, valores fora das opcoes e espacos", () => {
  const r = normalizarRdo({
    cliente: "  Cliente Teste  ",
    tempoManha: "BOM",
    tempoTarde: "NEVE",
    cotaUsada: "ORTOMETRICA",
    inicioEfetivo: "7:5",
    fimEfetivo: "25:00",
    equipe: [{ nome: "Fulano de Tal", funcao: "Topógrafo", horasNormais: "08:00" }, { nome: "", funcao: "" }, null, "lixo"],
    marcos: [{ nome: "M-01", este: 612345.123, norte: "7801234,5", cota: "812,3", datum: "SIRGAS 2000", fuso: "23S" }, {}],
    pontosApoio: "nao e lista",
    atividades: "linha 1\r\nlinha 2\n",
  });
  assert.equal(r.cliente, "Cliente Teste");
  assert.equal(r.tempoManha, "BOM");
  assert.equal(r.tempoTarde, "");
  assert.equal(r.cotaUsada, "ORTOMETRICA");
  assert.equal(r.inicioEfetivo, "07:05");
  assert.equal(r.fimEfetivo, "");
  assert.deepEqual(r.equipe, [{ nome: "Fulano de Tal", funcao: "Topógrafo", horasNormais: "08:00", horasExtras: "" }]);
  assert.equal(r.marcos.length, 1);
  assert.equal(r.marcos[0].este, "612345.123");
  assert.deepEqual(r.pontosApoio, []);
  assert.equal(r.atividades, "linha 1\nlinha 2");
  assert.equal(rdoTemConteudo(r), true);
});

test("normalizar nunca lanca e limita tamanho e quantidade de linhas", () => {
  for (const x of [null, undefined, 1, "x", [], { equipe: 3 }]) assert.doesNotThrow(() => normalizarRdo(x));
  const r = normalizarRdo({ cliente: "a".repeat(500), observacoes: "b".repeat(20_000), equipe: Array.from({ length: 80 }, (_, i) => ({ nome: `P${i}` })) });
  assert.equal(r.cliente.length, 200);
  assert.equal(r.observacoes.length, 10_000);
  assert.equal(r.equipe.length, 50);
});

test("so' o cabecalho copiado nao conta como relatorio preenchido", () => {
  assert.equal(rdoTemConteudo(normalizarRdo({ cliente: "C", obra: "O", empresa: "E", folha: "3" })), false);
  assert.equal(rdoTemConteudo(normalizarRdo({ cliente: "C", tempoTarde: "CHUVA_FORTE" })), true);
});

test("fim efetivo antes do inicio nao salva; jornada do dia", () => {
  assert.deepEqual(problemasDoRdo(normalizarRdo({ inicioEfetivo: "17:00", fimEfetivo: "07:00" })), ["O fim efetivo precisa ser depois do início efetivo."]);
  assert.deepEqual(problemasDoRdo(normalizarRdo({ inicioEfetivo: "07:00", fimEfetivo: "17:00" })), []);
  assert.equal(duracao("07:00", "16:48"), "09:48");
  assert.equal(duracao("07:00", ""), "");
  assert.equal(hora("23:59"), "23:59");
  assert.equal(hora("12:60"), "");
});

test("ida e volta pelo banco preserva o relatorio (vazio vira null e volta vazio)", () => {
  const r = normalizarRdo({ cliente: "C", equipe: [{ nome: "A", funcao: "B" }], marcos: [{ nome: "M1", cota: "10" }], cotaUsada: "LOCAL" });
  const banco = rdoParaBanco(r);
  assert.equal(banco.obra, null);
  assert.equal(banco.tempoManha, null);
  assert.deepEqual(rdoDoBanco({ id: "x", data: new Date(), ...banco }), r);
});

test("datas: dia valido, mes, limites e calendario", () => {
  assert.ok(dataValida("2026-12-17"));
  assert.ok(dataValida("2028-02-29"));
  for (const d of ["2026-02-30", "2026-13-01", "17/12/2026", "2026-1-5", "../../etc", null]) assert.equal(dataValida(d), false, String(d));
  assert.ok(mesValido("2026-12"));
  assert.equal(mesValido("2026-00"), false);
  const { de, ate } = limitesDoMes("2026-12");
  assert.equal(de.toISOString(), "2026-12-01T00:00:00.000Z");
  assert.equal(ate.toISOString(), "2027-01-01T00:00:00.000Z");
  assert.equal(somarMeses("2026-12", 1), "2027-01");
  assert.equal(somarMeses("2026-01", -1), "2025-12");
  const semanas = semanasDoMes("2026-12"); // 01/12/2026 e' terca
  assert.deepEqual(semanas[0], [null, null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
  assert.equal(semanas.flat().filter(Boolean).length, 31);
  assert.ok(semanas.every((s) => s.length === 7));
});

test("acesso: modulo proprio no painel, segue o papel, visualizador so' consulta, cliente fora", () => {
  const def = POR_ID.get("diario_obra_svpm")!;
  assert.ok(def, "modulo no catalogo");
  assert.equal(def.href, "/diario-obra-svpm");
  assert.ok(BLOCOS_DO_PAINEL.some((b) => b.grupos.includes(def.grupo)), "grupo aparece na tela Usuarios > Acesso");
  const nada = new Map<string, boolean>();
  for (const papel of ["ADMIN", "DIRETOR", "GESTOR_PROJETO", "APROVADOR", "COLABORADOR"]) assert.equal(nivelDoModulo(def, papel, nada, new Map()), "EDITAR", papel);
  assert.equal(nivelDoModulo(def, "VISUALIZADOR", nada, new Map()), "VER");
  assert.equal(moduloPermitido(def, "CLIENTE", nada), false);
  assert.equal(moduloPermitido(def, "COLABORADOR", new Map([["diario_obra_svpm", false]])), false, "admin pode bloquear por pessoa");
  assert.equal(MODULOS.filter((m) => m.href === "/diario-obra-svpm").length, 1);
});
