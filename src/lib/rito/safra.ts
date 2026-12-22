// Rito de Gestao, aba "Comercial": de que ANO vem o faturamento da empresa e ATE QUANDO cada ano de origem ainda fatura (PURO, so' calculo sobre o que o sistema ja tem):
//   - faturamento de cada contrato, mes a mes: o MESMO do Resultado geral (centros de /api/resultado-operacional; receita bruta, ou liquida das retencoes, conforme o filtro);
//   - carteira (contratado, medido, saldo a medir e medicao mes a mes): a MESMA da aba Carteira (/api/medicao, pedidos de venda do Senior);
//   - assinatura e prazo do contrato: o cadastro de contratos do modulo Comercial (contrato inicial e aditivos); sem cadastro, o inicio do contrato no Senior.
// Nada e' digitado. O ANO DE ORIGEM e' o ano da assinatura do contrato INICIAL: aditivo nao muda o ano, so' estende o prazo. O centro de custo se liga ao cadastro pela sigla do cliente
// mais o numero do contrato (`casarComCadastro`); sem ligacao segura o contrato fica com o inicio do Senior e a tela diz de onde veio cada ano. O "ate quando" e' uma conta simples e dita
// na tela: saldo a medir dividido pelo ritmo dos ultimos 3 meses medidos (a mesma da aba Carteira), limitada ao prazo do contrato quando o cadastro o traz.
// Tudo que soma e' somado em centavos inteiros: os anos fecham com o total, e o saldo se concilia sem sobra.

import { somaMes } from "../medicao/competencia";
import { mesesDoAno } from "./calculos";
import { coberturaEmMeses, mediaUltimosMeses, medidoPorMes, type ContratoMedicao } from "./carteira";

const cent = (v: number): number => Math.round(v * 100);
const reais = (c: number): number => c / 100 || 0;
const soma = (xs: ReadonlyArray<number>): number => xs.reduce((s, x) => s + x, 0);
const dataIso = (s: string | null | undefined): string | null => (s && /^(19|20)\d{2}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null);
const indiceDoMes = (aaaamm: string): number => Number(aaaamm.slice(0, 4)) * 12 + Number(aaaamm.slice(5, 7));
/** Quantos meses de `de` ate `ate` (aaaa-mm); negativo se `ate` vem antes. */
export const mesesEntre = (de: string, ate: string): number => indiceDoMes(ate) - indiceDoMes(de);

/** O saldo que dura mais que isto (10 anos) no ritmo atual nao ganha data de fim: a tela diz "mais de 10 anos". */
export const HORIZONTE_EM_MESES = 120;
/** Quantos meses de medicao entram na media do ritmo (os mesmos da aba Carteira). */
export const MESES_DO_RITMO = 3;

// ------------------------------------------------------------------------------------------------ ligacao com o cadastro de contratos do Comercial

const semAcento = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();

/** Palavras e numeros de um texto de contrato, sem acento nem pontuacao; letras e digitos grudados se separam ("PR029" = "PR 029"). */
export const palavrasDe = (texto: string | null | undefined): string[] =>
  semAcento(texto ?? "").replace(/[^A-Z0-9]+/g, " ").replace(/([A-Z])(\d)/g, "$1 $2").replace(/(\d)([A-Z])/g, "$1 $2").split(" ").filter(Boolean);

/** Palavras que dizem o TIPO do documento (contrato, proposta, ordem de servico...) e nao o cliente: param a sigla e nao servem de marca. */
const PALAVRAS_DE_TIPO: ReadonlySet<string> = new Set(["CT", "PR", "PE", "DJ", "OS", "CR", "AJ", "CONTRATO", "LTDA", "E", "DE", "DO", "DA", "S", "A"]);

/**
 * Numeros que identificam o contrato: 3 ou mais digitos, sem os anos (2000 a 2099) e sem o numero da ordem de servico (o que vem depois de "OS" e' da OS, nao do contrato). Os zeros
 * a esquerda caem ("072" = "72"), para o numero do Senior e o do cadastro se encontrarem mesmo escritos de outro jeito.
 */
export function numerosDoContrato(texto: string | null | undefined): string[] {
  const p = palavrasDe(texto);
  const achados = new Set<string>();
  p.forEach((w, i) => {
    if (!/^\d+$/.test(w) || w.length < 3 || p[i - 1] === "OS") return;
    if (w.length === 4 && Number(w) >= 2000 && Number(w) <= 2099) return;
    const semZeros = w.replace(/^0+/, "");
    if (semZeros) achados.add(semZeros);
  });
  return [...achados];
}

