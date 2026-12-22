import { Suspense } from "react";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import AbrirDiario from "@/components/diarioObra/AbrirDiario";

// Diario de Obra SVPM: calendario do mes + o RDO de topografia do dia escolhido (?data=AAAA-MM-DD).
// O usuario vai na propria pagina porque ela tambem abre sem internet (copia guardada no aparelho): e' ele que diz de quem sao os dados guardados.
export default async function Page() {
  const session = await getServerSession(authOptions);
  const u = session?.user as any;
  return (
    <Suspense fallback={<p className="p-6 text-sm text-gray-500">Carregando…</p>}>
      <AbrirDiario usuario={{ id: u?.id ?? "", nome: u?.name ?? "" }} />
    </Suspense>
  );
}
