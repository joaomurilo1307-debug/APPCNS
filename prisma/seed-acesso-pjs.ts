// Acesso ao modulo EXCLUSIVO "pjs_cadastro" (aba PJs, cadastro do DP) para o Joao e a conta administrativa que ele usa: as mesmas pessoas do
// seed-acesso-custo-pessoal (lista em prisma/data/acesso_custo_pessoal.json, campos pessoas e contas). Motivo: o modulo e' exclusivo (nem ADMIN entra sem
// liberacao gravada) e o painel Usuarios > Acesso trava a lista de modulos de quem e' ADMIN, entao um administrador nao consegue se liberar pela tela.
// Nivel EDITAR (a tela cadastra e corrige). Uma vez por pessoa (marca na auditoria); quem nao for encontrada tenta de novo no proximo boot.
// So' mexe na linha de acesso desse modulo. O DP (nao-admin) e' liberado pelo painel Usuarios > Acesso. Nao imprime e-mail nem nome.
import { PrismaClient } from "@prisma/client";
import fs from "fs";
import path from "path";
import { acharPorEmail, acharUsuario } from "./achar-usuario";

const prisma = new PrismaClient();
const QUEM = "seed 16/12/2026";
const MODULO = "pjs_cadastro";
const NIVEL = "EDITAR" as const;
const dados = JSON.parse(fs.readFileSync(path.join(process.cwd(), "prisma", "data", "acesso_custo_pessoal.json"), "utf-8")) as {
  pessoas?: { chapa: string; nome: string }[];
  contas?: { email: string; nome: string }[];
};

async function liberar(userId: string, marca: string, via: string) {
  await prisma.acessoModulo.upsert({
    where: { userId_modulo: { userId, modulo: MODULO } },
    create: { userId, modulo: MODULO, permitido: true, nivel: NIVEL, concedidoPor: QUEM },
    update: { permitido: true, nivel: NIVEL, concedidoPor: QUEM },
  });
  await prisma.auditLog.create({ data: { userId, action: marca, entityType: "AcessoModulo", metadata: JSON.stringify({ modulo: MODULO, nivel: NIVEL, via }) } });
}

async function main() {
  const usuarios = await prisma.user.findMany({ select: { id: true, name: true } });
  let liberados = 0;
  let naoAchados = 0;
  for (const p of dados.pessoas ?? []) {
    const marca = `seed.acesso-pjs.${p.chapa}`;
    if (await prisma.auditLog.findFirst({ where: { action: marca }, select: { id: true } })) continue;
    const achado = await acharUsuario(prisma, p.chapa, p.nome, usuarios);
    if (!achado) {
      naoAchados++;
      continue;
    }
    await liberar(achado.id, marca, achado.via);
    liberados++;
  }
  for (const c of dados.contas ?? []) {
    const marca = `seed.acesso-pjs.conta.${c.email}`;
    if (await prisma.auditLog.findFirst({ where: { action: marca }, select: { id: true } })) continue;
    const achado = await acharPorEmail(prisma, c.email);
    if (!achado) {
      naoAchados++;
      continue;
    }
    await liberar(achado.id, marca, achado.via);
    liberados++;
  }
  console.log(`PJs (cadastro do DP): ${liberados} acesso(s) liberado(s) agora.`);
  if (naoAchados) console.log(`PJs (cadastro do DP): ${naoAchados} sem usuario no sistema (tenta de novo no proximo boot).`);
}

main()
  .catch((e) => {
    console.error("Falha ao liberar o acesso ao modulo PJs:", e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());