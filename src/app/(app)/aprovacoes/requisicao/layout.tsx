import { exigirModulo } from "@/lib/acesso/servidor";

// Chave propria desde 17/12/2026 (catalogo: origem "aprovacoes_oc" ou "aprovacoes_oc_todas"): quem ja via continua vendo; o admin pode bloquear so' esta tela.
export default async function Layout({ children }: { children: React.ReactNode }) {
  await exigirModulo("aprovacoes_requisicao");
  return <>{children}</>;
}
