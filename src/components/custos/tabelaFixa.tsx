// Padrao das tabelas com muitas colunas de numeros (conta x mes, mes a mes): colunas de largura fixa (<colgroup>), numeros sem quebra de linha e
// linhas de mesma altura, dentro de um quadro que rola na horizontal. A primeira coluna e' a unica elastica: tem largura minima quando a tela e'
// estreita e absorve a folga quando e' larga. Antes cada tela usava `w-full` sem largura nas colunas: o navegador repartia o espaco pelo
// conteudo e as colunas ficavam desproporcionais, com valor quebrando de linha ou cortado. Os estilos (.tm, .tm-n, .tm-fixa...) estao em globals.css.

import type { ReactNode } from "react";

/** Larguras padrao, em px. Mes: cabe "99,9 mil" e "1,23 mi" (12,5 px, algarismos tabulares); total: cabe "R$ 99.999.999,99". */
export const LARGURA_TABELA = { primeira: 280, mes: 92, total: 132, pct: 72 } as const;

/**
 * Larguras (px) das colunas de uma tabela com a conta na frente e um mes por coluna. `antes` e `depois` sao as colunas fixas ao redor dos meses
 * (ex.: o total logo apos a conta, ou o total e o % depois dos meses). A primeira largura e' o MINIMO da primeira coluna.
 */
export function largurasMeses(
  nMeses: number,
  { primeira = LARGURA_TABELA.primeira, mes = LARGURA_TABELA.mes, antes = [], depois = [] }: { primeira?: number; mes?: number; antes?: ReadonlyArray<number>; depois?: ReadonlyArray<number> } = {}
): number[] {
  return [primeira, ...antes, ...Array.from({ length: nMeses }, () => mes), ...depois];
}

/**
 * Tabela de colunas fixas dentro de um quadro com rolagem horizontal. `children` sao o thead, o tbody e o tfoot.
 * Por padrao a primeira coluna e' elastica (a tabela ocupa a largura toda). Com `fixa`, todas as colunas tem a largura pedida e a tabela
 * so' ocupa a soma delas (use `w-fit max-w-full` no `className` para o quadro acompanhar a tabela).
 */
export default function TabelaFixa({ larguras, rotulo, className = "", fixa = false, children }: { larguras: ReadonlyArray<number>; rotulo?: string; className?: string; fixa?: boolean; children: ReactNode }) {
  const minimo = larguras.reduce((s, w) => s + w, 0);
  return (
    <div className={`tm-rolagem ${className}`.trim()} role={rotulo ? "region" : undefined} aria-label={rotulo} tabIndex={0}>
      <table className="tm" style={fixa ? { width: minimo } : { width: "100%", minWidth: minimo }}>
        <colgroup>
          {larguras.map((w, i) => (i === 0 && !fixa ? <col key={i} /> : <col key={i} style={{ width: w }} />))}
        </colgroup>
        {children}
      </table>
    </div>
  );
}
