import { exigirModulo } from "@/lib/acesso/servidor";

// Carteira de projetos do Nucleo: modulo restrito. So' ADMIN e quem for liberado em Usuarios > Acesso (VER consulta, EDITAR altera).
export default async function Layout({ children }: { children: React.ReactNode }) {
  await exigirModulo("carteira");
  return <>{children}</>;
}
