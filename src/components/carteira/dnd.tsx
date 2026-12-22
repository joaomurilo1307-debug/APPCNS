"use client";

// Arrastar e soltar (@dnd-kit, o mesmo da Sprint): cartao arrastavel, area que recebe e a trava que evita abrir a gaveta ao soltar.
import { useRef, type ReactNode } from "react";
import { PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import type { Contexto } from "@/lib/carteira/regras";
import type { PessoaCarteira } from "@/lib/carteira/tipos";
import { CartaoBase } from "./ui";

export function useSensoresDeArrastar() {
  return useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
}

/** Depois de soltar, o navegador ainda dispara um clique no cartao: a trava ignora esse clique por um instante. */
export function useTravaDeClique() {
  const trava = useRef(false);
  return {
    travar: () => {
      trava.current = true;
      setTimeout(() => {
        trava.current = false;
      }, 250);
    },
    travada: () => trava.current,
  };
}

export function CartaoArrastavel({ c, pessoas, aoAbrir, arrastavel, rodape }: { c: Contexto; pessoas: Map<string, PessoaCarteira>; aoAbrir: () => void; arrastavel: boolean; rodape?: ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: c.item.id, disabled: !arrastavel });
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`, zIndex: 40, position: "relative" as const } : undefined;
  return (
    <div
      ref={setNodeRef}
      style={style}
      {...(arrastavel ? { ...listeners, ...attributes } : {})}
      className={`rounded-xl ${arrastavel ? "cursor-grab active:cursor-grabbing" : ""} ${isDragging ? "shadow-elevated ring-2 ring-brand/40" : ""}`}
    >
      <CartaoBase c={c} pessoas={pessoas} aoAbrir={aoAbrir} rodape={rodape} />
    </div>
  );
}

export function AreaSolta({ id, className, children }: { id: string; className: string; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} className={`${className} ${isOver ? "ring-2 ring-brand/50" : ""}`}>
      {children}
    </div>
  );
}
