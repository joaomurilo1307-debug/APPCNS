// Controle de despesas recorrentes (02/12/2026). O cadastro fica no APPCNS. A previsao vai pro Senior como titulo PRV
// (transacao 90503), e e' ela que alimenta o fluxo de caixa. Cada mes de cada despesa e' um DespesaRecorrenteCiclo.
// Fase 1 (este arquivo): sugestoes a partir das PRV que ja existem, adocao delas e geracao das que faltam.
// Fases seguintes: alerta de NF, OC por NF com anexos e troca da PRV pelo titulo real.
//
// Conferido no Senior de producao em 02/12/2026:
// - GravarTitulosCP_4 cria PRV/90503 so' COM rateio ("a empresa possui o controle de projetos"); ExcluirTitulosCP exclui.
// - A resposta de sucesso nao e' confiavel (veio "Ok" com tipoRetorno diferente de 0): a prova e' reler a E501TCP.
// - OC aberta ganha PRV propria gerada pelo Senior (E501TCP.NUMOCP preenchido, ex.: 16880_10). Essas NAO sao
//   recorrencias e ficam fora das sugestoes (NUMOCP = 0).

import { prisma } from "@/lib/prisma";
import { consultarSenior, type LinhaSenior } from "@/lib/senior/getDbInfo";
import { COD_EMP, tituloExiste } from "@/lib/senior/ocsConferencia";
import { consolidarRateioTitulo, gravarTituloCP, gravarTituloComRateioCP, type ResultadoGravacao } from "@/lib/senior/gravarTitulo";
import { baseDaSerie, somaMeses } from "./recorrentes";

export const TPT_PRV = "PRV";
export const TNS_PRV = "90503";
const POR_PRV = "9999"; // portador/carteira das PRV feitas a mao no Senior (CONFRAT 3581_03)
const CRT_PRV = "99";
export const MAX_MESES_POR_VEZ = 12;

export type LinhaRateioCad = { codCcu: string; ctaFin: string; numPrj: string; codFpj: string; perc: number };
export type Regra = { tipo: "DIA" | "UTIL"; num: number };

// ---------- calendario ----------

const ultimoDia = (comp: string) => new Date(Date.UTC(Number(comp.slice(0, 4)), Number(comp.slice(5, 7)), 0)).getUTCDate();
const iso = (comp: string, d: number) => `${comp}-${String(d).padStart(2, "0")}`;
const diaDaSemana = (comp: string, d: number) => new Date(`${iso(comp, d)}T00:00:00Z`).getUTCDay();

/** Vencimento previsto do mes. DIA alem do fim do mes cai no ultimo dia; UTIL alem dos dias uteis do mes cai no ultimo dia util. */
export function vencimentoDe(comp: string, regra: Regra): string {
  const fim = ultimoDia(comp);
  if (regra.tipo === "DIA") return iso(comp, Math.min(regra.num, fim));
  // ponytail: sem calendario de feriados (so' sabado/domingo); feriado no dia cai no dia mesmo
  let n = 0, ultimoUtil = 1;
  for (let d = 1; d <= fim; d++) {
    const w = diaDaSemana(comp, d);
    if (w === 0 || w === 6) continue;
    ultimoUtil = d;
    if (++n === regra.num) return iso(comp, d);
  }
  return iso(comp, ultimoUtil);
}

const indice = (comp: string) => Number(comp.slice(0, 4)) * 12 + Number(comp.slice(5, 7)) - 1;

/** Meses de `de` a `ate` (inclusive) em que a despesa ocorre, contando a periodicidade a partir de `inicio`. */
export function competenciasDevidas(inicio: string, periodicidade: number, de: string, ate: string): string[] {
  const saida: string[] = [];
  for (let c = de; c <= ate; c = somaMeses(c, 1)) {
    if (c >= inicio && (indice(c) - indice(inicio)) % periodicidade === 0) saida.push(c);
  }
  return saida;
}

/** NUMTIT da PRV gerada aqui: SERIE + AAAAMM (so' letras e numeros, para caber na conferencia por GetDBInfo). */
export const numTitPrv = (serie: string, comp: string) => `${serie}${comp.replace("-", "")}`;

// ---------- validacao do cadastro ----------

const COMP_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MAX_RESPONSAVEIS = 5;

