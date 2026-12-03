// Receita linha a linha: casa os itens do P0 de receita com as linhas medidas do contrato no Senior e compara previsto x realizado de cada linha,
// mes a mes -- puro (sem React), testavel.
//
// O P0 de receita (planilha de medicoes da area) e o contrato lancado no Senior (linhas E160CVS) descrevem as MESMAS atividades -- funcao, equipe,
// servico --, escritas por pessoas diferentes: caixa, acento e hifen, palavra cortada, erro de digitacao, a frente de servico a mais no nome.
// Por isso o casamento e' feito pelo NOME, em etapas da mais segura para a menos segura, e cada par leva a CERTEZA com que foi feito (a tela avisa
// quando o nome nao e' identico). O que nao casa NAO e' descartado nem forcado: fica a parte ("so' no P0" / "so' no Senior"), de modo que o total
// da comparacao sempre fecha com o total do P0 e com o total medido. Ambiguidade nunca vira palpite: com dois candidatos possiveis, nenhum e' escolhido.
//
//   igual     mesmo nome (sem acento, caixa, pontuacao, artigo e plural). Varias linhas com o mesmo nome formam um grupo (k itens x m linhas).
//   parecido  so' a separacao das palavras muda ("FloraEquipe"), ou todas as palavras batem com tolerancia a erro de digitacao ou palavra cortada;
//             numeros e letras soltas (50, 100, equipe 1, frente A) so' casam exatos.
//   contido   as palavras de um nome estao todas no outro (que so' tem palavras a mais) e so' ha' esse candidato dos dois lados; e nenhum item
//             mais especifico do P0 (ja' com par ou nao) cabe na linha -- se coubesse, a linha seria dele, nao do item mais geral.
//   agrupado  o item do P0 e' mais geral (a funcao) e o Senior detalha por frente/equipe: as linhas do Senior que contem o nome do item somam nele.
//             So' para item ainda sem par, so' quando ele e' o unico mais especifico que cabe na linha, e nunca quando sobra numero na linha (50, 100).
//
// Nada e' estimado: so' reorganiza o previsto do P0 e o medido do Senior. As regras de mes (fechado, em andamento, por vir) sao as de
// compararReceitaMensal (src/lib/p0/horizonte.ts).

import { chaveMes, soma, type ContaDoContrato } from "../custos/agregacao";
import { TOLERANCIA } from "./comparar";

/** Arredonda para centavos; "+ 0" troca -0 por 0 (um desvio de -0,001 nao pode aparecer como "-0,00"). */
const centavos = (v: number) => Math.round(v * 100) / 100 + 0;
/** delta / |previsto|; null quando nao ha previsto para comparar. */
const pctDe = (delta: number, previsto: number): number | null => (Math.abs(previsto) >= TOLERANCIA ? delta / Math.abs(previsto) : null);

// ---------------------------------------------------------------- tipos

/** Um item do P0 de receita: o nome na planilha e o previsto de cada mes ("aaaa-mm" -> valor). */
export type ItemPrevisto = { nome: string; porMes: Readonly<Record<string, number>> };
/** Uma linha do contrato no Senior: a descricao e o medido de cada mes ("aaaa-mm" -> valor dos itens dos pedidos). */
export type LinhaMedida = { id: string; descricao: string; porMes: Readonly<Record<string, number>> };

export type Certeza = "igual" | "parecido" | "contido" | "agrupado";
export type ParCasado = { itens: ItemPrevisto[]; linhas: LinhaMedida[]; certeza: Certeza };
export type CasamentoReceita = { pares: ParCasado[]; soP0: ItemPrevisto[]; soSenior: LinhaMedida[] };

/** As contas do P0 de receita (uma por item) no formato do casador. */
export function itensDoP0(contas: ReadonlyArray<ContaDoContrato>): ItemPrevisto[] {
  return contas.map((c) => {
    const porMes: Record<string, number> = {};
    for (const m of c.meses) {
      const k = chaveMes(m.competencia);
      porMes[k] = (porMes[k] ?? 0) + m.valor;
    }
    return { nome: c.contaFinanceira, porMes };
  });
}

