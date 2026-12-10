// Acessos iniciais da liberacao do novo controle de acesso (22/10/2026), para ninguem do financeiro ficar sem acesso quando o financeiro
// passa a ser liberado por pessoa, e para a Denise, o Allan e o Vitor ja nascerem com o que o Joao pediu. Roda no boot, uma vez por pessoa
// (marca "seed.acessos-iniciais.<chapa>" na auditoria); quem nao for encontrada tenta de novo no proximo boot.
//   financeiro        -> libera as telas de pagamento (SISPAG, programacao, conferencia de OC, recorrentes, alertas, notas, todas as OCs)
//   visao_total       -> tudo, menos o financeiro de pagamento; ve todos os projetos e todos os contratos
//   membro_projetos   -> so' Projetos (e o basico de rotina); bloqueia as demais telas
//   contratos: [...]  -> libera estes centros de custo (CCU) para a pessoa, somando aos que ela ja tem (so' os que existem como contrato;
//                        com "contratosMesmoSemFicha": true libera tambem os que ainda nao tem ficha de contrato -- centro novo ou antigo sem custo
//                        lido do Senior --, e os codigos precisam ter sido conferidos no Senior antes)
//   senior: ["58"]    -> vincula o login do Senior (CODUSU) a pessoa, para ela ver as OCs dela em Aprovacoes de OC; so' quando o codigo ja' foi
//                        sincronizado de la' (senao tenta de novo no proximo boot)
//   criar: {...}      -> so' quando a pessoa ainda nao tem conta (ex.: admitida depois da importacao do Senior): cria a conta como a importacao faz
//                        (primeiro acesso pendente, origem SENIOR), mas SEM senha utilizavel -- a temporaria o Joao define em Usuarios > Redefinir, e no
//                        primeiro login a pessoa confirma o e-mail e troca a senha. Se ja existir conta com a mesma matricula, usa essa (nao cria outra).
// Nao altera papel, senha nem nada alem das linhas de acesso (e da visao de projetos / contratos da Denise).
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";
import fs from "fs";
import path from "path";
import { vincularSeniorPorEmail } from "./achar-senior";
import { acharPorEmail, acharUsuario, escolherPorPalavra } from "./achar-usuario";

const prisma = new PrismaClient();
type Pessoa = { chapa: string; nome: string; perfil: string; escopoProjetos?: string; verTodosContratos?: boolean; bloquearOutros?: boolean; marca?: string; palavraNoNome?: string; emailPrefixo?: string; bloquear?: string[]; senior?: string[]; contratos?: string[]; contratosMesmoSemFicha?: boolean; criar?: { nome: string; email: string; matriculaSenior?: string } };
const dados = JSON.parse(fs.readFileSync(path.join(process.cwd(), "prisma", "data", "acessos_iniciais.json"), "utf-8")) as {
  perfis: Record<string, string[]>;
  todosOsModulos: string[];
  pessoas: Pessoa[];
  configuracoes?: Record<string, string>;
};
const QUEM = "seed 22/10/2026";

/** Conta nova para quem ainda nao tem (admitida depois da importacao do Senior). Devolve a conta, ou o motivo de nao ter conseguido (nunca derruba o seed). */
async function criarConta(criar: NonNullable<Pessoa["criar"]>): Promise<{ id: string; via: "matricula" | "criada" } | { erro: string }> {
  try {
    const matricula = criar.matriculaSenior;
    const mesmaMatricula = matricula ? await prisma.user.findUnique({ where: { matriculaSenior: matricula }, select: { id: true } }) : null;
    if (mesmaMatricula) return { id: mesmaMatricula.id, via: "matricula" };
    const nova = await prisma.user.create({
      data: {
        name: criar.nome,
        email: criar.email.trim().toLowerCase(),
        passwordHash: await bcrypt.hash(randomBytes(32).toString("hex"), 10), // ninguem sabe: a senha de verdade vem do Redefinir
        role: "COLABORADOR",
        active: true,
        primeiroAcesso: true,
        origemCadastro: "SENIOR",
        ...(matricula ? { matriculaSenior: matricula } : {}),
      },
      select: { id: true, email: true },
    });
    // o login do Senior e' a parte do e-mail antes do @: ja vincula, como a tela de Novo usuario faz (nao impede a criacao se falhar)
    await vincularSeniorPorEmail(prisma, nova.id, nova.email, "vinculo automatico por e-mail (seed, conta nova)").catch(() => null);
    return { id: nova.id, via: "criada" };
  } catch (e) {
    return { erro: String(e).slice(0, 160) };
  }
}

