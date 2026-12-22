import { exigirModulo } from "@/lib/acesso/servidor";

export default async function AssistenteLayout({ children }: { children: React.ReactNode }) {
  await exigirModulo("assistente");
  return <>{children}</>;
}