/** Responsaveis: e-mails separados por ; ou , (ou espaco). Minusculos, sem repetir. null = algum invalido ou mais que o maximo. */
export function emailsDe(v: unknown): string[] | null {
  const lista = [...new Set(String(v ?? "").split(/[;,\s]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))];
  return lista.length <= MAX_RESPONSAVEIS && lista.every((e) => EMAIL_RE.test(e)) ? lista : null;
}

export type DadosCadastro = {
  descricao: string; codFil: string; codFor: string; fornecedorNome: string | null; cnpj: string | null;
  serie: string; serieSenior: string | null; valorEstimado: number; regraTipo: "DIA" | "UTIL"; regraNum: number;
  periodicidade: number; mesInicio: string; diasAvisoNf: number; responsavelEmail: string | null; rateio: LinhaRateioCad[];
  // OC do mes (Fase 3): opcionais no cadastro, exigidos so' na hora de criar a OC
  codSer: string | null; tnsSer: string | null; uniMed: string | null; codCpg: string | null; codFpg: string | null;
};

/** Confere o que veio do navegador. Devolve o dado limpo ou a mensagem de erro (para a tela). */
export function validarCadastro(b: any): { ok: true; dados: DadosCadastro } | { ok: false; erro: string } {
  const txt = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const dig = (v: unknown) => txt(String(v ?? "")).replace(/\D/g, "");
  const descricao = txt(b?.descricao);
  const codFil = dig(b?.codFil);
  const codFor = dig(b?.codFor);
  const serie = txt(b?.serie).toUpperCase();
  const valorEstimado = Number(b?.valorEstimado);
  const regraTipo = b?.regraTipo;
  const regraNum = Number(b?.regraNum);
  const periodicidade = Number(b?.periodicidade ?? 1);
  const mesInicio = txt(b?.mesInicio);
  const diasAvisoNf = Number(b?.diasAvisoNf ?? 5);
  const emails = emailsDe(b?.responsavelEmail);
  const responsavelEmail = emails?.length ? emails.join("; ") : null;
  if (!descricao || descricao.length > 120) return { ok: false, erro: "Informe a descrição (até 120 caracteres)." };
  if (!codFil || !codFor) return { ok: false, erro: "Informe a filial e o código do fornecedor no Senior." };
  if (!/^[A-Z0-9]{1,9}$/.test(serie)) return { ok: false, erro: "Série: de 1 a 9 letras ou números, sem espaço (o título fica SERIE + AAAAMM)." };
  if (!(valorEstimado > 0) || valorEstimado > 1e9) return { ok: false, erro: "Valor estimado inválido." };
  if (regraTipo !== "DIA" && regraTipo !== "UTIL") return { ok: false, erro: "Regra do vencimento inválida." };
  if (!Number.isInteger(regraNum) || regraNum < 1 || regraNum > (regraTipo === "DIA" ? 31 : 23)) return { ok: false, erro: "Dia do vencimento inválido." };
  if (![1, 2, 3, 6, 12].includes(periodicidade)) return { ok: false, erro: "Periodicidade inválida." };
  if (!COMP_RE.test(mesInicio)) return { ok: false, erro: "Mês de início inválido." };
  if (!Number.isInteger(diasAvisoNf) || diasAvisoNf < 0 || diasAvisoNf > 60) return { ok: false, erro: "Dias de aviso da NF: de 0 a 60." };
  if (!emails) return { ok: false, erro: `E-mail do responsável inválido (até ${MAX_RESPONSAVEIS}, separados por ;).` };
  const rateio: LinhaRateioCad[] = Array.isArray(b?.rateio)
    ? b.rateio.map((r: any) => ({ codCcu: dig(r?.codCcu), ctaFin: dig(r?.ctaFin), numPrj: dig(r?.numPrj) || "1", codFpj: dig(r?.codFpj) || "1", perc: Number(r?.perc) }))
    : [];
  if (!rateio.length || rateio.some((r) => !r.codCcu || !r.ctaFin || !(r.perc > 0))) return { ok: false, erro: "Rateio: toda linha precisa de centro de custo, conta financeira e percentual." };
  if (Math.abs(rateio.reduce((s, r) => s + r.perc, 0) - 100) > 0.001) return { ok: false, erro: "O rateio precisa somar 100%." };
  const codSer = txt(b?.codSer).toUpperCase() || null;
  const tnsSer = dig(b?.tnsSer) || null;
  const uniMed = txt(b?.uniMed).toUpperCase() || null;
  const codCpg = txt(b?.codCpg).toUpperCase() || null;
  const codFpg = dig(b?.codFpg) || null;
  if (codSer && !/^[A-Z0-9.,\-]{1,14}$/.test(codSer)) return { ok: false, erro: "Código do serviço inválido." };
  if (tnsSer && tnsSer.length > 5) return { ok: false, erro: "Transação do serviço inválida." };
  if (uniMed && !/^[A-Z0-9]{1,3}$/.test(uniMed)) return { ok: false, erro: "Unidade inválida (até 3 letras)." };
  if (codCpg && !/^[A-Z0-9]{1,6}$/.test(codCpg)) return { ok: false, erro: "Condição de pagamento inválida." };
  return {
    ok: true,
    dados: {
      descricao, codFil, codFor, fornecedorNome: txt(b?.fornecedorNome) || null, cnpj: dig(b?.cnpj) || null,
      serie, serieSenior: txt(b?.serieSenior).toUpperCase() || null, valorEstimado: Math.round(valorEstimado * 100) / 100,
      regraTipo, regraNum, periodicidade, mesInicio, diasAvisoNf, responsavelEmail, rateio, codSer, tnsSer, uniMed, codCpg, codFpg,
    },
  };
}

