import { exigirModulo } from "@/lib/acesso/servidor";

// Diario de Obra SVPM: quem nao tem o modulo (Usuarios > Acesso) volta para o inicio, mesmo digitando o endereco.
export default async function Layout({ children }: { children: React.ReactNode }) {
  await exigirModulo("diario_obra_svpm");
  return <>{children}</>;
}