/** As linhas de /api/medicao/[numCtr] (medido por mes em valor e quantidade) no formato do casador: so' o valor. */
export type LinhaDaResposta = { seqCvs: number; descricao: string; porMes: Readonly<Record<string, { valor: number }>> };
export function linhasMedidasDaResposta(linhas: ReadonlyArray<LinhaDaResposta>): LinhaMedida[] {
  return linhas.map((l) => ({
    id: String(l.seqCvs),
    descricao: l.descricao,
    porMes: Object.fromEntries(Object.entries(l.porMes).map(([mes, c]) => [mes, c.valor])),
  }));
}

// ---------------------------------------------------------------- nomes

/** Maiusculas, sem acento, so' letras e numeros separados por um espaco. */
export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

// "A" e "O" ficam de fora da lista de proposito: "frente A" e "frente B" nao podem virar o mesmo nome.
const PARADA = new Set(["DE", "DA", "DO", "DAS", "DOS", "E", "EM", "AS", "OS", "NO", "NA", "PARA", "COM", "POR"]);
const temDigito = (w: string) => /\d/.test(w);

/** As palavras que identificam o nome: sem artigos e preposicoes, no singular (HORAS EXTRAS -> HORA EXTRA). */
export function palavrasDe(texto: string): string[] {
  const r: string[] = [];
  for (const w of normalizar(texto).split(" ")) {
    if (!w || PARADA.has(w)) continue;
    r.push(w.length > 3 && w.endsWith("S") && !temDigito(w) ? w.slice(0, -1) : w);
  }
  return r;
}

/** Distancia de edicao (inserir, apagar, trocar uma letra custa 1). */
function distancia(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let ant = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const atual = [i];
    for (let j = 1; j <= b.length; j++) {
      atual[j] = Math.min(ant[j] + 1, atual[j - 1] + 1, ant[j - 1] + (a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1));
    }
    ant = atual;
  }
  return ant[b.length];
}

/**
 * Duas palavras (ja' normalizadas) sao a mesma? Iguais; uma o comeco da outra (palavra cortada no Senior: PLAT/PLATO, COORDENA/COORDENADOR);
 * ou com 1 letra de diferenca (palavras de 5 a 7 letras) / ate 2 (8 ou mais). Numero, codigo e palavra de ate 4 letras (50, 100, 1, A, B, EQUIPE) so'
 * casam exatos: 50 nao e' 100 e JUNIOR (6 letras) nao e' SENIOR.
 */
export function palavraIgual(a: string, b: string): boolean {
  if (a === b) return true;
  if (temDigito(a) || temDigito(b)) return false;
  const menor = Math.min(a.length, b.length);
  const maior = Math.max(a.length, b.length);
  if (menor >= 4 && menor >= maior * 0.6 && (a.startsWith(b) || b.startsWith(a))) return true;
  const lim = menor >= 8 ? 2 : menor >= 5 ? 1 : 0;
  return lim > 0 && maior - menor <= lim && distancia(a, b) <= lim;
}

/** Um nome pronto para comparar: as palavras e se ele parece cortado no fim (o Senior corta a descricao da linha em 70 caracteres). */
type Nome = { palavras: string[]; cortado: boolean };
const LIMITE_CORTE = 64;
const nomeDe = (texto: string): Nome => ({ palavras: palavrasDe(texto), cortado: texto.trim().length >= LIMITE_CORTE });

/** A ultima palavra de um nome cortado vale como o COMECO da palavra inteira do outro nome (REVEGETA/REVEGETACAO, D/DADO). */
const comecoDe = (parte: string, inteira: string) => !temDigito(parte) && !temDigito(inteira) && inteira.startsWith(parte);

/**
 * Cada palavra de `x` acha uma palavra propria (uma para uma) em `y`? Primeiro as exatas, depois as aproximadas. `sobraY` sao as palavras de `y`
 * que ficaram sem par (o que o outro nome tem a mais).
 */
function casarPalavras(x: Nome, y: Nome): { cobre: boolean; sobraY: string[] } {
  const usada = new Array<boolean>(y.palavras.length).fill(false);
  const pendentes: number[] = [];
  x.palavras.forEach((w, i) => {
    const k = y.palavras.findIndex((v, j) => !usada[j] && v === w);
    if (k >= 0) usada[k] = true;
    else pendentes.push(i);
  });
  let cobre = true;
  for (const i of pendentes) {
    const w = x.palavras[i];
    const k = y.palavras.findIndex((v, j) => {
      if (usada[j]) return false;
      if (palavraIgual(w, v)) return true;
      if (x.cortado && i === x.palavras.length - 1 && comecoDe(w, v)) return true;
      return y.cortado && j === y.palavras.length - 1 && comecoDe(v, w);
    });
    if (k < 0) {
      cobre = false;
      break;
    }
    usada[k] = true;
  }
  return { cobre, sobraY: y.palavras.filter((_, j) => !usada[j]) };
}

