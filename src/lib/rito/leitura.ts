// Rito de Gestao: a "leitura executiva" do mes (PURA). As perguntas que a diretoria costuma fazer diante dos numeros (como foi o mes? por que mudou? o que encareceu? quem sustenta o resultado?
// algum contrato preocupa? o ADM esta pesando?), cada uma respondida com os numeros que a tela ja tem. Nada e' opinado nem arbitrado: so' o que os numeros dizem, com a origem a um clique
// (a gaveta "de onde vem este numero"). Nao ha limite escolhido a dedo: onde a conta pede um corte, ele e' o da curva ABC (80%) ou o proprio sinal do resultado.

import { margemDe } from "../resultado/calculo";
import { mesLongo, moedaCompacta, percentual } from "../custos/formato";
import { pareto, variacaoPct, type ContratoDoRito, type ItemPareto, type ResumoDaMargem, type ResumoDoNumero } from "./calculos";
import { altasEQuedas, mesAnteriorDe, porImpacto, type Explicacao, type ItemDeVariacao, type MetricaId } from "./variacao";

/** Uma linha da conta que sustenta uma resposta (um contrato, ou um grupo de contratos). */
export type LinhaDaConta = {
  id: string;
  rotulo: string;
  sub: string | null;
  /** So' o contrato abre a gaveta dele; a linha de grupo nao. */
  codccu: string | null;
  resultado: number;
  /** Faturamento do mesmo periodo (receita liquida ou bruta, a da tela): a base da margem. */
  faturamento: number;
  margem: number | null;
  /** Curva ABC: a parte deste item no resultado positivo e quanto ja foi somado ate ele; null fora da curva. */
  parte: number | null;
  acumulada: number | null;
  destaque?: "subtotal";
};

/** A conta por tras de uma resposta: os contratos que a frase cita (e os que ela nao cita), somando ao numero da frase e ao do cartao. */
export type ContaDaLeitura = {
  titulo: string;
  /** Com as colunas da curva ABC (parte do resultado positivo e acumulada). */
  abc: boolean;
  linhas: LinhaDaConta[];
  total: { rotulo: string; resultado: number; faturamento: number; margem: number | null; parte: number | null };
  /** O que esta conta tem que fechar ao centavo: o resultado operacional acumulado do cartao. */
  fecha: { partes: ReadonlyArray<{ rotulo: string; valor: number }>; esperado: number; obtido: number; confere: boolean } | null;
  nota: string | null;
};

export type Leitura = {
  id: "mes" | "variacao" | "custo" | "sustenta" | "preocupa" | "adm";
  pergunta: string;
  resposta: string;
  /** "atencao" so' quando os numeros apontam algo negativo (contrato com resultado negativo); o resto e' neutro. */
  tom: "neutro" | "atencao";
  /** Onde ver de onde vem: a gaveta de um numero (mes ou acumulado) ou a aba Por contrato. */
  destino: { tipo: "gaveta"; metrica: MetricaId; acumulado: boolean } | { tipo: "aba"; aba: "contratos" } | null;
  rotuloDoDestino: string | null;
  /** A conta que a frase resume, aberta na propria resposta (contratos, resultado, faturamento e margem de cada um). */
  conta?: ContaDaLeitura | null;
};

export type EntradaDaLeitura = {
  /** Mes de referencia (aaaa-mm). */
  mesChave: string;
  /** O mes de referencia e' o mes em andamento: os custos dele ainda nao estao completos. */
  emAndamento: boolean;
  /** Quem le nao tem acesso ao custo de pessoal: os numeros estao sem a folha. */
  semPessoal: boolean;
  /** A folha ainda nao foi carregada no mes de referencia: o pessoal dele esta zerado e o resultado aparece acima do real. */
  semFolhaNoMes: boolean;
  /** Visao da empresa (com custo ADM e lucro); false = area ou cliente (so' faturamento, resultado operacional e margem). */
  empresa: boolean;
  /** O recorte em uma expressao pronta para a frase ("da área Engenharia", "do cliente X"); null na empresa. */
  recorte: string | null;
  fat: ResumoDoNumero;
  ro: ResumoDoNumero;
  adm: ResumoDoNumero | null;
  lucro: ResumoDoNumero | null;
  margem: ResumoDaMargem;
  /** Os contratos do escopo, com o resultado acumulado de janeiro ate o mes de referencia. */
  contratos: ReadonlyArray<ContratoDoRito>;
  /** As explicacoes do mes contra o mes anterior; null onde nao existem (sem mes anterior, sem os centros). */
  variacao: { ro: Explicacao | null; lucro: Explicacao | null; custo: Explicacao | null };
  /** "contrato", "núcleo" ou "centro": como chamar os centros da lista de custo. */
  rotuloCentro: string;
};

