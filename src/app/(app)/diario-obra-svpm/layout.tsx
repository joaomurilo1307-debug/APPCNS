import type { Metadata } from "next";
import { exigirModulo } from "@/lib/acesso/servidor";

// No celular o Diario se instala como aplicativo proprio (nome, icone e abertura direto no relatorio): manifesto separado do sistema.
export const metadata: Metadata = {
  title: "Diário de Obra SVPM",
  manifest: "/diario-obra.webmanifest",
  icons: { icon: [{ url: "/diario-icon-192.png", sizes: "192x192", type: "image/png" }], apple: "/diario-apple-touch-icon.png" },
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Diário de Obra" },
};

// Diario de Obra SVPM: quem nao tem o modulo (Usuarios > Acesso) volta para o inicio, mesmo digitando o endereco.
export default async function Layout({ children }: { children: React.ReactNode }) {
  await exigirModulo("diario_obra_svpm");
  return <>{children}</>;
}