// ---------- leitura das PRV no Senior ----------

export type PrvSenior = { codFil: string; codFor: string; numTit: string; valor: number; vencimento: string };
type RatSenior = { codFor: string; numTit: string; codCcu: string; ctaFin: string; numPrj: string; codFpj: string; perc: number };

const numBr = (v: string | undefined) => Number(String(v ?? "").replace(/\./g, "").replace(",", ".")) || 0;
const dataBrIso = (v: string | undefined) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(String(v ?? ""));
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
};
const PRV_SEM_OC = `T.CODEMP = ${COD_EMP} AND T.CODTPT = '${TPT_PRV}' AND T.SITTIT = 'AB' AND T.NUMOCP = 0`;

/** PRV em aberto que nao vieram de OC. `codFor` restringe a um fornecedor. */
export async function lerPrvSemOc(codFor?: string, consultar = consultarSenior): Promise<PrvSenior[]> {
  if (codFor !== undefined && !/^\d+$/.test(codFor)) throw new Error("Fornecedor inválido.");
  const l = await consultar(`SELECT T.CODFIL, T.CODFOR, T.NUMTIT, T.VLRORI, T.VCTPRO FROM E501TCP T WHERE ${PRV_SEM_OC}${codFor ? ` AND T.CODFOR = ${codFor}` : ""}`);
  return l.map((r) => ({ codFil: r.CODFIL, codFor: r.CODFOR, numTit: r.NUMTIT, valor: numBr(r.VLRORI), vencimento: dataBrIso(r.VCTPRO) })).filter((p) => p.vencimento);
}

async function lerRateiosPrv(consultar = consultarSenior): Promise<RatSenior[]> {
  const l = await consultar(
    `SELECT R.CODFOR, R.NUMTIT, R.CODCCU, R.CTAFIN, R.NUMPRJ, R.CODFPJ, R.PERRAT FROM E501RAT R, E501TCP T WHERE ${PRV_SEM_OC} ` +
      `AND R.CODEMP = T.CODEMP AND R.CODFIL = T.CODFIL AND R.CODFOR = T.CODFOR AND R.CODTPT = T.CODTPT AND R.NUMTIT = T.NUMTIT`
  );
  return l.map((r) => ({ codFor: r.CODFOR, numTit: r.NUMTIT, codCcu: r.CODCCU, ctaFin: r.CTAFIN, numPrj: r.NUMPRJ, codFpj: r.CODFPJ, perc: numBr(r.PERRAT) }));
}

async function lerFornecedores(codigos: string[], consultar = consultarSenior): Promise<Map<string, { nome: string; cnpj: string }>> {
  const mapa = new Map<string, { nome: string; cnpj: string }>();
  const validos = [...new Set(codigos)].filter((c) => /^\d+$/.test(c));
  for (let i = 0; i < validos.length; i += 40) {
    const l: LinhaSenior[] = await consultar(`SELECT CODFOR, NOMFOR, CGCCPF FROM E095FOR WHERE CODFOR IN (${validos.slice(i, i + 40).join(", ")})`);
    for (const r of l) mapa.set(r.CODFOR, { nome: (r.NOMFOR ?? "").trim(), cnpj: docNormalizado(r.CGCCPF) });
  }
  return mapa;
}

