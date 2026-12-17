import { exigirModulo } from "@/lib/acesso/servidor";

// Inventario de equipamentos e licencas: dados pessoais dos colaboradores. So' ADMIN e quem for liberado em Usuarios > Acesso.
export default async function Layout({ children }: { children: React.ReactNode }) {
  await exigirModulo("inventario");
  return <>{children}</>;
}