/** Chave do nome sem ordem: as palavras, ordenadas. Dois nomes com a mesma chave sao "iguais". */
const chaveDe = (palavras: ReadonlyArray<string>) => [...palavras].sort().join(" ");

/** Um nome com poucas palavras so' serve de base para "contido" se for distintivo: 2 ou mais palavras, ou uma palavra longa e sem numero. */
const distintivo = (palavras: ReadonlyArray<string>) => palavras.length >= 2 || (palavras.length === 1 && palavras[0].length >= 8 && !temDigito(palavras[0]));

function empilhar<K, V>(mapa: Map<K, V[]>, chave: K, valor: V) {
  const lista = mapa.get(chave);
  if (lista) lista.push(valor);
  else mapa.set(chave, [valor]);
}

// ---------------------------------------------------------------- casamento

type P = { item: ItemPrevisto; nome: Nome };
type S = { linha: LinhaMedida; nome: Nome };

/** Casa os itens do P0 com as linhas do Senior pelo nome. Ver as etapas no cabecalho do arquivo. Nao altera os argumentos. */
export function casarReceita(itens: ReadonlyArray<ItemPrevisto>, linhas: ReadonlyArray<LinhaMedida>): CasamentoReceita {
  const todosP: P[] = itens.map((item) => ({ item, nome: nomeDe(item.nome) }));
  let livresP: P[] = todosP.slice();
  let livresS: S[] = linhas.map((linha) => ({ linha, nome: nomeDe(linha.descricao) }));
  const pares: ParCasado[] = [];

  const fechar = (ps: P[], ss: S[], certeza: Certeza) => {
    pares.push({ itens: ps.map((p) => p.item), linhas: ss.map((s) => s.linha), certeza });
    livresP = livresP.filter((p) => !ps.includes(p));
    livresS = livresS.filter((s) => !ss.includes(s));
  };

  // 1) igual: mesmo nome. Varias linhas com o mesmo nome, de um lado e do outro, formam um grupo e sao comparadas pelo total.
  const porChaveP = new Map<string, P[]>();
  for (const p of livresP) if (p.nome.palavras.length > 0) empilhar(porChaveP, chaveDe(p.nome.palavras), p);
  const porChaveS = new Map<string, S[]>();
  for (const s of livresS) if (s.nome.palavras.length > 0) empilhar(porChaveS, chaveDe(s.nome.palavras), s);
  for (const [chave, ps] of porChaveP) {
    const ss = porChaveS.get(chave);
    if (ss) fechar(ps, ss, "igual");
  }

  // 2) e 3): so' fecha o par quando cada lado tem exatamente UM candidato (o outro). Dois candidatos = ambiguo = nenhum.
  const emParesUnicos = (relacao: (p: P, s: S) => boolean, certeza: Certeza) => {
    const candP = new Map<P, S[]>();
    const candS = new Map<S, P[]>();
    for (const p of livresP)
      for (const s of livresS)
        if (relacao(p, s)) {
          empilhar(candP, p, s);
          empilhar(candS, s, p);
        }
    const novos: Array<[P, S]> = [];
    for (const [p, ss] of candP) if (ss.length === 1 && candS.get(ss[0])!.length === 1) novos.push([p, ss[0]]);
    for (const [p, s] of novos) fechar([p], [s], certeza);
  };

  // 2) parecido: so' a separacao das palavras muda ("FloraEquipe 1" x "Flora Equipe 1") ...
  emParesUnicos((p, s) => {
    const colado = p.nome.palavras.join("");
    return colado.length >= 6 && colado === s.nome.palavras.join("");
  }, "parecido");
  //    ... ou o mesmo numero de palavras, todas batendo (com tolerancia a erro de digitacao e a nome cortado)
  emParesUnicos((p, s) => p.nome.palavras.length > 0 && p.nome.palavras.length === s.nome.palavras.length && casarPalavras(p.nome, s.nome).cobre, "parecido");

  // 3) contido: o menor nome esta inteiro dentro do maior. Quando o menor e' o item do P0, nenhum outro item MAIS ESPECIFICO do P0 (com par ou sem)
  //    pode caber na linha: ela e' dele, nao do item mais geral.
  const cabeOutroMaisEspecifico = (p: P, s: S) =>
    todosP.some((o) => o !== p && o.nome.palavras.length > p.nome.palavras.length && o.nome.palavras.length <= s.nome.palavras.length && casarPalavras(o.nome, s.nome).cobre);
  emParesUnicos((p, s) => {
    const np = p.nome.palavras.length;
    const ns = s.nome.palavras.length;
    if (np === ns) return false;
    if (np < ns) return distintivo(p.nome.palavras) && casarPalavras(p.nome, s.nome).cobre && !cabeOutroMaisEspecifico(p, s);
    return distintivo(s.nome.palavras) && casarPalavras(s.nome, p.nome).cobre;
  }, "contido");

  // 4) agrupado: cada linha do Senior que sobrou vai para o item MAIS ESPECIFICO do P0 cujo nome cabe nela, se ele for unico e ainda estiver sem par
  const juntar = new Map<P, S[]>();
  for (const s of livresS) {
    let melhores: P[] = [];
    let tamanho = 0;
    for (const p of todosP) {
      const n = p.nome.palavras.length;
      if (n < 2 || n >= s.nome.palavras.length) continue;
      if (!casarPalavras(p.nome, s.nome).cobre) continue;
      if (n > tamanho) {
        melhores = [p];
        tamanho = n;
      } else if (n === tamanho) melhores.push(p);
    }
    if (melhores.length !== 1) continue; // nenhum, ou empate: a linha fica de fora
    const p = melhores[0];
    if (!livresP.includes(p)) continue; // o mais especifico ja' tem par: nao se engorda um par feito
    if (casarPalavras(p.nome, s.nome).sobraY.some(temDigito)) continue; // sobra numero (50, 100, 1 profissional): e' outra linha, nao uma frente
    empilhar(juntar, p, s);
  }
  for (const [p, ss] of juntar) fechar([p], ss, "agrupado");

  return { pares, soP0: livresP.map((p) => p.item), soSenior: livresS.map((s) => s.linha) };
}
// ---------------------------------------------------------------- comparacao linha a linha, mes a mes

