// Custo de pessoal JA RATEADO pelo timesheet (le o banco; nao escreve nada, nao fala com o Senior nem com o Vindula). Quem le a folha e o PJ para as telas
// (Custo de pessoal, folha do centro, PJ do centro e Resultado Operacional) passa por aqui, para todas mostrarem a mesma divisao. Regras em ./rateio.ts.
// Qualquer falha na leitura do timesheet devolve o custo SEM rateio (a tela segue como antes) e conta no `info.erro`.

import type { prisma as prismaReal } from "@/lib/prisma";
import { IDS_COMPONENTES, type ComponenteId, type Componentes } from "@/lib/custoPessoal/componentes";
import { chavePessoa } from "@/lib/pjs/mesclar";
import { chaveContrato, ligarChaves, montarPlanos, PRIMEIRO_MES_DO_RATEIO, ratearLinhas, religarPlanos, STATUS_QUE_RATEIA, type HoraTs, type LinhaRateada, type StatusTs } from "./rateio";

/** Uma linha da folha CLT (pessoa x centro x mes), como as telas a leem. */
export type LinhaClt = Componentes & {
  codccu: string; ccuHcm: string; nomeCentro: string | null; mes: string; matricula: string; nome: string; cargo: string | null; situacao: string | null; dataSituacao: string | null;
  admissao: string | null; origemCc: string | null; salarioBase: number; total: number;
};
/** Um lancamento de PJ (pessoa x centro x mes), como as telas o leem. */
export type LinhaPj = { mes: string; codccu: string; pessoa: string; fornecedor: string | null; referencia: string | null; semNota: boolean; valor: number };

export type InfoRateio = {
  /** Ha timesheet carregado? */
  ativo: boolean;
  /** Primeiro mes (aaaa-mm) em que o rateio vale; os anteriores ficam como estao. */
  desde: string;
  pessoasRateadas: { clt: number; pj: number };
  /** Por mes: quantas pessoas foram divididas e quanto custo passou pela divisao (CLT + PJ). */
  porMes: { mes: string; pessoas: number; custo: number }[];
  /** Pessoas do timesheet (aprovadas, com hora em contrato com centro) que nao foram achadas na folha nem no PJ: nada foi movido. So' para conferir (rota de carga). */
  semLigacao: string[];
  /** Ligacoes feitas por aproximacao de nome (so' para conferir). */
  aproximadas: { timesheet: string; custo: string }[];
  conflitos: number;
  /** Nomes com mais de uma matricula na folha: nao se separam pelo nome, entao nada e' movido para eles. */
  homonimos: number;
  /** Contratos do timesheet sem centro de custo, com as horas aprovadas que ficaram no centro de origem (maiores primeiro). */
  contratosSemCentro: { nome: string; horas: number }[];
  erro?: string;
};

export type CustoRateado = { clt: LinhaRateada<LinhaClt>[]; pj: LinhaRateada<LinhaPj>[]; info: InfoRateio };

const CAMPOS_CLT: ReadonlyArray<ComponenteId | "salarioBase" | "total"> = [...IDS_COMPONENTES, "salarioBase", "total"];

const escalarClt = (l: LinhaClt, f: number): LinhaClt => {
  const o: LinhaClt = { ...l };
  for (const c of CAMPOS_CLT) o[c] = l[c] * f;
  return o;
};
const somarClt = (a: LinhaClt, b: LinhaClt): LinhaClt => {
  const o: LinhaClt = { ...a };
  for (const c of CAMPOS_CLT) o[c] = a[c] + b[c];
  return o;
};
const pesoClt = (l: LinhaClt) => l.total + l.proLabore;

const infoVazia = (ativo: boolean, erro?: string): InfoRateio => ({ ativo, desde: PRIMEIRO_MES_DO_RATEIO, pessoasRateadas: { clt: 0, pj: 0 }, porMes: [], semLigacao: [], aproximadas: [], conflitos: 0, homonimos: 0, contratosSemCentro: [], ...(erro ? { erro } : {}) });