/** CGCCPF vem como numero no Senior (perde zero a esquerda): mais de 11 digitos e' CNPJ (14), senao CPF (11). */
export function docNormalizado(v: unknown): string {
  const d = String(v ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if (!d) return "";
  return d.length > 11 ? d.padStart(14, "0") : d.padStart(11, "0");
}

// ---------- sugestoes ----------

export type Sugestao = {
  codFil: string; codFor: string; fornecedorNome: string; cnpj: string; serieSenior: string; serie: string;
  valorEstimado: number; regraTipo: "DIA" | "UTIL"; regraNum: number; periodicidade: number; mesInicio: string;
  rateio: LinhaRateioCad[]; qtdPrv: number; variosNoMes: boolean;
};

const ordinalUtil = (data: string) => {
  const comp = data.slice(0, 7), d = Number(data.slice(8, 10));
  const w = diaDaSemana(comp, d);
  if (w === 0 || w === 6) return null;
  let n = 0;
  for (let i = 1; i <= d; i++) { const x = diaDaSemana(comp, i); if (x !== 0 && x !== 6) n++; }
  return n;
};

/** Regra do vencimento que explica as datas: mesmo dia -> DIA; mesmo n-esimo dia util -> UTIL; senao o dia mais comum. */
export function regraDe(datas: string[]): Regra {
  const dias = datas.map((d) => Number(d.slice(8, 10)));
  if (new Set(dias).size === 1) return { tipo: "DIA", num: dias[0] };
  const ord = datas.map(ordinalUtil);
  if (ord.every((o) => o !== null) && new Set(ord).size === 1) return { tipo: "UTIL", num: ord[0]! };
  const freq = new Map<number, number>();
  for (const d of dias) freq.set(d, (freq.get(d) ?? 0) + 1);
  return { tipo: "DIA", num: [...freq].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0] };
}

export function periodicidadeDe(datas: string[]): number {
  const meses = [...new Set(datas.map((d) => indice(d.slice(0, 7))))].sort((a, b) => a - b);
  if (meses.length < 2) return 1;
  const gaps = meses.slice(1).map((m, i) => m - meses[i]).sort((a, b) => a - b);
  const mediana = gaps[Math.floor(gaps.length / 2)];
  return [1, 2, 3, 6, 12].includes(mediana) ? mediana : 1;
}

/** Agrupa as PRV por fornecedor + nome-base da serie; so' series com 2 ou mais PRV (o resto nao e' recorrencia). */
export function montarSugestoes(prvs: PrvSenior[], rateios: RatSenior[], fornecedores: Map<string, { nome: string; cnpj: string }>): Sugestao[] {
  const grupos = new Map<string, PrvSenior[]>();
  for (const p of prvs) {
    const k = `${p.codFor}|${baseDaSerie(p.numTit)}`;
    grupos.set(k, [...(grupos.get(k) ?? []), p]);
  }
  const rat = new Map<string, RatSenior[]>();
  for (const r of rateios) rat.set(`${r.codFor}|${r.numTit}`, [...(rat.get(`${r.codFor}|${r.numTit}`) ?? []), r]);
  const saida: Sugestao[] = [];
  for (const [k, lista] of grupos) {
    if (lista.length < 2) continue;
    const [codFor, serieSenior] = k.split("|");
    const ordenadas = [...lista].sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    const ultima = ordenadas[ordenadas.length - 1];
    const datas = ordenadas.map((p) => p.vencimento);
    const regra = regraDe(datas);
    const forn = fornecedores.get(codFor);
    saida.push({
      codFil: ultima.codFil, codFor, fornecedorNome: forn?.nome ?? "", cnpj: forn?.cnpj ?? "", serieSenior,
      serie: serieSenior.normalize("NFD").replace(/[^A-Z0-9]/g, "").slice(0, 9),
      valorEstimado: ultima.valor, regraTipo: regra.tipo, regraNum: regra.num, periodicidade: periodicidadeDe(datas),
      mesInicio: ordenadas[0].vencimento.slice(0, 7),
      rateio: (rat.get(`${codFor}|${ultima.numTit}`) ?? []).map(({ codCcu, ctaFin, numPrj, codFpj, perc }) => ({ codCcu, ctaFin, numPrj, codFpj, perc })),
      qtdPrv: lista.length,
      variosNoMes: new Set(datas.map((d) => d.slice(0, 7))).size < datas.length,
    });
  }
  return saida.sort((a, b) => a.fornecedorNome.localeCompare(b.fornecedorNome) || a.serieSenior.localeCompare(b.serieSenior));
}

