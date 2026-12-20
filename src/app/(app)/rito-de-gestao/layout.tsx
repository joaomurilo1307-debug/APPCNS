import { exigirModulo } from "@/lib/acesso/servidor";

export default async function RitoDeGestaoLayout({ children }: { children: React.ReactNode }) {
  await exigirModulo("rito_gestao");
  return <>{children}</>;
}