/** A sigla do cliente: as palavras do comeco do nome do centro de custo, ate o tipo do documento ou o primeiro numero ("PM ALFAVILLE CT 026/2021" = PM ALFAVILLE). */
export function siglaDoCentro(nome: string | null | undefined): string[] {
  const saida: string[] = [];
  for (const w of palavrasDe(nome)) {
    if (PALAVRAS_DE_TIPO.has(w) || /\d/.test(w)) break;
    saida.push(w);
  }
  return saida;
}

/** Palavras soltas depois da sigla (NOR, SUL, LESTE...): quando o mesmo numero de contrato tem varios cadastros (um por unidade), escolhem o certo. */
const palavrasExtras = (nome: string, sigla: ReadonlyArray<string>): string[] => palavrasDe(nome).filter((w) => /^[A-Z]+$/.test(w) && !PALAVRAS_DE_TIPO.has(w) && !sigla.includes(w));

/** Um documento do cadastro do Comercial (contrato inicial ou aditivo): so' os campos que a conta usa. */
export type DocumentoDoCadastro = { identificacao: string; emissao: string | null; vigenciaFim: string | null; contrato?: string | null; item?: string | null };

/** Um contrato do cadastro (todos os documentos da mesma identificacao): assinatura = emissao do contrato inicial; prazo = a vigencia mais distante (aditivos estendem). */
export type ContratoDoCadastro = { identificacao: string; palavras: ReadonlySet<string>; numeros: ReadonlyArray<string>; assinatura: string | null; prazo: string | null; documentos: number };

export function agruparCadastro(docs: ReadonlyArray<DocumentoDoCadastro>): ContratoDoCadastro[] {
  const mapa = new Map<string, DocumentoDoCadastro[]>();
  for (const d of docs) {
    const chave = (d.identificacao ?? "").trim();
    if (!chave) continue;
    const lista = mapa.get(chave);
    if (lista) lista.push(d); else mapa.set(chave, [d]);
  }
  const datas = (ds: ReadonlyArray<DocumentoDoCadastro>): string[] => ds.map((d) => dataIso(d.emissao)).filter((x): x is string => !!x).sort();
  return [...mapa.entries()].map(([identificacao, lista]) => {
    // a assinatura e' a do contrato inicial; se o cadastro nao marca qual e' o inicial (ou ele esta sem data), vale a emissao mais antiga entre todos os documentos
    const iniciais = datas(lista.filter((d) => /inicial/i.test(d.item ?? "")));
    const emissoes = iniciais.length ? iniciais : datas(lista);
    const fins = lista.map((d) => dataIso(d.vigenciaFim)).filter((x): x is string => !!x).sort();
    return {
      identificacao,
      palavras: new Set([identificacao, ...lista.map((d) => d.contrato ?? "")].flatMap((t) => palavrasDe(t))),
      numeros: [...new Set([identificacao, ...lista.map((d) => d.contrato ?? "")].flatMap((t) => numerosDoContrato(t)))],
      assinatura: emissoes[0] ?? null,
      prazo: fins.length ? fins[fins.length - 1] : null,
      documentos: lista.length,
    };
  });
}

/**
 * Os contratos do cadastro que sao deste centro de custo. A regra e' estreita de proposito: a sigla do cliente (todas as palavras do comeco do nome do centro) tem que estar na
 * identificacao do cadastro E ao menos um numero de contrato do centro (do nome dele ou do numero oficial do Senior) tem que ser um numero do cadastro. Se sobrar mais de um
 * cadastro com o mesmo numero (uma unidade de cada), valem so' os que trazem as palavras soltas do nome (NOR, SUL...), quando existirem. Sem sigla ou sem numero: nenhum.
 */
export function casarComCadastro(centro: { nome: string; referencias?: ReadonlyArray<string> }, cadastro: ReadonlyArray<ContratoDoCadastro>): ContratoDoCadastro[] {
  const sigla = siglaDoCentro(centro.nome);
  if (!sigla.length) return [];
  const numeros = new Set([centro.nome, ...(centro.referencias ?? [])].flatMap((t) => numerosDoContrato(t)));
  if (!numeros.size) return [];
  const candidatos = cadastro.filter((c) => sigla.every((w) => c.palavras.has(w)) && c.numeros.some((n) => numeros.has(n)));
  if (candidatos.length <= 1) return candidatos;
  const extras = palavrasExtras(centro.nome, sigla);
  if (!extras.length) return candidatos;
  const comExtras = candidatos.filter((c) => extras.every((w) => c.palavras.has(w)));
  return comExtras.length ? comExtras : candidatos;
}