export type TipoLinha = "par" | "soP0" | "soSenior";

/** Um mes de uma linha. previsto: null fora do periodo do P0 (ou sem item); realizado: null em mes por vir (ou sem linha no Senior). */
export type CelulaMes = {
  previsto: number | null;
  realizado: number | null;
  /** realizado - previsto, so' em par e em mes FECHADO; positivo = faturou mais do que o P0 previa */
  delta: number | null;
  /** delta / |previsto| */
  pct: number | null;
};
/** Soma dos meses FECHADOS (antes do mes atual) dentro do periodo do P0. `delta` so' quando os dois lados existem. */
export type Fechado = { previsto: number; realizado: number; delta: number | null; pct: number | null };
export type Agregado = { meses: CelulaMes[]; fechado: Fechado | null };

/** Um item do P0 dentro de uma linha comparada: o previsto de cada mes e a soma dos meses fechados. */
export type DetalheP0 = { nome: string; previstoMes: Array<number | null>; previsto: number; fechado: number };
/** Uma linha do Senior dentro de uma linha comparada: o realizado de cada mes e a soma dos meses fechados. */
export type DetalheSenior = { id: string; descricao: string; realizadoMes: Array<number | null>; realizado: number; fechado: number };
export type LinhaComparada = Agregado & {
  /** estavel: nao muda quando o periodo mostrado muda (serve de chave da linha na tela) */
  id: string;
  tipo: TipoLinha;
  nome: string;
  certeza: Certeza | null;
  itensP0: DetalheP0[];
  linhasSenior: DetalheSenior[];
  /** soma do previsto / do realizado nos meses mostrados (todos, nao so' os fechados) */
  previsto: number;
  realizado: number;
};
export type SecaoComparada = Agregado & { tipo: TipoLinha; linhas: LinhaComparada[] };

