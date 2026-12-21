// Rito de Gestao: a geometria dos graficos (PURA: so' numeros e texto de caminho SVG, sem React), para ficar testavel. Aqui moram a curva suave que nao inventa picos, os trechos
// de uma serie com buracos, a escala do eixo (com negativos) e a abreviacao dos numeros do eixo. Nada daqui conhece dinheiro, mes ou contrato.

export type Ponto = { x: number; y: number };

const r2 = (v: number): number => Math.round(v * 100) / 100;
// `|| 0` troca o -0 por 0: o zero do eixo nao pode sair escrito "-0%"
const r6 = (v: number): number => Math.round(v * 1e6) / 1e6 || 0;

/** Grupos de indices seguidos de uma serie; um buraco (null, undefined ou numero invalido) separa um grupo do outro. Cada grupo se desenha de uma vez so'. */
export function trechos(valores: ReadonlyArray<number | null | undefined>): number[][] {
  const saida: number[][] = [];
  let atual: number[] = [];
  valores.forEach((v, i) => {
    if (v === null || v === undefined || !Number.isFinite(v)) {
      if (atual.length) saida.push(atual);
      atual = [];
    } else atual.push(i);
  });
  if (atual.length) saida.push(atual);
  return saida;
}

/** Inclinacao (dy/dx) da curva em cada ponto, no metodo de Fritsch-Butland: onde a serie muda de direcao a curva fica plana, entao a curva nunca passa do maior nem do menor valor real. */
function inclinacoes(p: ReadonlyArray<Ponto>): number[] {
  const n = p.length;
  const h: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    h.push(p[i + 1].x - p[i].x);
    m.push(h[i] === 0 ? 0 : (p[i + 1].y - p[i].y) / h[i]);
  }
  const t: number[] = new Array(n).fill(0);
  t[0] = m[0];
  t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) {
    t[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (h[i - 1] + h[i])) / ((2 * h[i] + h[i - 1]) / m[i - 1] + (h[i] + 2 * h[i - 1]) / m[i]);
  }
  return t;
}

/** Caminho SVG (curvas de Bezier cubicas) que passa por TODOS os pontos, em ordem de x, sem ultrapassar os valores vizinhos. Um ponto so' vira um "M"; nenhum ponto, texto vazio. */
export function caminhoSuave(p: ReadonlyArray<Ponto>): string {
  if (p.length === 0) return "";
  if (p.length === 1) return `M${r2(p[0].x)},${r2(p[0].y)}`;
  const t = inclinacoes(p);
  let d = `M${r2(p[0].x)},${r2(p[0].y)}`;
  for (let i = 0; i < p.length - 1; i++) {
    const dx = (p[i + 1].x - p[i].x) / 3;
    d += ` C${r2(p[i].x + dx)},${r2(p[i].y + t[i] * dx)} ${r2(p[i + 1].x - dx)},${r2(p[i + 1].y - t[i + 1] * dx)} ${r2(p[i + 1].x)},${r2(p[i + 1].y)}`;
  }
  return d;
}

/** A mesma curva, fechada ate a linha de base (`yBase`), para preencher a area. */
export function areaSuave(p: ReadonlyArray<Ponto>, yBase: number): string {
  if (p.length === 0) return "";
  return `${caminhoSuave(p)} L${r2(p[p.length - 1].x)},${r2(yBase)} L${r2(p[0].x)},${r2(yBase)} Z`;
}

/** Indice do valor de `xs` mais perto de `x` (o crosshair "gruda" no mes mais proximo); -1 se a lista for vazia. */
export function maisProximo(x: number, xs: ReadonlyArray<number>): number {
  let melhor = -1;
  let dist = Infinity;
  xs.forEach((v, i) => {
    const d = Math.abs(v - x);
    if (d < dist) { dist = d; melhor = i; }
  });
  return melhor;
}

function passoBonito(maximo: number, alvo: number): number {
  const bruto = maximo / alvo;
  const exp = Math.floor(Math.log10(bruto));
  const base = Math.pow(10, exp);
  const f = bruto / base;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * base;
}

/** Escala do eixo vertical: o zero sempre aparece e o passo e' o mesmo para cima e para baixo. Sem nenhum valor (ou tudo zero) devolve 0 a 1. */
export function escalaDoEixo(min: number, max: number, alvo = 4): { min: number; max: number; marcas: number[] } {
  const topo = Number.isFinite(max) ? Math.max(max, 0) : 0;
  const fundo = Number.isFinite(min) ? Math.min(min, 0) : 0;
  const grande = Math.max(topo, -fundo);
  if (!(grande > 0)) return { min: 0, max: 1, marcas: [0, 1] };
  const passo = passoBonito(grande, alvo);
  const nPos = topo > 0 ? Math.ceil(topo / passo - 1e-9) : 0;
  const nNeg = fundo < 0 ? Math.ceil(-fundo / passo - 1e-9) : 0;
  const marcas: number[] = [];
  for (let i = -nNeg; i <= Math.max(nPos, 1); i++) marcas.push(r6(i * passo));
  return { min: r6(-nNeg * passo), max: r6(Math.max(nPos, 1) * passo), marcas };
}

/** Retangulo com raio diferente em cada canto (topo-esquerdo, topo-direito, base-direita, base-esquerda): barras com a ponta dos dados arredondada e a base reta. Raio maior que a metade do lado e' reduzido. */
export function retanguloArredondado(x: number, y: number, w: number, h: number, raios: readonly [number, number, number, number]): string {
  const lim = Math.max(0, Math.min(w, h) / 2);
  const [tl, tr, br, bl] = raios.map((r) => Math.max(0, Math.min(r, lim)));
  const arco = (r: number, px: number, py: number) => (r > 0 ? ` A${r2(r)},${r2(r)} 0 0 1 ${r2(px)},${r2(py)}` : "");
  return `M${r2(x + tl)},${r2(y)} H${r2(x + w - tr)}${arco(tr, x + w, y + tr)} V${r2(y + h - br)}${arco(br, x + w - br, y + h)} H${r2(x + bl)}${arco(bl, x, y + h - bl)} V${r2(y + tl)}${arco(tl, x + tl, y)} Z`;
}

/**
 * Faixa vertical do mini grafico dos cartoes. A curva so' pode parecer uma montanha-russa quando a variacao e' grande perto do tamanho do valor: a faixa nunca fica menor que 25% da
 * grandeza dos valores (e nunca zero), com folga de 14% de cada lado. Valores quase iguais ficam quase retos, no meio do quadro.
 */
export function faixaDoMiniGrafico(min: number, max: number): { lo: number; hi: number } {
  const grande = Math.max(Math.abs(min), Math.abs(max));
  const span = Math.max(max - min, grande > 0 ? grande * 0.25 : 1);
  const centro = (max + min) / 2;
  const folga = span * 0.14;
  return { lo: centro - span / 2 - folga, hi: centro + span / 2 + folga };
}

/** Numero curto para o eixo e para rotulos, sem o simbolo de moeda: 1.234.567 = "1,2 mi"; 750.000 = "750 mil"; 980 = "980". */
export function abreviar(v: number): string {
  const a = Math.abs(v);
  const s = v < 0 ? "-" : "";
  if (a >= 1_000_000) return `${s}${(a / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  if (a >= 1_000) return `${s}${(a / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} mil`;
  return `${s}${a.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;
}