const mesDe = (d: Date) => d.toISOString().slice(0, 7);

export async function carregarLinhasSemRateio(db: typeof prismaReal): Promise<{ clt: LinhaClt[]; pj: LinhaPj[] }> {
  const [bancoClt, bancoPj] = await Promise.all([
    db.custoPessoalMes.findMany(),
    db.pjCustoMes
      .findMany({ select: { competencia: true, codccu: true, pessoa: true, fornecedor: true, referencia: true, semNota: true, valor: true } })
      .catch((): { competencia: Date; codccu: string; pessoa: string; fornecedor: string | null; referencia: string | null; semNota: boolean; valor: number }[] => []), // sem a tabela de PJ, a folha CLT segue igual
  ]);
  const clt: LinhaClt[] = bancoClt.map((l) => ({
    codccu: l.codccu, ccuHcm: l.ccuHcm, nomeCentro: l.nomeCentro, mes: mesDe(l.competencia), matricula: l.matricula, nome: l.nome, cargo: l.cargo, situacao: l.situacao, dataSituacao: l.dataSituacao,
    admissao: l.admissao, origemCc: l.origemCc, salarioBase: l.salarioBase, total: l.total,
    liquido: l.liquido, rescisao: l.rescisao, inss: l.inss, fgts: l.fgts, irrf: l.irrf, provFerias: l.provFerias, provTerco: l.provTerco, prov13: l.prov13, provInss: l.provInss, provFgts: l.provFgts, proLabore: l.proLabore,
  }));
  const pj: LinhaPj[] = bancoPj.map((l) => ({ mes: mesDe(l.competencia), codccu: l.codccu, pessoa: l.pessoa, fornecedor: l.fornecedor, referencia: l.referencia, semNota: l.semNota, valor: l.valor }));
  return { clt, pj };
}

/**
 * A folha CLT e o PJ com o rateio do timesheet aplicado. `pct` (0 a 1) = parcela do custo da pessoa neste centro; null = linha como veio (sem timesheet aprovado).
 * Sem timesheet carregado ou com qualquer erro nele, devolve tudo sem rateio.
 */