/**
 * Mes FECHADO para o desvio: antes do mes atual, dentro do periodo do P0 e ja' lido do Senior (`realizadoDesde`). E' a regra que
 * `compararReceitaPorLinha` usa; a tela a usa para somar a conferencia com a receita bruta nos mesmos meses.
 */
export function mesFechado(m: string, ctx: { periodo: { mesIni: string; mesFim: string }; mesAtual: string; realizadoDesde?: string }): boolean {
  return m < ctx.mesAtual && m >= ctx.periodo.mesIni && m <= ctx.periodo.mesFim && (!ctx.realizadoDesde || m >= ctx.realizadoDesde);
}

export type ComparacaoPorLinha = {
  meses: string[];
  /** meses fechados dentro do periodo do P0, entre os mostrados; null enquanto nenhum fechou */
  fechados: { n: number; ate: string } | null;
  /** par, so' no P0 e so' no Senior, nessa ordem, so' as que tem linha */
  secoes: SecaoComparada[];
  /** tudo junto: fecha com o total do P0 e com o total medido */
  total: Agregado;
  resumo: { itens: number; linhas: number; itensCasados: number; linhasCasadas: number; porCerteza: Record<Certeza, number>; soP0: number; soSenior: number };
};

/**
 * Compara, linha a linha e mes a mes, o previsto do P0 com o medido do Senior, pelo casamento de `casarReceita`.
 * Regras de mes (as de compararReceitaMensal): previsto so' dentro do periodo do P0 (mes dentro do periodo sem valor = zero, pausa); realizado ate' o
 * mes atual (mes por vir = vazio); desvio so' em mes FECHADO (antes do mes atual) com previsto e realizado. Linha so' no P0 nao tem realizado
 * (null, nao zero) e linha so' no Senior nao tem previsto: sem os dois lados nao ha' desvio da linha, mas os valores entram nos totais.
 * Linhas sem nenhum valor nos meses mostrados somem da tabela.
 * `realizadoDesde`: primeiro mes que o Senior realmente devolveu (a consulta limita o periodo); os meses antes dele ficam sem realizado (null, nao zero)
 * e fora do desvio, para um mes nao lido nunca virar "faturou zero".
 */