export type FonteDaOrigem = "cadastro" | "senior";
export type OrigemDoContrato = {
  /** Ano da assinatura do contrato inicial; null = nenhuma fonte tem a data. */
  ano: number | null;
  data: string | null;
  fonte: FonteDaOrigem | null;
  /** Vigencia mais distante do cadastro (aditivos incluidos); null = o contrato nao esta no cadastro ou o cadastro nao tem prazo. */
  prazo: string | null;
  /** As identificacoes do cadastro ligadas ao centro (para a tela mostrar de onde veio). */
  casados: string[];
};

/** O ano de origem: a assinatura mais antiga no cadastro; sem cadastro, o inicio mais antigo entre os contratos do Senior do centro. */
export function origemDoContrato({ centro, iniciosDoSenior, cadastro }: { centro: { nome: string; referencias?: ReadonlyArray<string> }; iniciosDoSenior: ReadonlyArray<string | null | undefined>; cadastro: ReadonlyArray<ContratoDoCadastro> }): OrigemDoContrato {
  const casados = casarComCadastro(centro, cadastro);
  const assinatura = casados.map((c) => c.assinatura).filter((x): x is string => !!x).sort()[0] ?? null;
  const prazos = casados.map((c) => c.prazo).filter((x): x is string => !!x).sort();
  const inicio = iniciosDoSenior.map(dataIso).filter((x): x is string => !!x).sort()[0] ?? null;
  const data = assinatura ?? inicio;
  return { ano: data ? Number(data.slice(0, 4)) : null, data, fonte: assinatura ? "cadastro" : inicio ? "senior" : null, prazo: prazos.length ? prazos[prazos.length - 1] : null, casados: casados.map((c) => c.identificacao) };
}

// ------------------------------------------------------------------------------------------------ ate quando: o saldo a medir no ritmo atual, limitado ao prazo

export type SituacaoDoSaldo = "esgotado" | "sem-medicao-recente" | "no-ritmo" | "limitado-pelo-prazo" | "prazo-vencido";
export type MedicaoFutura = { mes: string; valor: number };

export type ProjecaoDoSaldo = {
  saldo: number;
  /** Medicao mensal media dos ultimos 3 meses medidos; null = sem medicao recente. */
  ritmo: number | null;
  /** Quantos meses o saldo dura no ritmo (sem olhar o prazo); null sem saldo ou sem ritmo. */
  meses: number | null;
  /** Ultimo mes (aaaa-mm) em que ainda se mede: o fim do saldo ou o prazo, o que vier primeiro. Null sem previsao ou quando passa do horizonte. */
  fim: string | null;
  situacao: SituacaoDoSaldo;
  /** Parte do saldo que nao cabe no prazo do contrato no ritmo atual (0 quando cabe ou quando nao ha prazo). */
  alemDoPrazo: number;
  /** O prazo do cadastro ja passou (e ha saldo a medir). */
  prazoVencido: boolean;
  /** O saldo dura mais que o horizonte: nao ha data de fim. */
  alemDoHorizonte: boolean;
  /** A medicao de cada mes futuro (do mes seguinte ao atual em diante): a soma mais `alemDoPrazo` e' o saldo, ao centavo. */
  agenda: MedicaoFutura[];
};

/**
 * `mesAtual` (aaaa-mm) e' o mes em andamento: o saldo e' o de hoje e a medicao futura comeca no mes seguinte. Prazo ja vencido com medicao recente continua medindo no ritmo (o fim e'
 * o do saldo e a tela avisa o vencimento). Sem ritmo nao ha previsao: o saldo fica registrado como "sem medicao recente", sem data nem agenda.
 */
