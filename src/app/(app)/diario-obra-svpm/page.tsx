import { Suspense } from "react";
import DiarioObraSvpm from "@/components/diarioObra/DiarioObraSvpm";

// Diario de Obra SVPM: calendario do mes + o RDO de topografia do dia escolhido (?data=AAAA-MM-DD).
export default function Page() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-gray-500">Carregando…</p>}>
      <DiarioObraSvpm />
    </Suspense>
  );
}