const MENOS = "\u2212";
/** Valor compacto que nao quebra no meio da frase ("R$ 378 mil" numa linha so') e com o sinal de menos de verdade (o hifen deixa o sinal sozinho no fim da linha). */
const dinheiro = (v: number): string => moedaCompacta(v).replace(/^-/, MENOS).replace(/ /g, "\u00A0");
const pct = (v: number, casas = 0): string => percentual(v, casas).replace(/^-/, MENOS);
const sinal = (v: number): string => `${v > 0 ? "+" : ""}${dinheiro(v)}`;
const semParenteses = (rotulo: string): string => rotulo.replace(/^\(−\)\s*/, "").replace(/\s*\([^)]*\)\s*$/, "");
const minusculo = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

/** "R$ 45 mil acima dela (+3,2%)" / "em linha com ela". */
function contraAMedia(atual: number, media: number): string {
  const d = atual - media;
  if (Math.abs(d) < 0.5) return "em linha com ela";
  const p = variacaoPct(atual, media);
  return `${dinheiro(Math.abs(d))} ${d > 0 ? "acima" : "abaixo"} dela${p === null ? "" : ` (${p > 0 ? "+" : ""}${pct(p, 1)})`}`;
}

const nomeDoItem = (i: ItemDeVariacao): string => i.rotulo;

const somaEmCentavos = (xs: ReadonlyArray<number>): number => xs.reduce((s, v) => s + Math.round(v * 100), 0) / 100;

/**
 * A conta de "Quem sustenta o resultado?": os contratos da faixa A (os que a frase cita), os demais com resultado positivo e o total; e a prova de que os positivos e os negativos
 * juntos dao o resultado operacional acumulado do cartao.
 */
export function contaDeQuemSustenta(contratos: ReadonlyArray<ContratoDoRito>, faixas: ReadonlyArray<ItemPareto>, resultadoAcumulado: number, abrev: string): ContaDaLeitura | null {
  const positivos = faixas.filter((f) => f.valor > 0);
  if (positivos.length === 0) return null;
  const porCodigo = new Map(contratos.map((c) => [c.codccu, c] as const));
  const linhaDe = (f: ItemPareto): LinhaDaConta => {
    const c = porCodigo.get(f.chave);
    return { id: f.chave, rotulo: c?.nome ?? f.chave, sub: c?.cliente ?? null, codccu: f.chave, resultado: Math.round(f.valor * 100) / 100, faturamento: Math.round((c?.baseAcumulada ?? 0) * 100) / 100, margem: c?.margem ?? null, parte: f.participacao, acumulada: f.acumulada };
  };
  const grupo = (id: string, rotulo: string, itens: ReadonlyArray<ItemPareto>, destaque?: "subtotal"): LinhaDaConta => {
    const resultado = somaEmCentavos(itens.map((f) => f.valor));
    const faturamento = somaEmCentavos(itens.map((f) => porCodigo.get(f.chave)?.baseAcumulada ?? 0));
    return { id, rotulo, sub: null, codccu: null, resultado, faturamento, margem: margemDe(resultado, faturamento), parte: itens.reduce((s, f) => s + f.participacao, 0), acumulada: itens.length > 0 ? itens[itens.length - 1].acumulada : null, ...(destaque ? { destaque } : {}) };
  };
  const a = positivos.filter((f) => f.faixa === "A");
  const demais = positivos.filter((f) => f.faixa !== "A");
  const linhas: LinhaDaConta[] = a.map(linhaDe);
  if (demais.length > 0) {
    linhas.push(grupo("faixa-a", `Faixa A: ${a.length} ${a.length === 1 ? "contrato" : "contratos"}`, a, "subtotal"));
    linhas.push(...demais.map(linhaDe));
  }
  const totalPositivo = grupo("total", "Resultado positivo acumulado", positivos);
  const negativos = contratos.filter((c) => c.acumulado < 0);
  const somaNegativos = somaEmCentavos(negativos.map((c) => c.acumulado));
  const obtido = Math.round((totalPositivo.resultado + somaNegativos) * 100) / 100;
  return {
    titulo: `Contratos com resultado positivo no acumulado até ${abrev}`,
    abc: true,
    linhas,
    total: { rotulo: "Resultado positivo acumulado", resultado: totalPositivo.resultado, faturamento: totalPositivo.faturamento, margem: totalPositivo.margem, parte: totalPositivo.parte },
    fecha: { partes: negativos.length > 0 ? [{ rotulo: "Contratos positivos", valor: totalPositivo.resultado }, { rotulo: "Contratos negativos", valor: somaNegativos }] : [{ rotulo: "Contratos positivos", valor: totalPositivo.resultado }], esperado: Math.round(resultadoAcumulado * 100) / 100, obtido, confere: Math.abs(obtido - resultadoAcumulado) < 0.015 },
    nota: `Faixa A: os contratos que, do maior para o menor resultado, somam até 80% do resultado positivo (curva ABC; o contrato que cruza os 80% ainda entra). ${negativos.length > 0 ? `${negativos.length} ${negativos.length === 1 ? "contrato tem" : "contratos têm"} resultado negativo e ${negativos.length === 1 ? "soma" : "somam"} ${dinheiro(somaNegativos)}; positivos e negativos juntos são o resultado operacional acumulado do cartão.` : "Nenhum contrato tem resultado negativo: os positivos são o resultado operacional acumulado do cartão."}`,
  };
}

