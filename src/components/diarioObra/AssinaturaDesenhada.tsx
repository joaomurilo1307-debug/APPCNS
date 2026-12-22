"use client";

// Assinatura desenhada com o mouse, a caneta ou o dedo (18/12/2026), no lugar do nome digitado. Gera um PNG transparente (data URL) que vai
// junto com o relatorio no Salvar. No modo consulta mostra a imagem.

import { useEffect, useRef, useState } from "react";

const ALTURA = 170;

export default function AssinaturaDesenhada({
  titulo,
  valor,
  mudar,
  editando,
  nomeAntigo,
}: {
  titulo: string;
  valor: string;
  mudar: (png: string) => void;
  editando: boolean;
  /** relatorios de antes de 18/12/2026: o nome que tinha sido digitado */
  nomeAntigo?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const desenhando = useRef(false);
  const ultimo = useRef<{ x: number; y: number } | null>(null);
  const [temTraco, setTemTraco] = useState(!!valor);

  // prepara o quadro na largura do bloco (nitido em tela de alta densidade) e redesenha a assinatura que ja existia
  useEffect(() => {
    if (!editando) return;
    const c = canvasRef.current;
    if (!c) return;
    const escala = Math.min(2, window.devicePixelRatio || 1);
    // o quadro nao pode influenciar a medida do espaco que ele vai ocupar
    c.style.width = "0px";
    const largura = c.parentElement?.clientWidth || 500;
    c.width = Math.round(largura * escala);
    c.height = Math.round(ALTURA * escala);
    c.style.width = `${largura}px`;
    c.style.height = `${ALTURA}px`;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(escala, 0, 0, escala, 0, 0);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#1a1a2e";
    ctx.lineWidth = 2.4;
    if (valor) {
      const img = new Image();
      img.onload = () => {
        // assinada no computador e aberta no celular (ou o contrario): cabe no quadro sem esticar
        const k = Math.min(largura / img.width, ALTURA / img.height);
        ctx.drawImage(img, (largura - img.width * k) / 2, (ALTURA - img.height * k) / 2, img.width * k, img.height * k);
      };
      img.src = valor;
    }
    setTemTraco(!!valor);
    // so' ao entrar no modo edicao: redesenhar a cada traco apagaria o que esta sendo feito
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editando]);

  const ponto = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  function comecar(e: React.PointerEvent<HTMLCanvasElement>) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    desenhando.current = true;
    const p = ponto(e);
    ultimo.current = p;
    const ctx = e.currentTarget.getContext("2d");
    if (ctx) {
      // um toque sem arrastar vira um pontinho
      ctx.beginPath();
      ctx.arc(p.x, p.y, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fillStyle = ctx.strokeStyle as string;
      ctx.fill();
    }
  }

  function mover(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!desenhando.current || !ultimo.current) return;
    const ctx = e.currentTarget.getContext("2d");
    if (!ctx) return;
    // os eventos agrupados pelo navegador deixam o traco liso mesmo com o mouse rapido
    const eventos = typeof e.nativeEvent.getCoalescedEvents === "function" ? e.nativeEvent.getCoalescedEvents() : [e.nativeEvent];
    const r = e.currentTarget.getBoundingClientRect();
    ctx.beginPath();
    ctx.moveTo(ultimo.current.x, ultimo.current.y);
    for (const ev of eventos.length ? eventos : [e.nativeEvent]) {
      const p = { x: ev.clientX - r.left, y: ev.clientY - r.top };
      ctx.lineTo(p.x, p.y);
      ultimo.current = p;
    }
    ctx.stroke();
  }

  function terminar(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!desenhando.current) return;
    desenhando.current = false;
    ultimo.current = null;
    setTemTraco(true);
    mudar(e.currentTarget.toDataURL("image/png"));
  }

  function limpar() {
    const c = canvasRef.current;
    const ctx = c?.getContext("2d");
    if (c && ctx) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.restore();
    }
    setTemTraco(false);
    mudar("");
  }

  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">{titulo}</span>
        {editando && (
          <button type="button" onClick={limpar} disabled={!temTraco} className="rounded-md border border-gray-200 px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-40">
            Limpar
          </button>
        )}
      </div>
      {editando ? (
        <div className="relative overflow-hidden rounded-xl border-2 border-dashed border-brand/40 bg-white">
          <canvas
            ref={canvasRef}
            onPointerDown={comecar}
            onPointerMove={mover}
            onPointerUp={terminar}
            onPointerCancel={terminar}
            aria-label={`Quadro para ${titulo.toLowerCase()}: desenhe com o mouse ou o dedo`}
            className="block cursor-crosshair"
            style={{ touchAction: "none", height: ALTURA }}
          />
          {/* linha de base, como na folha de papel */}
          <span className="pointer-events-none absolute inset-x-6 bottom-8 border-b border-gray-300" />
          {!temTraco && <span className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm text-gray-300">Assine aqui com o mouse ou o dedo</span>}
        </div>
      ) : valor ? (
        <div className="flex items-center justify-center rounded-xl border border-gray-100 bg-white p-2" style={{ height: ALTURA }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={valor} alt={titulo} className="max-h-full max-w-full object-contain" />
        </div>
      ) : (
        <p className="flex items-center justify-center rounded-xl border border-dashed border-gray-200 bg-gray-50/70 text-sm text-gray-400" style={{ height: ALTURA }}>
          {nomeAntigo ? <span>Nome registrado: <span className="font-medium text-gray-700">{nomeAntigo}</span></span> : "Sem assinatura"}
        </p>
      )}
    </div>
  );
}
