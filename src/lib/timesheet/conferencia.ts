// Conferencia do rateio do timesheet (PURO, so' leitura): compara o custo ANTES e DEPOIS da divisao pelas horas, para a aba "Rateio timesheet" do custo de pessoal.
// Nada aqui muda dinheiro: recebe as linhas como vieram da folha/PJ e as linhas ja divididas (src/lib/timesheet/servidor.ts) e mostra o que saiu de cada centro, o que entrou
// e, pessoa a pessoa, como o custo foi dividido. Valores em centavos inteiros ate o fim (a diferenca entre antes e depois tem que ser 0,00).

import { chavePessoa } from "../pjs/mesclar";
import type { LinhaRateada } from "./rateio";

export type LinhaCltConf = { codccu: string; mes: string; nome: string; total: number; proLabore: number };
export type LinhaPjConf = { codccu: string; mes: string; pessoa: string; valor: number };

export type MesConferido = {
  mes: string;
  /** Pessoas (CLT e PJ) cujo custo foi dividido pelas horas aprovadas. */
  pessoasClt: number;
  pessoasPj: number;
  /** Custo dessas pessoas no mes (R$), antes de dividir. */
  custoDividido: number;
  /** Custo de pessoal do mes (CLT com pro-labore + PJ), antes e depois do rateio (R$); a diferenca tem que ser 0,00. */
  antes: number;
  depois: number;
  diferenca: number;
};
/** O que um centro enviou (`saiu`) e recebeu (`entrou`) pela divisao do timesheet num mes (R$). */
export type MovimentoDoCentro = { codccu: string; mes: string; saiu: number; entrou: number };
export type PessoaConferida = {
  tipo: "CLT" | "PJ";
  mes: string;
  nome: string;
  /** Custo da pessoa no mes (R$), antes de dividir. */
  total: number;
  origem: { codccu: string; valor: number }[];
  partes: { codccu: string; valor: number; pct: number }[];
};
export type ConferenciaTimesheet = { meses: MesConferido[]; movimentos: MovimentoDoCentro[]; pessoas: PessoaConferida[] };

type Tipo = "CLT" | "PJ";
type Acumulado = { tipo: Tipo; mes: string; nome: string; centros: Map<string, number>; pcts: Map<string, number>; dividida: boolean };

const centavosClt = (l: LinhaCltConf) => Math.round(l.total * 100) + Math.round(l.proLabore * 100);
const centavosPj = (l: LinhaPjConf) => Math.round(l.valor * 100);
const porCodigo = (a: string, b: string) => a.localeCompare(b, "pt-BR", { numeric: true });

/** Custo em centavos por pessoa x mes x centro, e o total de cada mes. */
function acumular(clt: ReadonlyArray<LinhaRateada<LinhaCltConf>>, pj: ReadonlyArray<LinhaRateada<LinhaPjConf>>): { pessoas: Map<string, Acumulado>; totalPorMes: Map<string, number> } {
  const pessoas = new Map<string, Acumulado>();
  const totalPorMes = new Map<string, number>();
  const somar = (tipo: Tipo, mes: string, nome: string, codccu: string, centavos: number, pct: number | null) => {
    const k = `${tipo}|${mes}|${chavePessoa(nome)}`;
    const a = pessoas.get(k) ?? { tipo, mes, nome, centros: new Map<string, number>(), pcts: new Map<string, number>(), dividida: false };
    a.centros.set(codccu, (a.centros.get(codccu) ?? 0) + centavos);
    if (pct !== null) {
      a.dividida = true;
      a.pcts.set(codccu, (a.pcts.get(codccu) ?? 0) + pct);
    }
    pessoas.set(k, a);
    totalPorMes.set(mes, (totalPorMes.get(mes) ?? 0) + centavos);
  };
  for (const r of clt) somar("CLT", r.linha.mes, r.linha.nome, r.linha.codccu, centavosClt(r.linha), r.pct);
  for (const r of pj) somar("PJ", r.linha.mes, r.linha.pessoa, r.linha.codccu, centavosPj(r.linha), r.pct);
  return { pessoas, totalPorMes };
}

