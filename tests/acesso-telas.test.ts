import test from "node:test";
import assert from "node:assert/strict";
import {
  BLOCOS_DO_PAINEL,
  MODULOS,
  MODULOS_POR_CENTRO_DE_CUSTO,
  PAPEIS_DO_SISTEMA,
  PERFIS_PRONTOS,
  POR_ID,
  acessosEfetivos,
  lerNiveis,
  lerSobreposicoes,
  moduloPermitido,
  modulosEfetivos,
  nivelDoModulo,
  sobreposicoesParaGravar,
  type ModuloDef,
  type ModuloId,
  type NivelAcesso,
} from "../src/lib/acesso/catalogo";

// Telas que existiam sem chave propria (17/12/2026, pedido do Joao: "tem tela que existe e nao da para liberar ou bloquear"): Resultado operacional,
// Pagamentos realizados, Aprovadores por CC e Aprovacoes de requisicao ganharam chave (campo `origem`), o Inventario virou modulo restrito e o painel
// passou a mostrar o grupo Custo de pessoal. Dados inventados: so' ids de modulo e papeis.

const nenhuma = new Map<string, boolean>();
const COM_ORIGEM = MODULOS.filter((m) => (m.origem?.length ?? 0) > 0);
const modulo = (id: string): ModuloDef => POR_ID.get(id)!;

test("telas com origem: sem nada gravado entra exatamente quem entra na origem (ninguem ganha nem perde acesso)", () => {
  assert.deepEqual(COM_ORIGEM.map((m) => m.id).sort(), ["aprovacoes_requisicao", "aprovadores_cc", "pagamentos_realizados", "resultado_operacional"]);
  const cenarios: Map<string, boolean>[] = [
    nenhuma,
    new Map([["medicao", true]]),
    new Map([["medicao", false]]),
    new Map([["programacao_pagamento", true]]),
    new Map([["programacao_pagamento", false]]),
    new Map([["aprovacoes_oc", true]]),
    new Map([["aprovacoes_oc_todas", true]]),
    new Map([["aprovacoes_oc", true], ["aprovacoes_oc_todas", false]]),
  ];
  for (const papel of PAPEIS_DO_SISTEMA) {
    for (const sobre of cenarios) {
      for (const m of COM_ORIGEM) {
        const naOrigem = (m.origem ?? []).some((id) => moduloPermitido(modulo(id), papel, sobre));
        assert.equal(moduloPermitido(m, papel, sobre), naOrigem, `${papel} / ${m.id}`);
      }
    }
  }
});

test("telas com origem: o bloqueio gravado fecha so' a tela; liberar sem a origem nao vale; ADMIN nao se bloqueia", () => {
  const bloqueada = new Map([["resultado_operacional", false]]);
  assert.equal(moduloPermitido(modulo("resultado_operacional"), "COLABORADOR", bloqueada), false);
  assert.equal(moduloPermitido(modulo("medicao"), "COLABORADOR", bloqueada), true, "a Receita e medicao continua aberta");
  assert.equal(moduloPermitido(modulo("resultado_operacional"), "ADMIN", bloqueada), true);
  assert.equal(moduloPermitido(modulo("pagamentos_realizados"), "COLABORADOR", new Map([["pagamentos_realizados", true]])), false, "sem Programacao de pagamento nao vale");
  assert.equal(moduloPermitido(modulo("pagamentos_realizados"), "COLABORADOR", new Map([["pagamentos_realizados", true], ["programacao_pagamento", true]])), true);
  assert.equal(moduloPermitido(modulo("aprovadores_cc"), "COLABORADOR", new Map([["aprovacoes_oc_todas", true]])), true, "vale qualquer uma das origens");
  assert.equal(moduloPermitido(modulo("aprovacoes_requisicao"), "COLABORADOR", new Map([["aprovacoes_oc", true], ["aprovacoes_requisicao", false]])), false);
});