export function projetarSaldo({ saldo, ritmo, mesAtual, prazo }: { saldo: number; ritmo: number | null; mesAtual: string; prazo: string | null }): ProjecaoDoSaldo {
  const sC = cent(saldo);
  const prazoMes = prazo ? prazo.slice(0, 7) : null;
  const vencido = prazoMes !== null && prazoMes < mesAtual;
  const base = { saldo: reais(sC), ritmo, meses: null as number | null, fim: null as string | null, alemDoPrazo: 0, prazoVencido: vencido && sC > 0, alemDoHorizonte: false, agenda: [] as MedicaoFutura[] };
  if (sC <= 0) return { ...base, situacao: "esgotado", prazoVencido: false };
  const rC = ritmo === null ? 0 : cent(ritmo);
  if (rC <= 0) return { ...base, situacao: "sem-medicao-recente" };

  const n = Math.ceil(sC / rC); // meses de medicao para consumir o saldo todo
  const ate = prazoMes !== null && !vencido ? mesesEntre(mesAtual, prazoMes) : null; // meses futuros ate o prazo (0 = o prazo e' este mes)
  const limitadoPeloPrazo = ate !== null && ate < n;
  const cabeC = limitadoPeloPrazo ? rC * (ate as number) : sC; // quanto do saldo cabe no ritmo e no prazo
  const mesesDeMedicao = limitadoPeloPrazo ? (ate as number) : n;
  const m = Math.min(mesesDeMedicao, HORIZONTE_EM_MESES);
  const agenda: MedicaoFutura[] = [];
  for (let i = 1; i <= m; i++) agenda.push({ mes: somaMes(mesAtual, i), valor: reais(i < m ? rC : cabeC - rC * (m - 1)) });
  const alemDoHorizonte = mesesDeMedicao > HORIZONTE_EM_MESES;
  return {
    ...base, meses: sC / rC, agenda, alemDoHorizonte,
    fim: alemDoHorizonte ? null : limitadoPeloPrazo ? (prazoMes as string) : somaMes(mesAtual, n),
    situacao: limitadoPeloPrazo ? "limitado-pelo-prazo" : vencido ? "prazo-vencido" : "no-ritmo",
    alemDoPrazo: reais(sC - cabeC),
  };
}

// ------------------------------------------------------------------------------------------------ a safra: faturamento por ano de origem

export type CentroDaReceita = { codccu: string; nome: string; tipo: string; receita: ReadonlyArray<number>; retencoes: ReadonlyArray<number> };

export type LinhaDaSafra = {
  chave: string;
  codccu: string | null;
  nome: string;
  /** Numeros dos contratos de venda do Senior deste centro. */
  contratosSenior: string[];
  origem: OrigemDoContrato;
  /** Faturamento de cada um dos 12 meses do ano (0 onde nao ha dado). */
  faturamento: number[];
  /** Faturamento de janeiro ate o mes de referencia. */
  noAno: number;
  saldo: number;
  /** Parte do saldo em contratos sem medicao recente (nao ha como prever quando sai). */
  saldoSemMedicao: number;
  /** Parte do saldo em contratos cujo prazo no cadastro ja passou. */
  saldoVencido: number;
  /** Parte do saldo que nao cabe no prazo do contrato no ritmo atual. */
  alemDoPrazo: number;
  /** Medicao esperada de cada mes futuro (soma dos contratos do centro). */
  agenda: MedicaoFutura[];
  ritmo: number;
  fim: string | null;
  alemDoHorizonte: boolean;
  situacao: SituacaoDoSaldo;
};

export type GrupoDeOrigem = {
  /** Ano de origem; null = contratos sem nenhuma data de inicio. */
  ano: number | null;
  rotulo: string;
  contratos: number;
  faturamento: number[];
  noAno: number;
  /** Parte do faturamento do periodo (0 a 1); null quando o total e' zero. */
  participacao: number | null;
  saldo: number;
  saldoSemMedicao: number;
  saldoVencido: number;
  alemDoPrazo: number;
  ritmo: number;
  /** O ultimo mes (aaaa-mm) em que algum contrato do grupo ainda mede; null = nenhum tem previsao (ou algum passa do horizonte). */
  fim: string | null;
  alemDoHorizonte: boolean;
  /** A vigencia mais distante do cadastro entre os contratos do grupo. */
  prazo: string | null;
  linhas: LinhaDaSafra[];
};

/** O saldo a medir aberto em quatro partes que somam o saldo, ao centavo: o que vai para o grafico, o que esta sem medicao recente, o que passa do prazo e o medido acima do contratado. */
export type ConciliacaoDoSaldo = { noGrafico: number; semMedicaoRecente: number; alemDoPrazo: number; medidoAcima: number };

