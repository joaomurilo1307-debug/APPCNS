"use client";

import { percentual } from "@/lib/custos/formato";

// Graficos do Comercial feitos a mao (SVG e CSS), sem biblioteca. Cada marca tem rotulo e dica (title), entao a cor nunca e' a unica pista.

export const COR_STATUS: Record<string, string> = {
  SIM: "#0f9d6b",
  "NÃO": "#d6455d",
  "EM ANDAMENTO": "#2f6fed",
  SUSPENSO: "#d9922b",
  CANCELADO: "#7b8794",
  "COTAÇÃO": "#8e5ce6",
  "NÃO ENVIADA": "#b8c0cc",
  ADITIVO: "#12a5a5",
  "SEM STATUS": "#d5dae1",
};

export type Fatia = { chave: string; rotulo: string; valor: number; cor: string; detalhe: string };

export function Rosca({ fatias, centro, legenda }: { fatias: Fatia[]; centro: string; legenda: string }) {
  const positivas = fatias.filter((f) => f.valor > 0);
  const total = positivas.reduce((s, f) => s + f.valor, 0);
  const raio = 58;
  const circ = 2 * Math.PI * raio;
  let acumulado = 0;
  return (
    <svg viewBox="0 0 180 180" className="h-44 w-44 shrink-0" role="img" aria-label={`${legenda}: ${centro}`}>
      <circle cx="90" cy="90" r={raio} fill="none" stroke="#eef1f4" strokeWidth="22" />
      {total > 0 &&
        positivas.map((f) => {
          const parte = (f.valor / total) * circ;
          const folga = positivas.length > 1 && parte > 3 ? 1.5 : 0;
          const deslocamento = acumulado;
          acumulado += parte;
          return (
            <circle key={f.chave} cx="90" cy="90" r={raio} fill="none" stroke={f.cor} strokeWidth="22" strokeDasharray={`${Math.max(parte - folga, 0.1)} ${circ}`} strokeDashoffset={-deslocamento} transform="rotate(-90 90 90)">
              <title>{`${f.rotulo}: ${f.detalhe}`}</title>
            </circle>
          );
        })}
      <text x="90" y="88" textAnchor="middle" className="fill-gray-900" style={{ fontSize: 22, fontWeight: 600 }}>
        {centro}
      </text>
      <text x="90" y="106" textAnchor="middle" className="fill-gray-500" style={{ fontSize: 10 }}>
        {legenda}
      </text>
    </svg>
  );
}

export type SerieBarra = { chave: string; rotulo: string; cor: string };

/** Barras empilhadas, uma por mes. `valores` tem um numero por serie. `margemEsq` (padrao 52) e' o espaco do eixo de valores: os de centenas de milhoes ("R$ 166,55 mi") pedem mais. */
export function BarrasMes({ meses, series, formatar, descricao, margemEsq = 52 }: { meses: { rotulo: string; valores: Record<string, number> }[]; series: SerieBarra[]; formatar: (v: number) => string; descricao: string; margemEsq?: number }) {
  const largura = 640;
  const altura = 200;
  const dir = 8;
  const topo = 10;
  const base = altura - 22;
  const totais = meses.map((m) => series.reduce((s, x) => s + (m.valores[x.chave] ?? 0), 0));
  const max = Math.max(0, ...totais);
  // o eixo de valores cresce com o maior rotulo (fonte de 9 px, uns 5,4 px por caractere): "R$ 166,55 mi" nao pode ser cortado na borda do grafico
  const rotulosDoEixo = [0, 0.5, 1].map((f) => (max > 0 ? formatar(max * f) : ""));
  const esq = Math.max(margemEsq, Math.ceil(Math.max(...rotulosDoEixo.map((t) => t.length)) * 5.4) + 8);
  const escala = max > 0 ? (base - topo) / max : 0;
  const passo = (largura - esq - dir) / Math.max(meses.length, 1);
  const larg = passo * 0.62;
  return (
    <svg viewBox={`0 0 ${largura} ${altura}`} className="h-auto w-full" role="img" aria-label={descricao}>
      {[0, 0.5, 1].map((f) => {
        const y = base - f * (base - topo);
        return (
          <g key={f}>
            <line x1={esq} x2={largura - dir} y1={y} y2={y} stroke="#e8ecf0" />
            <text x={esq - 6} y={y + 3} textAnchor="end" className="fill-gray-400" style={{ fontSize: 9 }}>
              {max > 0 ? formatar(max * f) : ""}
            </text>
          </g>
        );
      })}
      {meses.map((m, i) => {
        const x = esq + i * passo + (passo - larg) / 2;
        let y = base;
        return (
          <g key={m.rotulo}>
            {series.map((s) => {
              const v = m.valores[s.chave] ?? 0;
              if (v <= 0) return null;
              const h = Math.max(v * escala, 1);
              y -= h;
              return (
                <rect key={s.chave} x={x} y={y} width={larg} height={Math.max(h - 1, 0.5)} rx="2" fill={s.cor}>
                  <title>{`${m.rotulo} · ${s.rotulo}: ${formatar(v)}`}</title>
                </rect>
              );
            })}
            <text x={x + larg / 2} y={altura - 7} textAnchor="middle" className="fill-gray-500" style={{ fontSize: 10 }}>
              {m.rotulo}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function Legenda({ itens }: { itens: { rotulo: string; cor: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
      {itens.map((i) => (
        <li key={i.rotulo} className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: i.cor }} />
          {i.rotulo}
        </li>
      ))}
    </ul>
  );
}

/** Barra horizontal: a faixa clara e' o total e a escura (opcional) a parte que interessa. */
export function BarraH({ rotulo, total, parte, max, texto, cor = "#00A99D" }: { rotulo: string; total: number; parte?: number; max: number; texto: string; cor?: string }) {
  const pct = (v: number) => (max > 0 ? Math.min(100, Math.max(0, (v / max) * 100)) : 0);
  return (
    <div className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)_auto] items-center gap-3 text-[13px]" title={`${rotulo}: ${texto}`}>
      <span className="truncate text-gray-700">{rotulo}</span>
      <div className="relative h-3 rounded-full bg-gray-100">
        <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${pct(total)}%`, background: cor, opacity: parte === undefined ? 1 : 0.28 }} />
        {parte !== undefined && parte > 0 && <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${pct(parte)}%`, background: cor }} />}
      </div>
      <span className="whitespace-nowrap text-right tabular-nums text-gray-900">{texto}</span>
    </div>
  );
}

/** Taxa de fechamento contra a meta: a barra cresce ate a taxa e a marca preta e' a meta. */
export function Medidor({ valor, meta }: { valor: number | null; meta: number }) {
  const topo = Math.max(valor ?? 0, meta) * 1.25 || 1;
  const pv = valor === null ? 0 : (valor / topo) * 100;
  const pm = (meta / topo) * 100;
  const atingiu = valor !== null && valor >= meta;
  return (
    <div>
      <div className="relative h-4 rounded-full bg-gray-100">
        <div className={`absolute inset-y-0 left-0 rounded-full ${atingiu ? "bg-emerald-500" : "bg-amber-500"}`} style={{ width: `${Math.min(pv, 100)}%` }} />
        <div className="absolute -bottom-1 -top-1 w-0.5 bg-gray-900" style={{ left: `${pm}%` }} />
      </div>
      <div className="relative mt-2 h-4 text-[11px] text-gray-500">
        <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${Math.min(Math.max(pm, 6), 94)}%` }}>
          meta {percentual(meta)}
        </span>
      </div>
    </div>
  );
}