test("telas com origem: o nivel acompanha a origem e o nivel gravado na propria tela vence", () => {
  const sobre = new Map([["medicao", true]]);
  assert.equal(nivelDoModulo(modulo("resultado_operacional"), "COLABORADOR", sobre, new Map<string, NivelAcesso>([["medicao", "VER"]])), "VER");
  assert.equal(nivelDoModulo(modulo("resultado_operacional"), "COLABORADOR", sobre, new Map<string, NivelAcesso>([["medicao", "VER"], ["resultado_operacional", "EDITAR"]])), "EDITAR");
  assert.equal(nivelDoModulo(modulo("resultado_operacional"), "COLABORADOR", nenhuma, new Map()), "EDITAR", "padrao do papel");
  assert.equal(nivelDoModulo(modulo("resultado_operacional"), "VISUALIZADOR", nenhuma, new Map()), "VER");
  assert.equal(nivelDoModulo(modulo("aprovadores_cc"), "COLABORADOR", nenhuma, new Map()), null, "origem restrita sem liberacao");
  assert.equal(nivelDoModulo(modulo("resultado_operacional"), "ADMIN", nenhuma, new Map()), "EDITAR");
});

test("gravar: bloquear so' a tela grava uma linha; sem mexer nao grava nada; tirar a origem tira a tela sem linha sobrando", () => {
  const padrao = modulosEfetivos("COLABORADOR", nenhuma);
  assert.ok(padrao.includes("resultado_operacional"), "quem ja via a Receita e medicao continua vendo o Resultado");
  assert.deepEqual(sobreposicoesParaGravar("COLABORADOR", padrao), []);

  const semResultado = padrao.filter((id) => id !== "resultado_operacional");
  const g1 = sobreposicoesParaGravar("COLABORADOR", semResultado);
  assert.deepEqual(g1, [{ modulo: "resultado_operacional", permitido: false }]);
  const ef1 = modulosEfetivos("COLABORADOR", lerSobreposicoes(g1));
  assert.ok(!ef1.includes("resultado_operacional") && ef1.includes("medicao"));

  const semOrigem = padrao.filter((id) => id !== "medicao" && id !== "resultado_operacional");
  const g2 = sobreposicoesParaGravar("COLABORADOR", semOrigem);
  assert.deepEqual(g2, [{ modulo: "medicao", permitido: false }]);
  assert.ok(!modulosEfetivos("COLABORADOR", lerSobreposicoes(g2)).includes("resultado_operacional"));
});

test("gravar: telas de origem restrita (Aprovacoes de OC) acompanham a liberacao da origem; bloquear uma so' grava a linha dela", () => {
  const g1 = sobreposicoesParaGravar("COLABORADOR", ["painel", "aprovacoes_oc", "aprovacoes_requisicao", "aprovadores_cc"]);
  assert.ok(g1.some((l) => l.modulo === "aprovacoes_oc" && l.permitido));
  assert.ok(!g1.some((l) => l.modulo === "aprovacoes_requisicao" || l.modulo === "aprovadores_cc"), "acompanham a origem, sem linha propria");
  const ef1 = modulosEfetivos("COLABORADOR", lerSobreposicoes(g1));
  for (const id of ["aprovacoes_oc", "aprovacoes_requisicao", "aprovadores_cc"]) assert.ok(ef1.includes(id as ModuloId), id);

  const g2 = sobreposicoesParaGravar("COLABORADOR", ["painel", "aprovacoes_oc", "aprovadores_cc"]);
  assert.ok(g2.some((l) => l.modulo === "aprovacoes_requisicao" && !l.permitido));
  const ef2 = modulosEfetivos("COLABORADOR", lerSobreposicoes(g2));
  assert.ok(ef2.includes("aprovadores_cc") && !ef2.includes("aprovacoes_requisicao"));
});