/** Sugestoes lidas ao vivo do Senior, sem as que ja estao cadastradas. */
export async function sugestoesDoSenior(): Promise<Sugestao[]> {
  const [prvs, rateios] = [await lerPrvSemOc(), await lerRateiosPrv()];
  const fornecedores = await lerFornecedores(prvs.map((p) => p.codFor));
  const cadastradas = new Set((await prisma.despesaRecorrente.findMany({ select: { codFor: true, serieSenior: true } })).map((d) => `${d.codFor}|${d.serieSenior}`));
  return montarSugestoes(prvs, rateios, fornecedores).filter((s) => !cadastradas.has(`${s.codFor}|${s.serieSenior}`));
}

// ---------- adocao e geracao das PRV ----------

type Despesa = {
  id: string; descricao: string; codFil: string; codFor: string; serie: string; serieSenior: string | null; valorEstimado: number;
  regraTipo: string; regraNum: number; periodicidade: number; mesInicio: string; rateio: string; ativa: boolean;
};

export type Dependencias = {
  lerPrv: (codFor: string) => Promise<PrvSenior[]>;
  gravar: (despesa: Despesa, comp: string, numTit: string, vencimento: string) => Promise<ResultadoGravacao>;
  existe: (codFor: string, numTit: string) => Promise<boolean>;
};

/** Linhas de rateio do titulo (valores que somam o valor exato) a partir dos percentuais do cadastro. */
export function rateioDoTitulo(rateio: LinhaRateioCad[], valor: number) {
  return consolidarRateioTitulo(
    rateio.map((r) => ({ CODCCU: r.codCcu, CTAFIN: r.ctaFin, NUMPRJ: r.numPrj, CODFPJ: r.codFpj, VLRRAT: String(r.perc).replace(".", ",") })),
    valor
  );
}

export const dependenciasReais: Dependencias = {
  lerPrv: (codFor) => lerPrvSemOc(codFor),
  existe: (codFor, numTit) => tituloExiste(codFor, numTit, TPT_PRV),
  gravar: async (d, comp, numTit, vencimento) => {
    const linhas = rateioDoTitulo(JSON.parse(d.rateio), d.valorEstimado);
    if (!linhas.length) throw new Error("Despesa sem rateio.");
    const base = {
      codEmp: COD_EMP, codFil: Number(d.codFil), numTit, codTpt: TPT_PRV, codFor: Number(d.codFor), codTns: TNS_PRV,
      emissao: new Date(), vencimento: new Date(`${vencimento}T00:00:00Z`), valor: d.valorEstimado,
      obs: `PREVISAO ${d.descricao} ${comp} (APPCNS despesas recorrentes)`, codPor: POR_PRV, codCrt: CRT_PRV, codMoe: "01",
    };
    if (linhas.length === 1) {
      const [u] = linhas;
      return gravarTituloCP({ ...base, codCcu: u.codCcu, ctaFin: u.ctaFin, numPrj: u.numPrj, codFpj: u.codFpj });
    }
    return gravarTituloComRateioCP(base, linhas);
  },
};

/** As PRV do Senior que pertencem a esta despesa: a serie antiga (serieSenior) ou o padrao gerado aqui (SERIE + AAAAMM). */
export function prvsDaDespesa(d: Pick<Despesa, "serie" | "serieSenior">, prvs: PrvSenior[]): PrvSenior[] {
  const gerada = new RegExp(`^${d.serie}\\d{6}$`);
  return prvs.filter((p) => gerada.test(p.numTit) || (d.serieSenior !== null && baseDaSerie(p.numTit) === d.serieSenior));
}

export type ResultadoGeracao = { adotadas: number; criadas: string[]; erros: string[]; avisos: string[] };

/**
 * Adota as PRV que ja existem no Senior e cria as que faltam, de `de` ate `ate` (no maximo 12 meses por vez).
 * Cada mes e' reservado no banco ANTES de gravar no Senior (dois cliques nao geram duas PRV); a prova do sucesso e' a
 * releitura do titulo, nao a resposta do servico. Mes cujo vencimento ja passou nao ganha PRV nova.
 */