/** A conta de "Algum contrato preocupa?": todos os contratos com resultado negativo no acumulado (a frase cita os 3 piores), do pior para o menos pior. */
export function contaDeQuemPreocupa(contratos: ReadonlyArray<ContratoDoRito>, resultadoAcumulado: number, abrev: string): ContaDaLeitura | null {
  const negativos = contratos.filter((c) => c.acumulado < 0).sort((x, y) => x.acumulado - y.acumulado || x.nome.localeCompare(y.nome, "pt-BR"));
  if (negativos.length === 0) return null;
  const resultado = somaEmCentavos(negativos.map((c) => c.acumulado));
  const faturamento = somaEmCentavos(negativos.map((c) => c.baseAcumulada));
  const somaPositivos = somaEmCentavos(contratos.filter((c) => c.acumulado > 0).map((c) => c.acumulado));
  const obtido = Math.round((resultado + somaPositivos) * 100) / 100;
  return {
    titulo: `Contratos com resultado negativo no acumulado até ${abrev}`,
    abc: false,
    linhas: negativos.map((c) => ({ id: c.codccu, rotulo: c.nome, sub: c.cliente, codccu: c.codccu, resultado: Math.round(c.acumulado * 100) / 100, faturamento: Math.round(c.baseAcumulada * 100) / 100, margem: c.margem, parte: null, acumulada: null })),
    total: { rotulo: "Soma dos contratos com resultado negativo", resultado, faturamento, margem: margemDe(resultado, faturamento), parte: null },
    fecha: { partes: [{ rotulo: "Contratos negativos", valor: resultado }, { rotulo: "Contratos positivos", valor: somaPositivos }], esperado: Math.round(resultadoAcumulado * 100) / 100, obtido, confere: Math.abs(obtido - resultadoAcumulado) < 0.015 },
    nota: negativos.length > 3 ? `A frase cita os três de menor resultado; a tabela lista os ${negativos.length}.` : null,
  };
}

/** Lista de itens em frase: "A (+R$ 1 mil), B (-R$ 2 mil) e C (+R$ 3 mil)". */
function enumerar(itens: ReadonlyArray<ItemDeVariacao>, texto: (i: ItemDeVariacao) => string): string {
  const partes = itens.map(texto);
  if (partes.length <= 1) return partes.join("");
  return `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}`;
}