export type Safra = {
  ano: number;
  mesRef: number;
  mesAtual: string;
  /** Meses do ano com dado (o mes existe na base do Resultado). */
  temDado: boolean[];
  grupos: GrupoDeOrigem[];
  total: {
    contratos: number; faturamento: number[]; noAno: number;
    /** Faturamento do periodo dos contratos assinados antes do ano visto (e a parte dele); null sem faturamento. */
    deAnosAnteriores: { valor: number; participacao: number | null };
    saldo: number; saldoSemMedicao: number; saldoVencido: number; alemDoPrazo: number;
    /** Medicao mensal media dos ultimos 3 meses medidos, do conjunto (a da aba Carteira); null sem medicao. */
    ritmo: number | null; cobertura: number | null;
    conciliacao: ConciliacaoDoSaldo;
  };
  fontes: { cadastro: number; senior: number; semData: number; comPrazo: number };
};

export type EntradaDaSafra = {
  centros: ReadonlyArray<CentroDaReceita>;
  /** Os meses da API do Resultado (aaaa-mm), na ordem. */
  meses: ReadonlyArray<string>;
  ano: number;
  /** Mes de referencia (0 a 11). */
  mesRef: number;
  /** Faturamento liquido das retencoes (true) ou bruto (false): a escolha do filtro do Rito. */
  liquida: boolean;
  /** Mes em andamento (aaaa-mm), o mesmo da API de medicao. */
  mesAtual: string;
  carteira: ReadonlyArray<ContratoMedicao>;
  cadastro: ReadonlyArray<DocumentoDoCadastro>;
};

export const ROTULO_SEM_DATA = "Sem data de início";
const maiorMes = (xs: ReadonlyArray<string | null>): string | null => { const v = xs.filter((x): x is string => !!x).sort(); return v.length ? v[v.length - 1] : null; };