export async function gerarPrevisoes(despesaId: string, de: string, ate: string, hoje: string, usuarioId: string | null, deps: Dependencias = dependenciasReais): Promise<ResultadoGeracao> {
  if (!COMP_RE.test(de) || !COMP_RE.test(ate) || ate < de) throw new Error("Período inválido.");
  if (indice(ate) - indice(de) >= MAX_MESES_POR_VEZ) throw new Error(`No máximo ${MAX_MESES_POR_VEZ} meses por vez.`);
  const d = await prisma.despesaRecorrente.findUnique({ where: { id: despesaId } });
  if (!d) throw new Error("Despesa não encontrada.");
  if (!d.ativa) throw new Error("Despesa desativada.");
  const r: ResultadoGeracao = { adotadas: 0, criadas: [], erros: [], avisos: [] };

  // 1) adocao: toda PRV aberta da despesa vira o ciclo do seu mes (a primeira do mes; as outras so' geram aviso)
  const minhas = prvsDaDespesa(d, await deps.lerPrv(d.codFor)).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const ciclos = new Map((await prisma.despesaRecorrenteCiclo.findMany({ where: { despesaId } })).map((c) => [c.competencia, c]));
  for (const p of minhas) {
    const comp = p.vencimento.slice(0, 7);
    const atual = ciclos.get(comp);
    if (atual) {
      // reserva que ficou sem confirmacao numa geracao anterior: a PRV existe, entao o mes esta previsto
      if (atual.status === "GERANDO" && atual.prvNumTit === p.numTit) await prisma.despesaRecorrenteCiclo.update({ where: { id: atual.id }, data: { status: "PREVISTA", observacao: null } });
      else if (atual.prvNumTit !== p.numTit) r.avisos.push(`${comp}: a PRV ${p.numTit} também está aberta no Senior (o mês já usa ${atual.prvNumTit ?? "outra"}).`);
      continue;
    }
    const c = await prisma.despesaRecorrenteCiclo.create({
      data: { despesaId, competencia: comp, status: "PREVISTA", prvNumTit: p.numTit, prvVencimento: new Date(`${p.vencimento}T00:00:00Z`), prvValor: p.valor, prvOrigem: "ADOTADA" },
    });
    ciclos.set(comp, c);
    r.adotadas++;
  }

  // 2) geracao do que falta
  for (const comp of competenciasDevidas(d.mesInicio, d.periodicidade, de, ate)) {
    if (ciclos.has(comp)) continue;
    const venc = vencimentoDe(comp, { tipo: d.regraTipo as Regra["tipo"], num: d.regraNum });
    if (venc < hoje) { r.avisos.push(`${comp}: vencimento ${venc} já passou, PRV não criada.`); continue; }
    const numTit = numTitPrv(d.serie, comp);
    let reserva;
    try {
      reserva = await prisma.despesaRecorrenteCiclo.create({
        data: { despesaId, competencia: comp, status: "GERANDO", prvNumTit: numTit, prvVencimento: new Date(`${venc}T00:00:00Z`), prvValor: d.valorEstimado, prvOrigem: "GERADA" },
      });
    } catch {
      r.erros.push(`${comp}: outro pedido já está gerando este mês.`);
      continue;
    }
    let criado: boolean | null = null;
    let motivo = "";
    try {
      const g = await deps.gravar(d, comp, numTit, venc);
      motivo = g.erroExecucao || g.mensagem;
      criado = await deps.existe(d.codFor, numTit);
    } catch (e) {
      motivo = (e as Error).message;
      criado = await deps.existe(d.codFor, numTit).catch(() => null);
    }
    if (criado === true) {
      await prisma.despesaRecorrenteCiclo.update({ where: { id: reserva.id }, data: { status: "PREVISTA" } });
      await prisma.auditLog.create({ data: { userId: usuarioId, action: "DESPESA_RECORRENTE_PRV_CRIADA", entityType: "DespesaRecorrente", entityId: despesaId, metadata: JSON.stringify({ comp, numTit, venc, valor: d.valorEstimado }) } });
      r.criadas.push(numTit);
    } else if (criado === false) {
      await prisma.despesaRecorrenteCiclo.delete({ where: { id: reserva.id } });
      r.erros.push(`${comp}: o Senior não criou a PRV ${numTit}${motivo ? ` (${motivo})` : ""}.`);
    } else {
      // Nao deu pra conferir: a reserva fica (evita PRV dupla) com a observacao; quem confere e' a proxima geracao/adocao.
      await prisma.despesaRecorrenteCiclo.update({ where: { id: reserva.id }, data: { observacao: `Sem confirmação do Senior: ${motivo}` } });
      r.erros.push(`${comp}: sem resposta confiável do Senior (${motivo}). Confira se a PRV ${numTit} existe antes de repetir.`);
    }
  }
  return r;
}
