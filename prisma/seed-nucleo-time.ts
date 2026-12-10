// Coloca o time da Geiziane (engenharia) no nucleo "ADM ENGENHARIA" (pedido do Joao, 10/12/2026: "coloque eles dentro do nucleo adm engenharia").
// Le as pessoas de prisma/data/acessos_iniciais.json que tem o campo "nucleo" e acha a conta pelo mesmo "emailPrefixo" do acesso
// (com o "@" no fim = so' esse e-mail; zero ou mais de uma conta = nao liga ninguem, nunca chuta).
//
// Roda sozinho no boot (sem variavel de ambiente) e e' seguro repetir:
//   - uma marca por pessoa ("seed.nucleo-time.<chapa>") na auditoria: roda uma vez; quem nao for encontrada (cadastro novo) tenta de novo no
//     proximo boot; quem o Joao tirar do nucleo depois nao volta;
//   - ao contrario do seed-nucleos-pessoas (que so' liga quem ainda nao tem nucleo), este COLOCA a pessoa no nucleo pedido, mesmo que ela estivesse
//     em outro, e guarda o nucleo anterior na auditoria (metadata.nucleoAnteriorId) para desfazer;
//   - nao cria nucleo (se ainda nao existir, tenta no proximo boot) e nao mexe em gerente, coordenador, diretor, papel, senha, acessos nem projetos.
import { PrismaClient } from "@prisma/client";
import fs from "fs";
import path from "path";
import { acharPorEmail } from "./achar-usuario";

const prisma = new PrismaClient();

type Pessoa = { chapa: string; nome: string; emailPrefixo?: string; nucleo?: string; nucleoDiretor?: string; nucleoDiretorContratos?: boolean };
const dados = JSON.parse(fs.readFileSync(path.join(process.cwd(), "prisma", "data", "acessos_iniciais.json"), "utf-8")) as { pessoas: Pessoa[] };

