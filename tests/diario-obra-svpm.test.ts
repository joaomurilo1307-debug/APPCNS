// Diario de Obra SVPM: regras puras do RDO (src/lib/diarioObra/rdo.ts) e a chave de acesso do modulo. Dados inventados.
import test from "node:test";
import assert from "node:assert/strict";
import { assinaturaPng, dataValida, duracao, hora, limitesDoMes, mesValido, normalizarRdo, problemasDoRdo, rdoDoBanco, rdoParaBanco, rdoTemConteudo, rdoVazio, semanasDoMes, somarMeses } from "../src/lib/diarioObra/rdo";
import { agruparCadastros, lerCadastro, opcoesComAtual } from "../src/lib/diarioObra/cadastros";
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

// ---------------------------------------------------------------- 18/12/2026: listas de escolha, sem "material recebido", assinatura desenhada

const PNG_MINIMO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

test("assinatura desenhada: so' PNG em data URL e de tamanho razoavel", () => {
  assert.equal(assinaturaPng(PNG_MINIMO), PNG_MINIMO);
  for (const x of ["Fulano de Tal", "data:image/jpeg;base64,AAAA", "data:image/svg+xml;base64,PHN2Zz4=", "javascript:alert(1)", `data:image/png;base64,${"A".repeat(400_000)}`, 42, null])
    assert.equal(assinaturaPng(x), "", String(x).slice(0, 30));
  const r = normalizarRdo({ assinaturaConsominasImg: PNG_MINIMO, assinaturaClienteImg: "<script>", materialRecebido: "não volta", assinaturaConsominas: "nome digitado" });
  assert.equal(r.assinaturaConsominasImg, PNG_MINIMO);
  assert.equal(r.assinaturaClienteImg, "");
  assert.equal("materialRecebido" in r, false, "o campo saiu do relatorio");
  assert.equal(rdoTemConteudo(r), true, "so' a assinatura ja conta como preenchido");
});

test("gravar nao mexe no material recebido nem nas assinaturas digitadas antigas (ficam no banco como estavam)", () => {
  const banco = rdoParaBanco(normalizarRdo({ observacoes: "x", assinaturaClienteImg: PNG_MINIMO }));
  assert.equal("materialRecebido" in banco, false);
  assert.equal("assinaturaConsominas" in banco, false);
  assert.equal("assinaturaCliente" in banco, false);
  assert.equal(banco.assinaturaClienteImg, PNG_MINIMO);
  assert.equal(banco.assinaturaConsominasImg, null);
});

test("cadastro: tipo, nome limpo, funcao so' para pessoa", () => {
  assert.deepEqual(lerCadastro({ tipo: "PESSOA", nome: "  Fulano   de  Tal ", funcao: " Topógrafo " }), { ok: true, tipo: "PESSOA", nome: "Fulano de Tal", funcao: "Topógrafo" });
  assert.deepEqual(lerCadastro({ tipo: "CLIENTE", nome: "Cliente X", funcao: "ignorada" }), { ok: true, tipo: "CLIENTE", nome: "Cliente X", funcao: null });
  assert.equal(lerCadastro({ tipo: "PESSOA", nome: "A" }).ok, false);
  assert.equal(lerCadastro({ tipo: "MATERIAL", nome: "Estaca" }).ok, false);
  assert.equal(lerCadastro(null).ok, false);
});

test("cadastro: agrupa por tipo em ordem alfabetica e a lista mantem o valor que saiu do cadastro", () => {
  const g = agruparCadastros([
    { id: "1", tipo: "OBRA", nome: "Obra B", funcao: null },
    { id: "2", tipo: "OBRA", nome: "Obra A", funcao: null },
    { id: "3", tipo: "PESSOA", nome: "Ana", funcao: "Auxiliar" },
    { id: "4", tipo: "OUTRO", nome: "ignorado", funcao: null },
  ]);
  assert.deepEqual(g.OBRA.map((o) => o.nome), ["Obra A", "Obra B"]);
  assert.equal(g.PESSOA[0].funcao, "Auxiliar");
  assert.equal(g.CLIENTE.length, 0);
  assert.deepEqual(opcoesComAtual(g.OBRA, "Obra A").map((o) => o.foraDoCadastro), [false, false]);
  assert.deepEqual(opcoesComAtual(g.OBRA, "Obra antiga")[0], { nome: "Obra antiga", foraDoCadastro: true });
  assert.equal(opcoesComAtual(g.OBRA, "").length, 2);
});
