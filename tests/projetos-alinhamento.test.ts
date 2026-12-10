import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ler = (p: string) => readFileSync(p, "utf8");

test("demanda dirigida a um nucleo avisa quem gere o nucleo (gerente, coordenador, diretor), sem repetir quem ja foi avisado nem quem criou", () => {
  const rota = ler("src/app/api/demandas/route.ts");
  assert.ok(rota.includes("Demanda para o núcleo"));
  assert.ok(rota.includes("gerentes: { select"));
  assert.ok(rota.includes("coordenadores: { select"));
  assert.ok(rota.includes("diretores: { select"));
  assert.ok(rota.includes("id !== u.id && !atendentes.includes(id)"));
});

test("tarefa criada ou reatribuida avisa o novo responsavel no sino, so' se for outra pessoa", () => {
  const criar = ler("src/app/api/tasks/route.ts");
  assert.ok(criar.includes("avisarPessoas([task.assigneeId]"));
  assert.ok(criar.includes("task.assigneeId !== (session.user as any).id"));
  const editar = ler("src/app/api/tasks/[id]/route.ts");
  assert.ok(editar.includes("updated.assigneeId !== task.assigneeId && updated.assigneeId !== userId"));
  assert.ok(editar.includes("avisarPessoas([updated.assigneeId]"));
});

test("excluir demanda tambem apaga os avisos que apontavam para ela, antes de apagar a demanda", () => {
  const rota = ler("src/app/api/demandas/[id]/route.ts");
  const del = rota.slice(rota.indexOf("export async function DELETE"));
  assert.ok(del.includes("notification.deleteMany"));
  assert.ok(del.indexOf("notification.deleteMany") < del.indexOf("demanda.delete"));
});

test("a Geiziane tambem e' diretora de todos os nucleos de contrato (CCs da engenharia): so' ela, uma vez, so' acrescentando", () => {
  const dados = JSON.parse(ler("prisma/data/acessos_iniciais.json")) as { pessoas: { chapa: string; nucleoDiretorContratos?: boolean }[] };
  assert.deepEqual(dados.pessoas.filter((p) => p.nucleoDiretorContratos).map((p) => p.chapa), ["GMATIAS"]);
  const lista = JSON.parse(ler("prisma/data/nucleos_contratos_listagem.json")) as { name: string }[];
  assert.ok(lista.length >= 15 && lista.every((n) => typeof n.name === "string" && n.name.length > 0));
  const seed = ler("prisma/seed-nucleo-time.ts");
  assert.ok(seed.includes("nucleoDiretorContratos"));
  assert.ok(seed.includes("seed.nucleo-diretor-contratos."));
  assert.ok(seed.includes('tipo: "CONTRATO"'));
  assert.ok(seed.includes("nucleos_contratos_listagem.json"));
});

test("a Geiziane (diretora geral da engenharia) fica como diretora do nucleo ADM ENGENHARIA, so' ela, e o seed so' acrescenta", () => {
  const dados = JSON.parse(ler("prisma/data/acessos_iniciais.json")) as { pessoas: { chapa: string; nucleoDiretor?: string }[] };
  const diretoras = dados.pessoas.filter((p) => p.nucleoDiretor);
  assert.deepEqual(diretoras.map((p) => p.chapa), ["GMATIAS"]);
  assert.equal(diretoras[0].nucleoDiretor, "ADM ENGENHARIA");
  const seed = ler("prisma/seed-nucleo-time.ts");
  assert.ok(seed.includes("seed.nucleo-diretor."));
  assert.ok(seed.includes("diretores: { connect"));
  assert.ok(!seed.includes("diretores: { set"), "nunca troca a lista de diretores");
  assert.ok(!seed.includes("diretores: { disconnect"), "nunca tira diretor de ninguem");
});
