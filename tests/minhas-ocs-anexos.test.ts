// Minhas OCs (30/11/2026): quem emitiu a OC anexa; outra pessoa nao ve; sem vinculo com a Senior nao ve; o financeiro ve e remove
// qualquer anexo; anexo antes do dossie cria o registro vazio e continua ligado quando o dossie e' gerado. Banco: so' a base local de homologacao.
import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import { prisma } from "../src/lib/prisma";
import { acessoAosAnexosDaOc, dossieDaOc, dossieParaAnexar, emitiu, numeroDeOcValido } from "../src/lib/acesso/anexosOc";
import { incluirAnexo, listarAnexos } from "../src/lib/dossie/anexos";
import { chaveDaOc, salvarDossie } from "../src/lib/dossie/salvar";
import { limparCacheDeAcesso } from "../src/lib/acesso/servidor";

const url = new URL(process.env.DATABASE_URL ?? "");
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && url.pathname === "/consominas_gestao_itau_homologacao", "Testes permitidos somente na base local exclusiva de homologacao.");

const OC = "990001";
const OC_SEM_FILIAL = "990002";
const P = "teste-minhas-ocs";

async function pessoa(id: string, role: string, codigoSenior?: string) {
  await prisma.user.create({ data: { id, email: `${id}@teste.local`, name: id, passwordHash: "x", role: role as any } });
  if (codigoSenior) await prisma.vinculoSenior.create({ data: { userId: id, codigo: codigoSenior } });
  return { id, role };
}

async function limpar() {
  const dossies = await prisma.dossieOC.findMany({ where: { numOcp: { in: [OC, OC_SEM_FILIAL] } }, select: { id: true } });
  await prisma.dossieAnexo.deleteMany({ where: { dossieId: { in: dossies.map((d) => d.id) } } });
  await prisma.dossieOC.deleteMany({ where: { numOcp: { in: [OC, OC_SEM_FILIAL] } } });
  await prisma.aprovacaoSenior.deleteMany({ where: { numOcp: { in: [OC, OC_SEM_FILIAL] } } });
  await prisma.auditLog.deleteMany({ where: { userId: { startsWith: P } } });
  await prisma.user.deleteMany({ where: { id: { startsWith: P } } });
  limparCacheDeAcesso();
}

const pdfDeUmaPagina = async () => {
  const d = await PDFDocument.create();
  d.addPage([300, 400]);
  return d.save();
};

test("emitiu: codigo exato (17 nao casa com 177), vazio e 0 nunca casam", () => {
  assert.equal(emitiu("17", ["17"]), true);
  assert.equal(emitiu(" 17 ", ["17"]), true);
  assert.equal(emitiu("17", ["177"]), false);
  assert.equal(emitiu(null, ["17"]), false);
  assert.equal(emitiu("0", ["0"]), false);
  assert.equal(numeroDeOcValido("15473"), true);
  assert.equal(numeroDeOcValido("1 OR 1=1"), false);
  assert.equal(numeroDeOcValido("../x"), false);
});

test("acesso e ciclo do anexo antes e depois do dossie", async () => {
  await limpar();
  try {
    const base = { dataEmissao: new Date(), fornecedorCodigo: "123", fornecedorNome: "FORNECEDOR TESTE", valor: 500, numApr: "1", situacaoAtual: "ANA" };
    await prisma.aprovacaoSenior.create({ data: { ...base, numOcp: OC, codFil: "1", criadorCod: "9901" } as any });
    await prisma.aprovacaoSenior.create({ data: { ...base, numOcp: OC_SEM_FILIAL, codFil: null, criadorCod: "9901" } as any });

    const emissor = await pessoa(`${P}-emissor`, "COLABORADOR", "9901");
    const outro = await pessoa(`${P}-outro`, "COLABORADOR", "9902");
    const semVinculo = await pessoa(`${P}-semvinculo`, "COLABORADOR");
    const financeiro = await pessoa(`${P}-fin`, "APROVADOR");
    await prisma.acessoModulo.create({ data: { userId: financeiro.id, modulo: "conferencia_oc", permitido: true } });
    const visualizador = await pessoa(`${P}-visu`, "VISUALIZADOR", "9901");

    // caminho feliz: emissor ve e inclui, mas nao remove anexo dos outros
    assert.deepEqual(await acessoAosAnexosDaOc(emissor, OC), { ver: true, incluir: true, removerQualquer: false });
    // falhas: outra pessoa, sem vinculo, numero malicioso
    assert.equal((await acessoAosAnexosDaOc(outro, OC)).ver, false, "outra pessoa nao ve a OC alheia");
    assert.equal((await acessoAosAnexosDaOc(semVinculo, OC)).ver, false, "sem vinculo com a Senior nao ve");
    assert.equal((await acessoAosAnexosDaOc(emissor, "1 OR 1=1")).ver, false);
    // VISUALIZADOR (nivel VER) que emitiu: nao inclui
    assert.equal((await acessoAosAnexosDaOc(visualizador, OC)).incluir, false, "so' consulta nao anexa");
    // financeiro ve e remove tudo
    assert.deepEqual(await acessoAosAnexosDaOc(financeiro, OC), { ver: true, incluir: true, removerQualquer: true });
    // bloqueio gravado do modulo tira o emissor
    await prisma.acessoModulo.create({ data: { userId: outro.id, modulo: "minhas_ocs", permitido: false } });
    await prisma.vinculoSenior.create({ data: { userId: outro.id, codigo: "9901" } });
    limparCacheDeAcesso();
    assert.equal((await acessoAosAnexosDaOc(outro, OC)).incluir, false, "modulo bloqueado nao anexa, mesmo emissor");

    // anexo antes do dossie: cria o registro vazio na chave da OC
    assert.equal(await dossieDaOc(OC), null);
    const vazio = await dossieParaAnexar(OC);
    const registro = await prisma.dossieOC.findUniqueOrThrow({ where: { id: vazio.id } });
    assert.equal(registro.chave, chaveDaOc("1", OC));
    assert.equal(registro.status, "AGUARDANDO_GERACAO");
    assert.equal(registro.arquivoPath, null);
    await incluirAnexo(vazio.id, { nome: "orcamento.pdf", bytes: await pdfDeUmaPagina() }, { id: emissor.id, nome: "emissor" });
    assert.equal((await dossieParaAnexar(OC)).id, vazio.id, "segundo anexo reaproveita o mesmo registro");

    // dossie gerado depois (mesmo upsert da geracao automatica): o registro e' o mesmo e o anexo continua
    const gerado = await salvarDossie({ chave: chaveDaOc("1", OC), numOcp: OC, codFil: "1", titulos: ["T1"], status: "PUBLICADO" });
    assert.equal(gerado.id, vazio.id);
    assert.deepEqual((await listarAnexos(gerado.id)).map((a) => a.nome), ["orcamento.pdf"]);

    // falha: OC sem filial gravada e Senior inacessivel -> erro, nada criado
    await assert.rejects(dossieParaAnexar(OC_SEM_FILIAL));
    assert.equal(await dossieDaOc(OC_SEM_FILIAL), null);
  } finally {
    await limpar();
    await prisma.$disconnect();
  }
});
