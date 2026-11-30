// Dossie preso em "gerando" (30/11/2026): o registro velho vira ERRO (a tela para de recarregar) e o botao "cancelar" tira do
// "gerando" na hora. Banco: so' a base local de homologacao.
import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../src/lib/prisma";
import { GERANDO_VALE_MS, cancelarGeracao, chaveDaOc, liberarGeracoesMortas } from "../src/lib/dossie/salvar";

const url = new URL(process.env.DATABASE_URL ?? "");
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && url.pathname === "/consominas_gestao_itau_homologacao", "Testes permitidos somente na base local exclusiva de homologacao.");

const OCS = ["980001", "980002", "980003"];
const limpar = () => prisma.dossieOC.deleteMany({ where: { numOcp: { in: OCS } } });
const criar = (numOcp: string, status: string) => prisma.dossieOC.create({ data: { chave: chaveDaOc("1", numOcp), numOcp, codFil: "1", titulos: [], status } });
const statusDe = async (numOcp: string) => (await prisma.dossieOC.findUniqueOrThrow({ where: { chave: chaveDaOc("1", numOcp) } })).status;

test("gerando velho vira ERRO; recente e publicado ficam como estao; cancelar so' age em GERANDO", async () => {
  await limpar();
  try {
    await criar("980001", "GERANDO");
    await criar("980002", "GERANDO");
    await criar("980003", "PUBLICADO");
    // "agora" no futuro = os registros parecem velhos; so' os GERANDO mudam
    const daqui = new Date(Date.now() + GERANDO_VALE_MS + 60_000);
    assert.equal((await liberarGeracoesMortas(new Date())).count, 0, "recem marcado continua gerando");
    assert.equal((await liberarGeracoesMortas(daqui)).count, 2);
    assert.equal(await statusDe("980001"), "ERRO");
    assert.equal(await statusDe("980003"), "PUBLICADO", "publicado nao e' tocado");

    // cancelar
    await prisma.dossieOC.update({ where: { chave: chaveDaOc("1", "980002") }, data: { status: "GERANDO" } });
    assert.equal((await cancelarGeracao("1", "980002", "Fulana")).count, 1);
    const cancelado = await prisma.dossieOC.findUniqueOrThrow({ where: { chave: chaveDaOc("1", "980002") } });
    assert.equal(cancelado.status, "ERRO");
    assert.match(cancelado.motivo ?? "", /cancelada por Fulana/);
    // falhas: cancelar de novo, cancelar publicado, OC inexistente -> nada muda
    assert.equal((await cancelarGeracao("1", "980002", "Fulana")).count, 0);
    assert.equal((await cancelarGeracao("1", "980003", "Fulana")).count, 0);
    assert.equal(await statusDe("980003"), "PUBLICADO");
    assert.equal((await cancelarGeracao("1", "999999", null)).count, 0);
  } finally {
    await limpar();
    await prisma.$disconnect();
  }
});