async function main() {
  const nucleos = new Map((await prisma.nucleo.findMany({ select: { id: true, name: true } })).map((n) => [n.name, n.id]));
  const colocadas: string[] = [];
  const pendentes: string[] = [];

  for (const p of dados.pessoas) {
    if (!p.nucleo || !p.emailPrefixo) continue;
    const marca = `seed.nucleo-time.${p.chapa}`;
    if (await prisma.auditLog.findFirst({ where: { action: marca }, select: { id: true } })) continue;
    const nucleoId = nucleos.get(p.nucleo);
    if (!nucleoId) {
      pendentes.push(`${p.chapa} (nucleo "${p.nucleo}" ainda nao existe)`);
      continue;
    }
    const achado = await acharPorEmail(prisma, p.emailPrefixo);
    if (!achado) {
      pendentes.push(`${p.chapa} (${p.emailPrefixo} nao encontrado, ou mais de uma conta)`);
      continue;
    }
    const antes = await prisma.user.findUnique({ where: { id: achado.id }, select: { nucleoId: true } });
    await prisma.$transaction([
      prisma.user.update({ where: { id: achado.id }, data: { nucleoId } }),
      prisma.auditLog.create({
        data: { action: marca, entityType: "User", entityId: achado.id, metadata: JSON.stringify({ nucleo: p.nucleo, nucleoAnteriorId: antes?.nucleoId ?? null, via: achado.via }) },
      }),
    ]);
    colocadas.push(`${p.chapa} -> ${p.nucleo}${antes?.nucleoId && antes.nucleoId !== nucleoId ? " (estava em outro nucleo)" : ""}`);
  }
  // diretor(a) do nucleo (campo "nucleoDiretor"): so' ACRESCENTA (connect), uma vez por pessoa (marca propria); nunca tira nem troca ninguem.
  // Quem e' diretor, gerente ou coordenador do nucleo ve e gere as demandas e os projetos dele (src/lib/permissions.ts).
  const diretoras: string[] = [];
  for (const p of dados.pessoas) {
    if (!p.nucleoDiretor || !p.emailPrefixo) continue;
    const marca = `seed.nucleo-diretor.${p.chapa}`;
    if (await prisma.auditLog.findFirst({ where: { action: marca }, select: { id: true } })) continue;
    const nucleoId = nucleos.get(p.nucleoDiretor);
    if (!nucleoId) {
      pendentes.push(`${p.chapa} (nucleo "${p.nucleoDiretor}" ainda nao existe)`);
      continue;
    }
    const achado = await acharPorEmail(prisma, p.emailPrefixo);
    if (!achado) {
      pendentes.push(`${p.chapa} (${p.emailPrefixo} nao encontrado, ou mais de uma conta)`);
      continue;
    }
    await prisma.$transaction([
      prisma.nucleo.update({ where: { id: nucleoId }, data: { diretores: { connect: { id: achado.id } } } }),
      prisma.auditLog.create({ data: { action: marca, entityType: "Nucleo", entityId: nucleoId, metadata: JSON.stringify({ diretor: achado.id, via: achado.via }) } }),
    ]);
    diretoras.push(`${p.chapa} -> diretor(a) de ${p.nucleoDiretor}`);
  }
  // diretor(a) de TODOS os nucleos de contrato (campo "nucleoDiretorContratos": true) = "diretora de todos os CCs da engenharia" (Joao, 10/12/2026).
  // Nucleos de contrato = os de tipo CONTRATO (MRN, AGA, SVPM...) mais os nomes da listagem prisma/data/nucleos_contratos_listagem.json.
  // So' ACRESCENTA (connect), uma vez por pessoa (marca "seed.nucleo-diretor-contratos.<chapa>"): nucleo de contrato criado depois nao entra sozinho
  // e quem o Joao tirar de um nucleo depois nao volta. Para desfazer: tela de Nucleos (diretores) ou Usuarios > acesso.
  const nomesContratos = (JSON.parse(fs.readFileSync(path.join(process.cwd(), "prisma", "data", "nucleos_contratos_listagem.json"), "utf-8")) as { name: string }[]).map((n) => n.name);
  const diretorasContratos: string[] = [];
  for (const p of dados.pessoas) {
    if (!p.nucleoDiretorContratos || !p.emailPrefixo) continue;
    const marca = `seed.nucleo-diretor-contratos.${p.chapa}`;
    if (await prisma.auditLog.findFirst({ where: { action: marca }, select: { id: true } })) continue;
    const alvos = await prisma.nucleo.findMany({ where: { OR: [{ tipo: "CONTRATO" }, { name: { in: nomesContratos } }] }, select: { id: true, name: true } });
    if (alvos.length === 0) {
      pendentes.push(`${p.chapa} (nenhum nucleo de contrato existe ainda)`);
      continue;
    }
    const achado = await acharPorEmail(prisma, p.emailPrefixo);
    if (!achado) {
      pendentes.push(`${p.chapa} (${p.emailPrefixo} nao encontrado, ou mais de uma conta)`);
      continue;
    }
    await prisma.$transaction(async (tx) => {
      for (const n of alvos) await tx.nucleo.update({ where: { id: n.id }, data: { diretores: { connect: { id: achado.id } } } });
      await tx.auditLog.create({ data: { action: marca, entityType: "Nucleo", metadata: JSON.stringify({ diretor: achado.id, via: achado.via, nucleos: alvos.map((n) => n.name) }) } });
    });
    diretorasContratos.push(`${p.chapa} -> diretor(a) de ${alvos.length} nucleos de contrato`);
  }
  console.log(`Direcao dos nucleos de contrato: ${diretorasContratos.length} acrescentadas (${diretorasContratos.join(", ") || "-"}).`);
  console.log(`Direcao do nucleo: ${diretoras.length} acrescentadas (${diretoras.join(", ") || "-"}).`);
  console.log(`Time da engenharia no nucleo: ${colocadas.length} colocadas (${colocadas.join(", ") || "-"}); pendentes: ${pendentes.length ? pendentes.join(" | ") : "nenhuma"}.`);
}

main()
  .catch((e) => {
    console.error("seed-nucleo-time falhou:", e);
  })
  .finally(() => prisma.$disconnect());