export async function custoRateado(db: typeof prismaReal): Promise<CustoRateado> {
  const { clt, pj } = await carregarLinhasSemRateio(db);
  const semRateio = (info: InfoRateio): CustoRateado => ({ clt: clt.map((linha) => ({ linha, pct: null })), pj: pj.map((linha) => ({ linha, pct: null })), info });
  try {
    const [horasBanco, statusBanco, contratosBanco] = await Promise.all([db.timesheetHoras.findMany(), db.timesheetStatus.findMany(), db.timesheetContrato.findMany()]);
    if (horasBanco.length === 0) return semRateio(infoVazia(false));
    const horas: HoraTs[] = horasBanco.map((h) => ({ mes: mesDe(h.competencia), chave: h.chave, contrato: h.contrato, minutos: h.minutos }));
    const status: StatusTs[] = statusBanco.map((s) => ({ mes: mesDe(s.competencia), chave: s.chave, status: s.status }));
    const planosTs = montarPlanos(horas, status, contratosBanco.map((c) => ({ nome: c.nome, codccu: c.codccu })), PRIMEIRO_MES_DO_RATEIO);

    const chavesCusto = new Set<string>();
    for (const l of clt) chavesCusto.add(chavePessoa(l.nome));
    for (const l of pj) chavesCusto.add(chavePessoa(l.pessoa));
    const { ligacoes, aproximadas } = ligarChaves(Array.from(planosTs.values()).map((p) => p.chave), chavesCusto);
    const { planos, conflitos } = religarPlanos(planosTs, ligacoes);

    // homonimos: duas matriculas com o mesmo nome (sem acento) nao se separam pelo nome, entao nada e' movido para elas
    const matriculasPorNome = new Map<string, Set<string>>();
    for (const l of clt) {
      const k = chavePessoa(l.nome);
      const s = matriculasPorNome.get(k) ?? new Set<string>();
      s.add(l.matricula);
      matriculasPorNome.set(k, s);
    }
    const homonimos = new Set<string>();
    for (const [k, s] of matriculasPorNome) if (s.size > 1) homonimos.add(k);
    for (const [k, p] of Array.from(planos.entries())) if (homonimos.has(p.chave)) planos.delete(k);

    const rClt = ratearLinhas(clt, planos, {
      chave: (l) => chavePessoa(l.nome), mes: (l) => l.mes, codccu: (l) => l.codccu, peso: pesoClt,
      comCentro: (l, codccu) => ({ ...l, codccu, nomeCentro: null, origemCc: "timesheet" }), escalar: escalarClt, somar: somarClt,
    });
    const rPj = ratearLinhas(pj, planos, {
      chave: (l) => chavePessoa(l.pessoa), mes: (l) => l.mes, codccu: (l) => l.codccu, peso: (l) => l.valor,
      comCentro: (l, codccu) => ({ ...l, codccu }), escalar: (l, f) => ({ ...l, valor: l.valor * f }), somar: (a, b) => ({ ...a, valor: a.valor + b.valor }),
    });

    const porMes = new Map<string, { pessoas: number; custo: number }>();
    for (const r of [rClt, rPj]) for (const m of r.porMes) {
      const a = porMes.get(m.mes) ?? { pessoas: 0, custo: 0 };
      a.pessoas += m.pessoas;
      a.custo += m.peso;
      porMes.set(m.mes, a);
    }

    // so' para conferir: quem ficou sem ligacao e quais contratos sem centro seguram horas aprovadas
    const nomeDaChave = new Map<string, string>();
    for (const h of horasBanco) if (!nomeDaChave.has(h.chave)) nomeDaChave.set(h.chave, h.nome);
    const semLigacao = Array.from(new Set(Array.from(planosTs.values()).filter((p) => !ligacoes.has(p.chave)).map((p) => nomeDaChave.get(p.chave) ?? p.chave))).sort((a, b) => a.localeCompare(b, "pt-BR"));
    const aprovados = new Set(status.filter((s) => s.status === STATUS_QUE_RATEIA && s.mes >= PRIMEIRO_MES_DO_RATEIO).map((s) => `${s.mes}|${s.chave}`));
    const comCentro = new Set(contratosBanco.filter((c) => (c.codccu ?? "").trim()).map((c) => chaveContrato(c.nome)));
    const semCentro = new Map<string, { nome: string; min: number }>();
    for (const h of horasBanco) {
      if (!aprovados.has(`${mesDe(h.competencia)}|${h.chave}`) || comCentro.has(chaveContrato(h.contrato))) continue;
      const k = chaveContrato(h.contrato);
      const a = semCentro.get(k) ?? { nome: h.contrato, min: 0 };
      a.min += h.minutos;
      semCentro.set(k, a);
    }
    const info: InfoRateio = {
      ativo: true,
      desde: PRIMEIRO_MES_DO_RATEIO,
      pessoasRateadas: { clt: rClt.pessoasRateadas, pj: rPj.pessoasRateadas },
      porMes: Array.from(porMes.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([mes, v]) => ({ mes, pessoas: v.pessoas, custo: Math.round(v.custo * 100) / 100 })),
      semLigacao,
      aproximadas,
      conflitos,
      homonimos: homonimos.size,
      contratosSemCentro: Array.from(semCentro.values()).sort((a, b) => b.min - a.min).slice(0, 60).map((c) => ({ nome: c.nome, horas: Math.round(c.min / 60) })),
    };
    return { clt: rClt.linhas, pj: rPj.linhas, info };
  } catch (e) {
    console.error("[timesheet] rateio falhou; o custo segue sem rateio:", e instanceof Error ? e.message : e);
    return semRateio(infoVazia(false, e instanceof Error ? e.message : "erro"));
  }
}

/** Pessoas (equivalentes de tempo integral) de uma linha: 1 para a linha inteira, a parcela para a linha rateada. */
export const pessoasDaLinha = (r: LinhaRateada<unknown>) => r.pct ?? 1;
