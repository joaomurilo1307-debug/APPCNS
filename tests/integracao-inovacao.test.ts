import test from "node:test";
import assert from "node:assert/strict";
import { ajustarSchema, autorizar, chaveValida, criarSchema, lerConfig, parseData, resumirTarefas, statusAoRetomar } from "../src/lib/integracaoInovacao";

const envOk = { INOVACAO_API_KEY: "chave-de-teste", INOVACAO_CODCCU: "100", INOVACAO_TEAM_ID: "team1", INOVACAO_OWNER_EMAIL: "dono@exemplo.test" };

test("ponte inovacao: chave valida so' quando igual e configurada", () => {
  assert.equal(chaveValida("chave-de-teste", "chave-de-teste"), true);
  assert.equal(chaveValida("outra", "chave-de-teste"), false);
  assert.equal(chaveValida(null, "chave-de-teste"), false);
  assert.equal(chaveValida("qualquer", undefined), false); // sem chave no servidor, desligada
  assert.equal(chaveValida("qualquer", "   "), false);
  assert.equal(chaveValida("", ""), false);
});

test("ponte inovacao: autorizar separa 401 (chave) de 503 (configuracao incompleta)", () => {
  assert.deepEqual(autorizar("errada", envOk), { ok: false, status: 401, erro: "nao autorizado" });
  assert.deepEqual(autorizar("chave-de-teste", {}), { ok: false, status: 401, erro: "nao autorizado" });
  const sem = autorizar("chave-de-teste", { INOVACAO_API_KEY: "chave-de-teste" });
  assert.equal(sem.ok, false);
  if (!sem.ok) { assert.equal(sem.status, 503); assert.match(sem.erro, /INOVACAO_CODCCU/); }
  const ok = autorizar("chave-de-teste", { ...envOk, INOVACAO_NUCLEO_ID: " n1 " });
  assert.equal(ok.ok, true);
  if (ok.ok) { assert.equal(ok.config.nucleoId, "n1"); assert.equal(ok.config.codccu, "100"); }
});

test("ponte inovacao: lerConfig lista o que falta e nucleo e' opcional", () => {
  const r = lerConfig({ INOVACAO_API_KEY: "x", INOVACAO_TEAM_ID: "t" });
  assert.equal(r.ok, false);
  if (!r.ok) assert.deepEqual(r.faltando, ["INOVACAO_CODCCU", "INOVACAO_OWNER_EMAIL"]);
  const ok = lerConfig(envOk);
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.config.nucleoId, null);
});

test("ponte inovacao: parseData aceita data real e recusa impossivel ou fora do formato", () => {
  assert.equal(parseData("2027-02-10")?.toISOString(), "2027-02-10T12:00:00.000Z");
  assert.equal(parseData("2027-02-30"), null);
  assert.equal(parseData("10/02/2027"), null);
  assert.equal(parseData(""), null);
  assert.equal(parseData(null), null);
});

test("ponte inovacao: criar aceita o minimo, o completo e recusa origem, data e e-mail ruins", () => {
  assert.equal(criarSchema.safeParse({ origem: "inovacao:i09", nome: "P0 de Projetos" }).success, true);
  assert.equal(criarSchema.safeParse({ origem: "inovacao:i09", nome: "P0", horizonte: "H1", status: "EM_ANDAMENTO", prazo: "2027-01-15", responsavelEmail: "a@b.test", primeiraTarefa: { titulo: "Validar fluxo", data: "2026-12-23" } }).success, true);
  assert.equal(criarSchema.safeParse({ origem: "i09", nome: "P0 de Projetos" }).success, false);
  assert.equal(criarSchema.safeParse({ origem: "inovacao:i09", nome: "x" }).success, false);
  assert.equal(criarSchema.safeParse({ origem: "inovacao:i09", nome: "P0 de Projetos", prazo: "2027-02-30" }).success, false);
  assert.equal(criarSchema.safeParse({ origem: "inovacao:i09", nome: "P0 de Projetos", horizonte: "H4" }).success, false);
  assert.equal(criarSchema.safeParse({ origem: "inovacao:i09", nome: "P0 de Projetos", responsavelEmail: "nao-e-email" }).success, false);
  assert.equal(criarSchema.safeParse({ origem: "inovacao:i09", nome: "P0 de Projetos", primeiraTarefa: { titulo: "x" } }).success, false);
});

test("ponte inovacao: ajuste exige horizonte ou stand by e nada alem disso passa", () => {
  assert.equal(ajustarSchema.safeParse({}).success, false);
  assert.equal(ajustarSchema.safeParse({ horizonte: "H2" }).success, true);
  assert.equal(ajustarSchema.safeParse({ horizonte: null }).success, true);
  assert.equal(ajustarSchema.safeParse({ standby: true }).success, true);
  const so = ajustarSchema.safeParse({ standby: false, status: "CONCLUIDO", nome: "trocado" });
  assert.equal(so.success, true);
  if (so.success) assert.deepEqual(Object.keys(so.data), ["standby"]); // campos de fora sao descartados
});

test("ponte inovacao: resumo de tarefas conta feitas, bloqueadas, atrasadas e percentual", () => {
  const hoje = new Date("2026-12-22T12:00:00.000Z");
  const d = (s: string) => new Date(`${s}T12:00:00.000Z`);
  const r = resumirTarefas([
    { status: "FEITO", dueDate: d("2026-12-01") }, // feita atrasada nao conta como atraso
    { status: "FAZENDO", dueDate: d("2026-12-10") }, // atrasada
    { status: "BLOQUEADO", dueDate: null },
    { status: "A_FAZER", dueDate: d("2027-01-10") },
  ], hoje);
  assert.deepEqual(r, { total: 4, feitas: 1, fazendo: 1, bloqueadas: 1, atrasadas: 1, percentual: 25 });
  assert.deepEqual(resumirTarefas([], hoje), { total: 0, feitas: 0, fazendo: 0, bloqueadas: 0, atrasadas: 0, percentual: 0 });
});

test("ponte inovacao: ao retomar do stand by volta para andamento so' se algo ja' comecou", () => {
  assert.equal(statusAoRetomar(true), "EM_ANDAMENTO");
  assert.equal(statusAoRetomar(false), "PLANEJADO");
});