/**
 * Compara a folha e o PJ antes e depois do rateio. `comPessoas` = devolver tambem a lista pessoa a pessoa (dado de remuneracao: so' a rota restrita e auditada pede);
 * sem ele `pessoas` vai vazio e nenhum nome sai daqui.
 */
export function conferirRateioTimesheet(
  antes: { clt: ReadonlyArray<LinhaCltConf>; pj: ReadonlyArray<LinhaPjConf> },
  depois: { clt: ReadonlyArray<LinhaRateada<LinhaCltConf>>; pj: ReadonlyArray<LinhaRateada<LinhaPjConf>> },
  comPessoas: boolean,
): ConferenciaTimesheet {
  const a = acumular(antes.clt.map((linha) => ({ linha, pct: null })), antes.pj.map((linha) => ({ linha, pct: null })));
  const d = acumular(depois.clt, depois.pj);

  const dividido = new Map<string, { pessoasClt: number; pessoasPj: number; custo: number }>();
  const movimentos = new Map<string, { codccu: string; mes: string; saiu: number; entrou: number }>();
  const pessoas: PessoaConferida[] = [];
  d.pessoas.forEach((p, k) => {
    if (!p.dividida) return;
    const antesDela = a.pessoas.get(k);
    if (!antesDela) return; // nao acontece: o depois sai do antes
    const total = Array.from(antesDela.centros.values()).reduce((s, v) => s + v, 0);
    const m = dividido.get(p.mes) ?? { pessoasClt: 0, pessoasPj: 0, custo: 0 };
    if (p.tipo === "CLT") m.pessoasClt++;
    else m.pessoasPj++;
    m.custo += total;
    dividido.set(p.mes, m);

    const centros = new Set<string>([...Array.from(antesDela.centros.keys()), ...Array.from(p.centros.keys())]);
    centros.forEach((cc) => {
      const delta = (p.centros.get(cc) ?? 0) - (antesDela.centros.get(cc) ?? 0);
      if (delta === 0) return;
      const chave = `${p.mes}|${cc}`;
      const mov = movimentos.get(chave) ?? { codccu: cc, mes: p.mes, saiu: 0, entrou: 0 };
      if (delta > 0) mov.entrou += delta;
      else mov.saiu += -delta;
      movimentos.set(chave, mov);
    });

    if (comPessoas) {
      pessoas.push({
        tipo: p.tipo,
        mes: p.mes,
        nome: p.nome,
        total: total / 100,
        origem: Array.from(antesDela.centros.entries()).map(([codccu, c]) => ({ codccu, valor: c / 100 })).sort((x, y) => y.valor - x.valor || porCodigo(x.codccu, y.codccu)),
        partes: Array.from(p.centros.entries()).map(([codccu, c]) => ({ codccu, valor: c / 100, pct: p.pcts.get(codccu) ?? 0 })).sort((x, y) => y.valor - x.valor || porCodigo(x.codccu, y.codccu)),
      });
    }
  });

  const todosMeses = Array.from(new Set<string>([...Array.from(a.totalPorMes.keys()), ...Array.from(d.totalPorMes.keys())])).sort();
  const meses: MesConferido[] = todosMeses.map((mes) => {
    const x = dividido.get(mes) ?? { pessoasClt: 0, pessoasPj: 0, custo: 0 };
    const antesCent = a.totalPorMes.get(mes) ?? 0;
    const depoisCent = d.totalPorMes.get(mes) ?? 0;
    return { mes, pessoasClt: x.pessoasClt, pessoasPj: x.pessoasPj, custoDividido: x.custo / 100, antes: antesCent / 100, depois: depoisCent / 100, diferenca: (depoisCent - antesCent) / 100 };
  });
  const movs: MovimentoDoCentro[] = Array.from(movimentos.values())
    .map((m) => ({ codccu: m.codccu, mes: m.mes, saiu: m.saiu / 100, entrou: m.entrou / 100 }))
    .sort((x, y) => x.mes.localeCompare(y.mes) || porCodigo(x.codccu, y.codccu));
  pessoas.sort((x, y) => x.mes.localeCompare(y.mes) || y.total - x.total || x.nome.localeCompare(y.nome, "pt-BR"));
  return { meses, movimentos: movs, pessoas };
}
