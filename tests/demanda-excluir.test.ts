import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { avaliarExclusaoDemanda } from "../src/lib/demandaExcluir";

const STATUS = ["NOVA", "EM_ANALISE", "EM_PROJETO", "CONCLUIDA", "RECUSADA"];
const admin = { id: "u-admin", role: "ADMIN" };
const autor = { id: "u-autor", role: "COLABORADOR" };
const outro = { id: "u-outro", role: "COLABORADOR" };

test("administrador exclui qualquer demanda, de qualquer pessoa e em qualquer situacao", () => {
  for (const status of STATUS) assert.equal(avaliarExclusaoDemanda(admin, { solicitanteId: autor.id, status }).ok, true, status);
});

test("quem abriu exclui enquanto a demanda esta NOVA e depois de RECUSADA", () => {
  for (const status of ["NOVA", "RECUSADA"]) assert.equal(avaliarExclusaoDemanda(autor, { solicitanteId: autor.id, status }).ok, true, status);
});

test("quem abriu NAO exclui em analise, em projeto ou concluida: recebe o motivo", () => {
  for (const status of ["EM_ANALISE", "EM_PROJETO", "CONCLUIDA"]) {
    const r = avaliarExclusaoDemanda(autor, { solicitanteId: autor.id, status });
    assert.equal(r.ok, false, status);
    assert.match(r.erro ?? "", /gestão|administrador/);
  }
});

test("outra pessoa, que nao e administrador, nao exclui nem a demanda NOVA", () => {
  for (const status of STATUS) {
    const r = avaliarExclusaoDemanda(outro, { solicitanteId: autor.id, status });
    assert.equal(r.ok, false, status);
    assert.match(r.erro ?? "", /quem abriu/);
  }
});

test("contratante (CLIENTE) cancela a propria demanda NOVA, mas nao a de outra pessoa", () => {
  const cli = { id: "u-cli", role: "CLIENTE" };
  assert.equal(avaliarExclusaoDemanda(cli, { solicitanteId: cli.id, status: "NOVA" }).ok, true);
  assert.equal(avaliarExclusaoDemanda(cli, { solicitanteId: autor.id, status: "NOVA" }).ok, false);
});

test("perfil escrito diferente de ADMIN (minusculo, vazio ou parecido) nao vira administrador", () => {
  for (const role of ["admin", "Admin", "", "ADMINISTRADOR"]) assert.equal(avaliarExclusaoDemanda({ id: "x", role }, { solicitanteId: autor.id, status: "NOVA" }).ok, false, role);
});

test("a rota DELETE e a tela usam a mesma regra e as travas: so' consulta, ver a demanda, copia na auditoria antes de apagar", () => {
  const rota = readFileSync("src/app/api/demandas/[id]/route.ts", "utf8");
  assert.match(rota, /export async function DELETE/);
  const del = rota.slice(rota.indexOf("export async function DELETE"));
  assert.match(del, /negarSeSoConsulta/);
  assert.match(del, /podeVerDemanda/);
  assert.match(del, /avaliarExclusaoDemanda/);
  assert.ok(del.indexOf("auditLog.create") > -1 && del.indexOf("auditLog.create") < del.indexOf("demanda.delete"), "a copia vai para a auditoria antes de apagar");
  assert.match(rota, /podeExcluir: avaliarExclusaoDemanda/);
  const tela = readFileSync("src/components/demandas/DemandaDetalhe.tsx", "utf8");
  assert.match(tela, /Excluir demanda/);
  assert.match(tela, /method: "DELETE"/);
  assert.match(tela, /podeExcluir/);
});
