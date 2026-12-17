import { exigirModulo } from "@/lib/acesso/servidor";

// Chave propria desde 17/12/2026 (catalogo: origem "programacao_pagamento"): quem ja via continua vendo; o admin pode bloquear so' esta tela.
// A pagina le /api/titulos-pagar, que segue com o acesso da Programacao de pagamento.
export default async function Layout({ children }: { children: React.ReactNode }) {
  await exigirModulo("pagamentos_realizados");
  return <>{children}</>;
}