export function compararReceitaPorLinha(args: {
  casamento: CasamentoReceita;
  meses: ReadonlyArray<string>;
  periodo: { mesIni: string; mesFim: string };
  mesAtual: string;
  realizadoDesde?: string;
}): ComparacaoPorLinha {
  const { casamento, meses, periodo, mesAtual, realizadoDesde } = args;
  const dentro = (m: string) => m >= periodo.mesIni && m <= periodo.mesFim;
  const lido = (m: string) => !realizadoDesde || m >= realizadoDesde;
  const fechadosSet = new Set(meses.filter((m) => mesFechado(m, { periodo, mesAtual, realizadoDesde })));
  const vazio = (): Array<number | null> => meses.map(() => null);

  const agregar = (prev: ReadonlyArray<number | null>, real: ReadonlyArray<number | null>, comDesvio: boolean): Agregado => {
    const celulas: CelulaMes[] = meses.map((m, i) => {
      const p = prev[i];
      const r = real[i];
      const delta = comDesvio && p !== null && r !== null && m < mesAtual ? centavos(r - p) : null;
      return { previsto: p, realizado: r, delta, pct: delta !== null && p !== null ? pctDe(delta, p) : null };
    });
    let fp = 0;
    let fr = 0;
    let n = 0;
    meses.forEach((m, i) => {
      if (!fechadosSet.has(m)) return;
      fp += prev[i] ?? 0;
      fr += real[i] ?? 0;
      n++;
    });
    if (n === 0) return { meses: celulas, fechado: null };
    fp = centavos(fp);
    fr = centavos(fr);
    const delta = comDesvio ? centavos(fr - fp) : null;
    return { meses: celulas, fechado: { previsto: fp, realizado: fr, delta, pct: delta !== null ? pctDe(delta, fp) : null } };
  };
  const somaSeries = (series: ReadonlyArray<ReadonlyArray<number | null>>): Array<number | null> =>
    meses.map((_, i) => {
      let tem = false;
      let s = 0;
      for (const x of series) {
        const v = x[i];
        if (v !== null) {
          tem = true;
          s += v;
        }
      }
      return tem ? centavos(s) : null;
    });
  const seriePrevisto = (itens: ReadonlyArray<ItemPrevisto>): Array<number | null> => meses.map((m) => (dentro(m) ? centavos(soma(itens.map((i) => i.porMes[m] ?? 0))) : null));
  const serieRealizado = (linhas: ReadonlyArray<LinhaMedida>): Array<number | null> =>
    meses.map((m) => (m <= mesAtual && lido(m) ? centavos(soma(linhas.map((l) => l.porMes[m] ?? 0))) : null));
  const total = (xs: ReadonlyArray<number | null>) => centavos(soma(xs.map((x) => x ?? 0)));
  const totalFechados = (xs: ReadonlyArray<number | null>) => centavos(soma(meses.map((m, i) => (fechadosSet.has(m) ? xs[i] ?? 0 : 0))));

  const montar = (tipo: TipoLinha, itens: ItemPrevisto[], linhas: LinhaMedida[], certeza: Certeza | null): LinhaComparada => {
    const prev = itens.length > 0 ? seriePrevisto(itens) : vazio();
    const real = linhas.length > 0 ? serieRealizado(linhas) : vazio();
    return {
      id: `${tipo}:${itens.map((i) => i.nome).join("+")}:${linhas.map((l) => l.id).join("+")}`,
      tipo,
      nome: itens.length > 0 ? itens[0].nome : linhas[0].descricao,
      certeza,
      itensP0: itens.map((i) => {
        const pm = seriePrevisto([i]);
        return { nome: i.nome, previstoMes: pm, previsto: total(pm), fechado: totalFechados(pm) };
      }),
      linhasSenior: linhas.map((l) => {
        const rm = serieRealizado([l]);
        return { id: l.id, descricao: l.descricao, realizadoMes: rm, realizado: total(rm), fechado: totalFechados(rm) };
      }),
      previsto: total(prev),
      realizado: total(real),
      ...agregar(prev, real, tipo === "par"),
    };
  };

  const todas: LinhaComparada[] = [
    ...casamento.pares.map((p) => montar("par", p.itens, p.linhas, p.certeza)),
    ...casamento.soP0.map((i) => montar("soP0", [i], [], null)),
    ...casamento.soSenior.map((l) => montar("soSenior", [], [l], null)),
  ].filter((l) => !l.meses.every((c) => (c.previsto ?? 0) === 0 && (c.realizado ?? 0) === 0));

  const peso = (l: LinhaComparada) => Math.max(Math.abs(l.previsto), Math.abs(l.realizado));
  const ordem = (a: LinhaComparada, b: LinhaComparada) => peso(b) - peso(a) || a.nome.localeCompare(b.nome, "pt-BR");
  const secoes: SecaoComparada[] = (["par", "soP0", "soSenior"] as const)
    .map((tipo) => {
      const linhas = todas.filter((l) => l.tipo === tipo).sort(ordem);
      const agr = agregar(
        somaSeries(linhas.map((l) => l.meses.map((c) => c.previsto))),
        somaSeries(linhas.map((l) => l.meses.map((c) => c.realizado))),
        tipo === "par"
      );
      return { tipo, linhas, ...agr };
    })
    .filter((s) => s.linhas.length > 0);

  const porCerteza: Record<Certeza, number> = { igual: 0, parecido: 0, contido: 0, agrupado: 0 };
  for (const p of casamento.pares) porCerteza[p.certeza]++;
  const fechadosMostrados = meses.filter((m) => fechadosSet.has(m));
  return {
    meses: [...meses],
    fechados: fechadosMostrados.length > 0 ? { n: fechadosMostrados.length, ate: fechadosMostrados[fechadosMostrados.length - 1] } : null,
    secoes,
    total: agregar(somaSeries(todas.map((l) => l.meses.map((c) => c.previsto))), somaSeries(todas.map((l) => l.meses.map((c) => c.realizado))), true),
    resumo: {
      itens: casamento.pares.reduce((s, p) => s + p.itens.length, 0) + casamento.soP0.length,
      linhas: casamento.pares.reduce((s, p) => s + p.linhas.length, 0) + casamento.soSenior.length,
      itensCasados: casamento.pares.reduce((s, p) => s + p.itens.length, 0),
      linhasCasadas: casamento.pares.reduce((s, p) => s + p.linhas.length, 0),
      porCerteza,
      soP0: casamento.soP0.length,
      soSenior: casamento.soSenior.length,
    },
  };
}