async function main() {
  const usuarios = await prisma.user.findMany({ select: { id: true, name: true } });
  const ligados: string[] = [];
  const naoAchados: string[] = [];

  for (const p of dados.pessoas) {
    const marca = `seed.acessos-iniciais.${p.chapa}${p.marca ? "." + p.marca : ""}`; // "marca" distingue uma segunda aplicacao na mesma pessoa
    if (await prisma.auditLog.findFirst({ where: { action: marca }, select: { id: true } })) continue;
    const achadoNaBusca = p.emailPrefixo
      ? await acharPorEmail(prisma, p.emailPrefixo)
      : p.palavraNoNome ? escolherPorPalavra(usuarios, p.palavraNoNome) : await acharUsuario(prisma, p.chapa, p.nome, usuarios);
    const criada = !achadoNaBusca && p.criar ? await criarConta(p.criar) : null;
    if (criada && "erro" in criada) {
      naoAchados.push(`${p.chapa} ${p.nome} (nao consegui criar a conta: ${criada.erro})`);
      continue;
    }
    const achado = achadoNaBusca ?? criada;
    if (!achado) {
      naoAchados.push(`${p.chapa} ${p.nome} (${p.perfil})`);
      continue;
    }
    if (p.senior?.length) {
      const existentes = await prisma.usuarioSenior.findMany({ where: { codigo: { in: p.senior } }, select: { codigo: true } });
      const faltam = p.senior.filter((c) => !existentes.some((e) => e.codigo === c));
      if (faltam.length) {
        naoAchados.push(`${p.chapa} ${p.nome} (Senior ${faltam.join(",")} ainda nao sincronizado)`);
        continue;
      }
    }
    const antes = await prisma.user.findUnique({ where: { id: achado.id }, select: { role: true, verTodosCustos: true, escopoProjetos: true } });
    const liberar = dados.perfis[p.perfil] ?? [];
    const bloquear = [...new Set([...(p.bloquearOutros ? dados.todosOsModulos.filter((m) => !liberar.includes(m)) : []), ...(p.bloquear ?? [])])];

    let contratosOk = 0;
    const contratosFora: string[] = [];
    await prisma.$transaction(async (tx) => {
      for (const modulo of liberar) {
        await tx.acessoModulo.upsert({
          where: { userId_modulo: { userId: achado.id, modulo } },
          create: { userId: achado.id, modulo, permitido: true, nivel: "EDITAR", concedidoPor: QUEM },
          update: { permitido: true, nivel: "EDITAR", concedidoPor: QUEM },
        });
      }
      for (const modulo of bloquear) {
        await tx.acessoModulo.upsert({
          where: { userId_modulo: { userId: achado.id, modulo } },
          create: { userId: achado.id, modulo, permitido: false, nivel: "EDITAR", concedidoPor: QUEM },
          update: { permitido: false, concedidoPor: QUEM },
        });
      }
      if (p.escopoProjetos || p.verTodosContratos !== undefined) {
        await tx.user.update({
          where: { id: achado.id },
          data: { ...(p.escopoProjetos ? { escopoProjetos: p.escopoProjetos } : {}), ...(p.verTodosContratos !== undefined ? { verTodosCustos: p.verTodosContratos } : {}) },
        });
      }
      for (const codccu of p.contratos ?? []) {
        if (!p.contratosMesmoSemFicha && !(await tx.contrato.findUnique({ where: { codccu }, select: { id: true } }))) { contratosFora.push(codccu); continue; }
        await tx.acessoCentroCusto.upsert({
          where: { userId_codccu: { userId: achado.id, codccu } },
          create: { userId: achado.id, codccu, area: "AMBOS", concedidoPor: QUEM },
          update: {},
        });
        contratosOk++;
      }
      for (const codigo of p.senior ?? []) {
        await tx.vinculoSenior.upsert({
          where: { userId_codigo: { userId: achado.id, codigo } },
          create: { userId: achado.id, codigo, criadoPor: QUEM },
          update: {},
        });
      }
      await tx.auditLog.create({
        data: { action: marca, entityType: "User", entityId: achado.id, metadata: JSON.stringify({ chapa: p.chapa, perfil: p.perfil, via: achado.via, liberou: liberar.length, bloqueou: bloquear.length, senior: p.senior ?? [], contratos: contratosOk, contratosForaDaLista: contratosFora, antes }) },
      });
    });
    ligados.push(`${p.chapa}/${p.perfil}/${achado.via} [antes: papel=${antes?.role} verTodosCustos=${antes?.verTodosCustos} projetos=${antes?.escopoProjetos}]${p.contratos ? ` contratos+${contratosOk}${contratosFora.length ? ` (fora da lista: ${contratosFora.join(",")})` : ""}` : ""}`);
  }
  // configuracoes de partida (so' cria se ainda nao existir; nunca sobrescreve o que o financeiro editou na tela)
  for (const [chave, valor] of Object.entries(dados.configuracoes ?? {})) {
    await prisma.configuracao.upsert({ where: { chave }, update: {}, create: { chave, valor } });
  }
  console.log(`Acessos iniciais: ${ligados.length} aplicados (${ligados.join(", ") || "-"}); nao encontrados: ${naoAchados.length ? naoAchados.join(" | ") : "nenhum"}.`);
}

main()
  .catch((e) => {
    console.error("Falha nos acessos iniciais:", e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