export function lerOMes(e: EntradaDaLeitura): Leitura[] {
  const saida: Leitura[] = [];
  const mes = mesLongo(e.mesChave);
  const anterior = mesAnteriorDe(e.mesChave);
  const mesAnterior = anterior ? mesLongo(anterior) : null;
  const abrev = mes.split(" de ")[0];
  const nota = e.emAndamento ? " Este é o mês em andamento: os custos ainda estão sendo lançados." : "";
  // O que muda o sentido do numero precisa estar escrito junto dele: sem a folha o resultado fica acima do real
  const avisoDaFolha = e.semPessoal ? " Estes números estão sem o custo de pessoal (sem acesso a ele)." : e.semFolhaNoMes ? " A folha deste mês ainda não foi carregada: o resultado aparece acima do real." : "";

  // 1. Como foi o mes?
  {
    const principal = e.empresa && e.lucro ? e.lucro : e.ro;
    const partes: string[] = e.empresa && e.lucro
      ? [`O lucro foi ${dinheiro(e.lucro.mes)} e o resultado operacional ${dinheiro(e.ro.mes)}`]
      : [`O resultado operacional${e.recorte ? ` ${e.recorte}` : ""} foi ${dinheiro(e.ro.mes)}`];
    partes[0] += e.margem.mes !== null ? `, com margem operacional de ${pct(e.margem.mes, 1)}.` : ".";
    // so' compara com a media quando ela tem mais de um mes (no primeiro mes do ano a media e' o proprio mes: "em linha com ela" nao diz nada)
    if (principal.media !== null && principal.mesAnterior !== null) partes.push(`Contra a média mensal do ano até ${abrev}, ${e.empresa && e.lucro ? "o lucro" : "o resultado"} ficou ${contraAMedia(principal.mes, principal.media)}.`);
    saida.push({ id: "mes", pergunta: `Como foi ${mes}?`, resposta: partes.join(" ") + nota + avisoDaFolha, tom: "neutro", destino: { tipo: "gaveta", metrica: e.empresa && e.lucro ? "lucro" : "ro", acumulado: false }, rotuloDoDestino: "Ver de onde vem" });
  }

  // 2. Por que mudou? (o efeito de cada parte no lucro, ou no resultado operacional fora da visao da empresa)
  {
    const expl = e.empresa ? e.variacao.lucro : e.variacao.ro;
    const natureza = expl?.dimensoes.find((d) => d.id === "natureza");
    if (expl && natureza && expl.delta !== null && mesAnterior) {
      const nome = e.empresa ? "lucro" : `resultado operacional${e.recorte ? ` ${e.recorte}` : ""}`;
      const todos = porImpacto(natureza.lista.itens).filter((i) => i.delta !== null && Math.abs(i.delta) >= 0.005);
      const parado = Math.abs(expl.delta) < 0.005;
      const resposta = parado
        ? `O ${nome} ficou igual ao de ${mesAnterior}.`
        : `De ${mesAnterior} para ${mes}, o ${nome} ${expl.delta > 0 ? "subiu" : "caiu"} ${dinheiro(Math.abs(expl.delta))}${expl.pct === null ? "" : ` (${pct(Math.abs(expl.pct), 1)})`}. Efeito de cada parte sobre o ${e.empresa ? "lucro" : "resultado"}: ${enumerar(todos, (i) => `${minusculo(semParenteses(nomeDoItem(i)))} ${sinal(i.delta as number)}`)}.`;
      saida.push({ id: "variacao", pergunta: `Por que o ${nome} mudou?`, resposta, tom: "neutro", destino: { tipo: "gaveta", metrica: e.empresa ? "lucro" : "ro", acumulado: false }, rotuloDoDestino: "Ver o que mudou" });
    }
  }

  // 3. O que mais encareceu?
  {
    const expl = e.variacao.custo;
    const contas = expl?.dimensoes.find((d) => d.id === "conta");
    const centros = expl?.dimensoes.find((d) => d.id === "centro");
    if (expl && contas && centros && expl.delta !== null && mesAnterior) {
      const c = altasEQuedas(contas.lista.itens);
      const k = altasEQuedas(centros.lista.itens);
      const subiu = expl.delta > 0;
      const cabeca = Math.abs(expl.delta) < 0.005
        ? `O custo total ficou igual ao de ${mesAnterior}.`
        : `O custo total ${subiu ? "subiu" : "caiu"} ${dinheiro(Math.abs(expl.delta))}${expl.pct === null ? "" : ` (${pct(Math.abs(expl.pct), 1)})`} de ${mesAnterior} para ${mes}.`;
      const partes = [cabeca];
      const conta = c.altas[0];
      const centro = k.altas[0];
      if (conta) partes.push(`A conta que mais subiu foi ${conta.rotulo} (${sinal(conta.delta as number)}, de ${dinheiro(conta.base ?? 0)} para ${dinheiro(conta.atual)}).`);
      else partes.push("Nenhuma conta subiu.");
      if (centro) partes.push(`O ${e.rotuloCentro} que mais subiu foi ${centro.rotulo} (${sinal(centro.delta as number)}).`);
      if (!subiu && c.quedas[0]) partes.push(`A maior queda foi em ${c.quedas[0].rotulo} (${sinal(c.quedas[0].delta as number)}).`);
      saida.push({ id: "custo", pergunta: "O que mais encareceu?", resposta: partes.join(" ") + nota, tom: "neutro", destino: { tipo: "gaveta", metrica: "custo", acumulado: false }, rotuloDoDestino: "Ver contas e contratos" });
    }
  }

  // 4. Quem sustenta o resultado? (curva ABC dos contratos pelo resultado acumulado: a faixa A e' o que soma ate 80% do resultado positivo)
  if (e.contratos.length > 0) {
    const faixas = pareto(e.contratos.map((c) => ({ chave: c.codccu, valor: c.acumulado })));
    const positivos = faixas.filter((f) => f.valor > 0);
    const nomes = new Map(e.contratos.map((c) => [c.codccu, c.nome] as const));
    if (positivos.length === 0) {
      saida.push({ id: "sustenta", pergunta: "Quem sustenta o resultado?", resposta: `Nenhum contrato tem resultado positivo no acumulado até ${abrev}.`, tom: "neutro", destino: { tipo: "aba", aba: "contratos" }, rotuloDoDestino: "Ver os contratos" });
    } else if (positivos.length === 1) {
      saida.push({ id: "sustenta", pergunta: "Quem sustenta o resultado?", resposta: `O único contrato com resultado positivo no acumulado até ${abrev} é ${nomes.get(positivos[0].chave) ?? positivos[0].chave} (${dinheiro(positivos[0].valor)}).`, tom: "neutro", destino: { tipo: "aba", aba: "contratos" }, rotuloDoDestino: "Ver os contratos", conta: contaDeQuemSustenta(e.contratos, faixas, e.ro.acumulado, abrev) });
    } else {
      const a = positivos.filter((f) => f.faixa === "A");
      const parte = a.reduce((s, f) => s + f.participacao, 0);
      const maiores = a.slice(0, 3).map((f) => `${nomes.get(f.chave) ?? f.chave} (${dinheiro(f.valor)})`);
      saida.push({
        id: "sustenta", pergunta: "Quem sustenta o resultado?",
        resposta: `${a.length === 1 ? "1 contrato responde" : `${a.length} contratos respondem`} por ${pct(parte, 0)} do resultado positivo acumulado até ${abrev} (são ${positivos.length} contratos com resultado positivo): ${maiores.join(", ")}${a.length > 3 ? " e outros" : ""}.`,
        tom: "neutro", destino: { tipo: "aba", aba: "contratos" }, rotuloDoDestino: "Ver os contratos",
        conta: contaDeQuemSustenta(e.contratos, faixas, e.ro.acumulado, abrev),
      });
    }

    // 5. Algum contrato preocupa? (resultado negativo no acumulado)
    const negativos = e.contratos.filter((c) => c.acumulado < 0).sort((x, y) => x.acumulado - y.acumulado);
    if (negativos.length === 0) {
      saida.push({ id: "preocupa", pergunta: "Algum contrato preocupa?", resposta: `Nenhum contrato fecha o acumulado até ${abrev} com resultado negativo.`, tom: "neutro", destino: { tipo: "aba", aba: "contratos" }, rotuloDoDestino: "Ver os contratos" });
    } else {
      const soma = Math.round(negativos.reduce((s, c) => s + c.acumulado, 0) * 100) / 100;
      saida.push({
        id: "preocupa", pergunta: "Algum contrato preocupa?",
        resposta: `${negativos.length} ${negativos.length === 1 ? "contrato fecha" : "contratos fecham"} o acumulado até ${abrev} com resultado negativo, somando ${dinheiro(soma)}: ${negativos.slice(0, 3).map((c) => `${c.nome} (${dinheiro(c.acumulado)}${c.margem === null ? "" : `, margem ${pct(c.margem, 1)}`})`).join("; ")}${negativos.length > 3 ? " e outros" : ""}.`,
        tom: "atencao", destino: { tipo: "aba", aba: "contratos" }, rotuloDoDestino: "Ver os contratos",
        conta: contaDeQuemPreocupa(e.contratos, e.ro.acumulado, abrev),
      });
    }
  }

  // 6. O ADM esta pesando? (so' na visao da empresa)
  if (e.empresa && e.adm) {
    const noMes = margemDe(e.adm.mes, e.fat.mes);
    const noAno = margemDe(e.adm.acumulado, e.fat.acumulado);
    if (noMes !== null || noAno !== null) {
      const partes = [`O custo ADM foi ${dinheiro(e.adm.mes)} em ${mes}`];
      if (noMes !== null) partes[0] += `, ${pct(noMes, 1)} do faturamento do mês`;
      partes[0] += ".";
      if (noAno !== null) partes.push(`No ano até ${abrev}, ele equivale a ${pct(noAno, 1)} do faturamento.`);
      saida.push({ id: "adm", pergunta: "O custo ADM está pesando?", resposta: partes.join(" ") + nota, tom: "neutro", destino: { tipo: "gaveta", metrica: "adm", acumulado: false }, rotuloDoDestino: "Ver de onde vem" });
    }
  }
  return saida;
}