test("perfis prontos: quem tem a origem tem tambem a tela nova (o perfil nao tira nada de ninguem)", () => {
  for (const p of PERFIS_PRONTOS) {
    for (const m of COM_ORIGEM) {
      const temOrigem = (m.origem ?? []).some((id) => p.modulos.includes(id));
      assert.equal(p.modulos.includes(m.id), temOrigem, `${p.id} / ${m.id}`);
    }
  }
});

test("modulos sem origem seguem a regra de antes (nada mudou para o que ja existia)", () => {
  const antiga = (m: ModuloDef, papel: string, sobre: Map<string, boolean>): boolean => {
    if (papel === "ADMIN" && !m.exclusivo) return true;
    if (m.grupo === "admin") return false;
    const g = sobre.get(m.id);
    if (g !== undefined) return g;
    if (m.restrito) return false;
    return m.padraoPapeis.includes(papel);
  };
  const cenarios: Map<string, boolean>[] = [nenhuma, new Map([["contratos", false]]), new Map([["conferencia_oc", true]]), new Map([["custo_pessoal", true]])];
  for (const papel of PAPEIS_DO_SISTEMA) {
    for (const sobre of cenarios) {
      for (const m of MODULOS.filter((x) => !x.origem)) assert.equal(moduloPermitido(m, papel, sobre), antiga(m, papel, sobre), `${papel} / ${m.id}`);
    }
  }
});

test("inventario: so' ADMIN e quem foi liberado (antes qualquer pessoa logada abria pelo endereco)", () => {
  for (const papel of ["DIRETOR", "GESTOR_PROJETO", "APROVADOR", "COLABORADOR", "VISUALIZADOR", "CLIENTE"]) assert.equal(moduloPermitido(modulo("inventario"), papel, nenhuma), false, papel);
  assert.equal(moduloPermitido(modulo("inventario"), "ADMIN", nenhuma), true);
  assert.equal(moduloPermitido(modulo("inventario"), "COLABORADOR", new Map([["inventario", true]])), true);
});

test("painel de acesso: todo grupo de modulos (menos administracao) tem quadro, e o Custo de pessoal vale ate para administrador", () => {
  const nosQuadros = new Set<string>(BLOCOS_DO_PAINEL.flatMap((b) => [...b.grupos]));
  for (const m of MODULOS.filter((x) => x.grupo !== "admin")) assert.ok(nosQuadros.has(m.grupo), `${m.id} (${m.grupo}) nao aparece no painel`);
  for (const b of BLOCOS_DO_PAINEL) for (const g of b.ordem) assert.ok(b.grupos.includes(g), `${b.id}: a ordem usa um grupo fora do quadro`);
  for (const m of MODULOS.filter((x) => x.exclusivo)) {
    assert.equal(BLOCOS_DO_PAINEL.find((b) => b.grupos.includes(m.grupo))?.liberaAdmin, true, `${m.id}: modulo exclusivo precisa de um quadro que funcione para administrador`);
  }
});

test("ADMIN: o painel grava a liberacao do Custo de pessoal (so' ela) e o ADMIN continua entrando nas demais telas", () => {
  const gravar = sobreposicoesParaGravar("ADMIN", ["painel", "custo_pessoal", "resultado_operacional"], { custo_pessoal: "VER" });
  assert.deepEqual(gravar, [{ modulo: "custo_pessoal", permitido: true, nivel: "VER" }]);
  const ef = acessosEfetivos("ADMIN", lerSobreposicoes(gravar), lerNiveis(gravar));
  assert.ok(ef.some((a) => a.modulo === "custo_pessoal"));
  assert.ok(ef.some((a) => a.modulo === "resultado_operacional"));
  assert.ok(!acessosEfetivos("ADMIN", nenhuma, new Map()).some((a) => a.modulo === "custo_pessoal"), "sem liberacao nem o ADMIN entra");
});

test("menu: o Resultado operacional some, como a Receita e medicao, para quem nao tem centro de custo", () => {
  assert.ok(MODULOS_POR_CENTRO_DE_CUSTO.includes("resultado_operacional"));
});
