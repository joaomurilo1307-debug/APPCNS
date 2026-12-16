"use client";

import { Suspense } from "react";
import PjsView from "@/components/pjs/PjsView";

export default function PjsPage() {
  return (
    <div className="mx-auto max-w-[1500px] p-6">
      <Suspense fallback={<div className="text-sm text-gray-500">Carregando...</div>}>
        <PjsView />
      </Suspense>
    </div>
  );
}