export function montarSafra(e: EntradaDaSafra): Safra {
  const cadastro = agruparCadastro(e.cadastro);
  const doAno = mesesDoAno(e.ano);
  const posicao = doAno.map((m) => e.meses.indexOf(m));
  const temDado = posicao.map((p) => p >= 0);
  const ate = Math.min(Math.max(e.mesRef, 0), 11);
  const temDadoCarteira = doAno.map((m) => m <= e.mesAtual);

  type Unidade = { chave: string; codccu: string | null; nome: string; referencias: string[]; inicios: string[]; contratos: ContratoMedicao[]; centavos: number[] };
  const unidades = new Map<string, Unidade>();
  const unidade = (chave: string, codccu: string | null, nome: string): Unidade => {
    const existente = unidades.get(chave);
    if (existente) return existente;
    const nova: Unidade = { chave, codccu, nome, referencias: [], inicios: [], contratos: [], centavos: Array.from({ length: 12 }, () => 0) };
    unidades.set(chave, nova);
    return nova;
  };

  for (const c of e.centros) {
    if (c.tipo !== "CONTRATO") continue;
    const u = unidade(c.codccu, c.codccu, c.nome);
    posicao.forEach((p, i) => {
      if (p < 0) return;
      const receita = cent(c.receita[p] ?? 0);
      u.centavos[i] += e.liquida ? receita - cent(c.retencoes[p] ?? 0) : receita;
    });
  }
  for (const k of e.carteira) {
    const u = unidade(k.codccu ?? `ctr:${k.numCtr}`, k.codccu, k.ccuNome ?? `Contrato ${k.numCtr}`);
    u.contratos.push(k);
    if (k.numOfi) u.referencias.push(k.numOfi);
    if (k.inicio) u.inicios.push(k.inicio);
  }

  const linhas: LinhaDaSafra[] = [];
  for (const u of unidades.values()) {
    const origem = origemDoContrato({ centro: { nome: u.nome, referencias: u.referencias }, iniciosDoSenior: u.inicios, cadastro });
    const projecoes = u.contratos.map((k) => {
      const porMes = new Map(k.serie.map((p) => [p.mes, p.valor] as const));
      const ritmo = mediaUltimosMeses(doAno.map((m) => porMes.get(m) ?? 0), temDadoCarteira, ate, MESES_DO_RITMO);
      return projetarSaldo({ saldo: reais(cent(k.valorContratado) - cent(k.valorMedido)), ritmo, mesAtual: e.mesAtual, prazo: origem.prazo });
    });
    const saldoC = soma(projecoes.map((p) => cent(p.saldo)));
    if (u.centavos.every((c) => c === 0) && saldoC === 0) continue; // sem faturamento no ano e sem saldo: nao ha o que mostrar
    const agendaC = new Map<string, number>();
    for (const p of projecoes) for (const a of p.agenda) agendaC.set(a.mes, (agendaC.get(a.mes) ?? 0) + cent(a.valor));
    const alemDoHorizonte = projecoes.some((p) => p.alemDoHorizonte);
    const situacao: SituacaoDoSaldo = projecoes.some((p) => p.situacao === "limitado-pelo-prazo") ? "limitado-pelo-prazo"
      : projecoes.some((p) => p.situacao === "prazo-vencido") ? "prazo-vencido"
      : projecoes.some((p) => p.situacao === "no-ritmo") ? "no-ritmo"
      : projecoes.some((p) => p.situacao === "sem-medicao-recente") ? "sem-medicao-recente" : "esgotado";
    linhas.push({
      chave: u.chave, codccu: u.codccu, nome: u.nome, contratosSenior: u.contratos.map((k) => k.numCtr), origem,
      faturamento: u.centavos.map(reais), noAno: reais(soma(u.centavos.slice(0, ate + 1))),
      saldo: reais(saldoC),
      saldoSemMedicao: reais(soma(projecoes.filter((p) => p.situacao === "sem-medicao-recente").map((p) => cent(p.saldo)))),
      saldoVencido: reais(soma(projecoes.filter((p) => p.prazoVencido).map((p) => cent(p.saldo)))),
      alemDoPrazo: reais(soma(projecoes.map((p) => cent(p.alemDoPrazo)))),
      agenda: [...agendaC.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([mes, c]) => ({ mes, valor: reais(c) })),
      ritmo: reais(soma(projecoes.map((p) => cent(p.ritmo ?? 0)))),
      fim: alemDoHorizonte ? null : maiorMes(projecoes.map((p) => p.fim)), alemDoHorizonte, situacao,
    });
  }

  const porAno = new Map<number | null, LinhaDaSafra[]>();
  for (const l of linhas) { const lista = porAno.get(l.origem.ano); if (lista) lista.push(l); else porAno.set(l.origem.ano, [l]); }
  const totalNoAnoC = soma(linhas.map((l) => cent(l.noAno)));
  const grupos: GrupoDeOrigem[] = [...porAno.entries()]
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : a - b))
    .map(([ano, ls]) => {
      const ordenadas = [...ls].sort((a, b) => b.noAno - a.noAno || b.saldo - a.saldo || a.nome.localeCompare(b.nome, "pt-BR"));
      const noAnoC = soma(ordenadas.map((l) => cent(l.noAno)));
      const alemDoHorizonte = ordenadas.some((l) => l.alemDoHorizonte);
      return {
        ano, rotulo: ano === null ? ROTULO_SEM_DATA : String(ano), contratos: ordenadas.length,
        faturamento: Array.from({ length: 12 }, (_, i) => reais(soma(ordenadas.map((l) => cent(l.faturamento[i] ?? 0))))),
        noAno: reais(noAnoC), participacao: totalNoAnoC === 0 ? null : noAnoC / totalNoAnoC,
        saldo: reais(soma(ordenadas.map((l) => cent(l.saldo)))), saldoSemMedicao: reais(soma(ordenadas.map((l) => cent(l.saldoSemMedicao)))),
        saldoVencido: reais(soma(ordenadas.map((l) => cent(l.saldoVencido)))), alemDoPrazo: reais(soma(ordenadas.map((l) => cent(l.alemDoPrazo)))),
        ritmo: reais(soma(ordenadas.map((l) => cent(l.ritmo)))), fim: alemDoHorizonte ? null : maiorMes(ordenadas.map((l) => l.fim)), alemDoHorizonte,
        prazo: maiorMes(ordenadas.map((l) => l.origem.prazo)), linhas: ordenadas,
      };
    });

  const anteriorC = soma(grupos.filter((g) => g.ano !== null && g.ano < e.ano).map((g) => cent(g.noAno)));
  const saldoC = soma(linhas.map((l) => cent(l.saldo)));
  const semMedC = soma(linhas.map((l) => cent(l.saldoSemMedicao)));
  const alemC = soma(linhas.map((l) => cent(l.alemDoPrazo)));
  const graficoC = soma(linhas.flatMap((l) => l.agenda.map((a) => cent(a.valor))));
  // a mesma conta da aba Carteira: ritmo = media dos ultimos 3 meses medidos do conjunto; cobertura = saldo / ritmo
  const ritmoCarteira = mediaUltimosMeses(medidoPorMes(e.carteira, e.ano), temDadoCarteira, ate, MESES_DO_RITMO);
  return {
    ano: e.ano, mesRef: ate, mesAtual: e.mesAtual, temDado, grupos,
    total: {
      contratos: linhas.length, noAno: reais(totalNoAnoC),
      faturamento: Array.from({ length: 12 }, (_, i) => reais(soma(linhas.map((l) => cent(l.faturamento[i] ?? 0))))),
      deAnosAnteriores: { valor: reais(anteriorC), participacao: totalNoAnoC === 0 ? null : anteriorC / totalNoAnoC },
      saldo: reais(saldoC), saldoSemMedicao: reais(semMedC), saldoVencido: reais(soma(linhas.map((l) => cent(l.saldoVencido)))), alemDoPrazo: reais(alemC),
      ritmo: ritmoCarteira, cobertura: coberturaEmMeses(reais(saldoC), ritmoCarteira),
      conciliacao: { noGrafico: reais(graficoC), semMedicaoRecente: reais(semMedC), alemDoPrazo: reais(alemC), medidoAcima: reais(saldoC - graficoC - semMedC - alemC) },
    },
    fontes: {
      cadastro: linhas.filter((l) => l.origem.fonte === "cadastro").length, senior: linhas.filter((l) => l.origem.fonte === "senior").length,
      semData: linhas.filter((l) => l.origem.fonte === null).length, comPrazo: linhas.filter((l) => !!l.origem.prazo).length,
    },
  };
}

