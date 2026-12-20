"use client";

import { Suspense } from "react";
import RitoDeGestaoView from "@/components/rito/RitoDeGestaoView";

export default function RitoDeGestaoPage() {
  return (
    <div className="mx-auto max-w-[1500px] p-6">
      <Suspense fallback={<div className="text-sm text-gray-500">Carregando...</div>}>
        <RitoDeGestaoView />
      </Suspense>
    </div>
  );
}
