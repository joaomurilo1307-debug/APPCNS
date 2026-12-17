import { exigirModulo } from "@/lib/acesso/servidor";

// Comercial: propostas e documentos externos dos contratos. So' ADMIN e quem for liberado em Usuarios > Acesso.
export default async function Layout({ children }: { children: React.ReactNode }) {
  await exigirModulo("comercial");
  return <>{children}</>;
}