/** O faturamento de cada mes da safra contra o do Resultado geral (`faturamento` de realizadoDoAno): so' os meses com dado; diferenca em reais (0 = fecha ao centavo). */
export function conferirComRito(safra: { temDado: ReadonlyArray<boolean>; total: { faturamento: ReadonlyArray<number> } }, faturamentoDoRito: ReadonlyArray<number>): { fecha: boolean; diferenca: number } {
  let diferenca = 0;
  safra.temDado.forEach((tem, i) => { if (tem) diferenca += cent(safra.total.faturamento[i] ?? 0) - cent(faturamentoDoRito[i] ?? 0); });
  return { fecha: diferenca === 0, diferenca: reais(diferenca) };
}

// ------------------------------------------------------------------------------------------------ cores e series: a idade do contrato em relacao ao ano visto

/**
 * Rampa AZUL ordinal (do guia de dataviz: degraus 250, 350, 500, 600 e 700), da idade 0 (assinado no proprio ano, o mais claro) ate a idade 4 (quatro anos ou mais, o mais escuro).
 * Validada com o script do guia (modo ordinal, fundo branco): luminosidade monotona, passo entre degraus >= 0,06, extremo claro com 2,06:1 de contraste e matiz unico.
 */
export const RAMPA_DA_IDADE: ReadonlyArray<string> = ["#84b9f3", "#519ced", "#2370cd", "#1757ac", "#0e3d7e"];
export const COR_SEM_DATA = "#9aa5b1";
export const IDADE_MAXIMA = RAMPA_DA_IDADE.length - 1;

/** Idade do contrato no ano visto: 0 = assinado neste ano (ou depois), 4 = quatro anos ou mais; null = sem data. */
export const idadeDaOrigem = (anoDeOrigem: number | null, ano: number): number | null => (anoDeOrigem === null ? null : Math.min(Math.max(ano - anoDeOrigem, 0), IDADE_MAXIMA));
export const corDaOrigem = (anoDeOrigem: number | null, ano: number): string => { const i = idadeDaOrigem(anoDeOrigem, ano); return i === null ? COR_SEM_DATA : RAMPA_DA_IDADE[i]; };

/** Nome de cada faixa de idade: o ano de origem; a mais velha vira "AAAA ou antes" quando algum contrato e' de antes dela. */
export function rotulosDasIdades(grupos: ReadonlyArray<Pick<GrupoDeOrigem, "ano">>, ano: number): string[] {
  const fundiu = grupos.some((g) => g.ano !== null && g.ano < ano - IDADE_MAXIMA);
  return RAMPA_DA_IDADE.map((_, i) => (i === IDADE_MAXIMA && fundiu ? `${ano - i} ou antes` : String(ano - i)));
}

export type SerieDaOrigem = { id: string; rotulo: string; /** Idade da faixa (0 a 4); null = sem data. */ idade: number | null; cor: string; valores: number[] };

