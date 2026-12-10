import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { exigirModulo } from "@/lib/acesso/servidor";
import { ocultaTelaContestacoes } from "@/lib/contestacoesServidor";
import { prisma } from "@/lib/prisma";

// Quem contesta (contratos/custos) ve as suas; o financeiro (modulo "Aprovar contestacoes de custo") ve todas e atualiza.
// Quem esta na lista "menu.ocultar.contestacoes" (Configuracao) nao abre a tela: volta para o inicio (o menu ja nao mostra o item).
export default async function Layout({ children }: { children: React.ReactNode }) {
  await exigirModulo("contestacoes_custo", "custos", "contratos");
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  const quem = user?.id ? await prisma.user.findUnique({ where: { id: user.id }, select: { email: true } }) : null;
  if (await ocultaTelaContestacoes(user, quem?.email)) redirect("/inicio");
  return <>{children}</>;
}