/** Uma serie por faixa de idade, da mais velha (embaixo) a mais nova (em cima), e "sem data" no topo. Faixa sem valor nenhum fica de fora; a soma das series e' o total de cada coluna. */
function montarSeries(itens: ReadonlyArray<{ idade: number | null; coluna: number; c: number }>, nColunas: number, grupos: ReadonlyArray<Pick<GrupoDeOrigem, "ano">>, ano: number): SerieDaOrigem[] {
  const nomes = rotulosDasIdades(grupos, ano);
  const faixas: Array<number | null> = [...Array.from({ length: IDADE_MAXIMA + 1 }, (_, k) => IDADE_MAXIMA - k), null];
  const series: SerieDaOrigem[] = [];
  for (const idade of faixas) {
    const centavos = Array.from({ length: nColunas }, () => 0);
    for (const it of itens) if (it.idade === idade) centavos[it.coluna] += it.c;
    if (centavos.every((c) => c === 0)) continue;
    series.push({ id: idade === null ? "sem-data" : `idade-${idade}`, rotulo: idade === null ? ROTULO_SEM_DATA : nomes[idade], idade, cor: idade === null ? COR_SEM_DATA : RAMPA_DA_IDADE[idade], valores: centavos.map(reais) });
  }
  return series;
}

/** O faturamento de cada mes (janeiro a dezembro do ano visto) dividido por faixa de idade do contrato. */
export function seriesDaOrigem(grupos: ReadonlyArray<GrupoDeOrigem>, ano: number): SerieDaOrigem[] {
  const itens = grupos.flatMap((g) => g.faturamento.map((v, i) => ({ idade: idadeDaOrigem(g.ano, ano), coluna: i, c: cent(v) })));
  return montarSeries(itens, 12, grupos, ano);
}

export type ColunaDaProjecao = { chave: string; rotulo: string; rotuloLongo: string };
export type ProjecaoPorAno = { colunas: ColunaDaProjecao[]; series: SerieDaOrigem[]; /** Soma de cada coluna. */ porColuna: number[]; total: number };

const MESES_ABREV = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/**
 * A medicao que ainda vem (agenda de cada contrato) somada por ano civil e dividida por faixa de idade. Comeca no mes seguinte ao atual; passando de `max` colunas, a ultima junta
 * todos os anos dali em diante. A soma de tudo e' o saldo no ritmo e dentro do prazo (`conciliacao.noGrafico`).
 */
export function projetarPorAno(grupos: ReadonlyArray<GrupoDeOrigem>, ano: number, mesAtual: string, max = 7): ProjecaoPorAno {
  const itens = grupos.flatMap((g) => g.linhas.flatMap((l) => l.agenda.map((a) => ({ idade: idadeDaOrigem(g.ano, ano), mes: a.mes, c: cent(a.valor) }))));
  if (!itens.length) return { colunas: [], series: [], porColuna: [], total: 0 };
  const inicio = somaMes(mesAtual, 1);
  const primeiro = Number(inicio.slice(0, 4));
  const ultimo = Math.max(...itens.map((i) => Number(i.mes.slice(0, 4))));
  const nColunas = Math.min(ultimo - primeiro + 1, Math.max(2, max));
  const abre = ultimo - primeiro + 1 > nColunas; // a ultima coluna junta os anos seguintes
  const colunaDoMes = (mes: string): number => Math.min(Number(mes.slice(0, 4)) - primeiro, nColunas - 1);
  const parcial = Number(inicio.slice(5, 7)) > 1; // o primeiro ano comeca depois de janeiro: o rotulo diz de que mes
  const colunas: ColunaDaProjecao[] = Array.from({ length: nColunas }, (_, k) => {
    const a = primeiro + k;
    if (k === 0 && parcial) return { chave: String(a), rotulo: `${MESES_ABREV[Number(inicio.slice(5, 7)) - 1]}–dez/${String(a).slice(2)}`, rotuloLongo: `${MESES_ABREV[Number(inicio.slice(5, 7)) - 1]} a dez de ${a}` };
    if (k === nColunas - 1 && abre) return { chave: `${a}+`, rotulo: `${a}+`, rotuloLongo: `${a} em diante` };
    return { chave: String(a), rotulo: String(a), rotuloLongo: `Ano ${a}` };
  });
  const series = montarSeries(itens.map((i) => ({ idade: i.idade, coluna: colunaDoMes(i.mes), c: i.c })), nColunas, grupos, ano);
  const porColuna = Array.from({ length: nColunas }, (_, k) => reais(soma(series.map((s) => cent(s.valores[k] ?? 0)))));
  return { colunas, series, porColuna, total: reais(soma(porColuna.map(cent))) };
}
