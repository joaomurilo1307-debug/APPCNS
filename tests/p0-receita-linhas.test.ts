import { test } from "node:test";
import assert from "node:assert/strict";
import {
  casarReceita,
  compararReceitaPorLinha,
  itensDoP0,
  linhasMedidasDaResposta,
  mesFechado,
  normalizar,
  palavraIgual,
  palavrasDe,
  type CasamentoReceita,
  type ItemPrevisto,
  type LinhaMedida,
  type ParCasado,
} from "../src/lib/p0/casarReceita";
import type { ContaDoContrato } from "../src/lib/custos/agregacao";

// ---------------------------------------------------------------- apoio
const item = (nome: string, porMes: Record<string, number> = {}): ItemPrevisto => ({ nome, porMes });
const linha = (id: number, descricao: string, porMes: Record<string, number> = {}): LinhaMedida => ({ id: String(id), descricao, porMes });
const itens = (...nomes: string[]) => nomes.map((n) => item(n));
const linhas = (...pares: Array<[number, string]>) => pares.map(([id, d]) => linha(id, d));

const ids = (xs: ReadonlyArray<LinhaMedida>) => xs.map((l) => Number(l.id)).sort((a, b) => a - b);
const nomesDe = (xs: ReadonlyArray<ItemPrevisto>) => xs.map((i) => i.nome).sort();
/** O par em que esta o item de nome `nome`. */
const parDe = (c: CasamentoReceita, nome: string): ParCasado | undefined => c.pares.find((p) => p.itens.some((i) => i.nome === nome));
const idsDe = (c: CasamentoReceita, nome: string): number[] | null => {
  const p = parDe(c, nome);
  return p ? ids(p.linhas) : null;
};
/** O resultado sem depender da ordem em que os itens e as linhas chegaram. */
const canonico = (c: CasamentoReceita) => ({
  pares: c.pares.map((p) => `${p.certeza} | ${nomesDe(p.itens).join(" + ")} | ${ids(p.linhas).join(",")}`).sort(),
  soP0: nomesDe(c.soP0),
  soSenior: ids(c.soSenior),
});
const congelar = <T>(x: T): T => {
  if (x !== null && typeof x === "object") {
    Object.freeze(x);
    for (const v of Object.values(x as Record<string, unknown>)) congelar(v);
  }
  return x;
};

// ---------------------------------------------------------------- nomes

test("normalizar e palavrasDe: sem acento nem caixa, sem artigo, no singular; numero e letra solta ficam", () => {
  assert.equal(normalizar("Análises físicas e químicas do substrato"), "ANALISES FISICAS E QUIMICAS DO SUBSTRATO");
  assert.equal(normalizar("Aluguel/hospedagem p/ execução (campo) - 50%"), "ALUGUEL HOSPEDAGEM P EXECUCAO CAMPO 50");
  assert.deepEqual(palavrasDe("Horas extras Biólogo 100%"), ["HORA", "EXTRA", "BIOLOGO", "100"]);
  assert.deepEqual(palavrasDe("Hora extra 50% Biólogo"), ["HORA", "EXTRA", "50", "BIOLOGO"]);
  assert.deepEqual(palavrasDe("Médico (a) Veterinário Equipe 1"), ["MEDICO", "A", "VETERINARIO", "EQUIPE", "1"]); // "a" fica: frente A e frente B nao podem virar o mesmo nome
  assert.deepEqual(palavrasDe("Despesas Reembolsáveis"), ["DESPESA", "REEMBOLSAVEI"]);
  assert.deepEqual(palavrasDe("   "), []);
});

test("palavraIgual: erro de digitacao e palavra cortada casam; numero, equipe, junior x senior, fauna x flora nao", () => {
  assert.ok(palavraIgual("BIOLOGO", "BIOLOGO"));
  assert.ok(palavraIgual("HOSPEDAGEM", "HOSPEDAGRM")); // 1 letra trocada (8 letras ou mais: ate 2)
  assert.ok(palavraIgual("PETRECHO", "PETRCHO")); // 1 letra a menos
  assert.ok(palavraIgual("PLATO", "PLAT")); // cortada pelo Senior
  assert.ok(palavraIgual("COORDENADOR", "COORDENA"));
  assert.ok(palavraIgual("50", "50"));
  assert.ok(!palavraIgual("50", "100"));
  assert.ok(!palavraIgual("1", "2"));
  assert.ok(!palavraIgual("JUNIOR", "SENIOR")); // 2 letras de diferenca em palavra de 6
  assert.ok(!palavraIgual("TERRESTRE", "VOADORE"));
  assert.ok(!palavraIgual("FAUNA", "FLORA"));
  assert.ok(!palavraIgual("HOEA", "HORA")); // ate 4 letras: so' exatas
  assert.ok(!palavraIgual("D", "DADO")); // letra solta so' vale como comeco em nome que parece cortado (ver abaixo)
  assert.ok(!palavraIgual("PLAT", "PLATAFORMA")); // comeco curto demais perto da palavra inteira
});

// ---------------------------------------------------------------- casamento

test("igual: mesmo nome com caixa, acento, pontuacao, artigo e plural diferentes", () => {
  const c = casarReceita(
    itens("Despesas Reembolsáveis", "Horas extras Biólogo 100%", "Horas extras Biólogo 50%", "Analista Fauna Equipe 1", "Analista Fauna Equipe 2", "Analista em Mamíferos terrestres - coleta de dados em campo", "Analista em Mamíferos voadores - coleta de dados em campo", "Analista ambiental Junior", "Analista ambiental Pleno"),
    linhas(
      [10, "DESPESAS REEMBOLSÁVEIS"],
      [9, "HORAS EXTRAS BIÓLOGO 50%"],
      [8, "HORAS EXTRAS BIÓLOGO 100%"],
      [22, "ANALISTA FAUNA EQUIPE 2 "],
      [21, "ANALISTA FAUNA EQUIPE 1"],
      [14, "ANALISTA EM MAMÍFEROS VOADORES - COLETA DE DADOS EM CAMPO"],
      [13, "ANALISTA EM MAMÍFEROS TERRESTRES - COLETA DE DADOS EM CAMPO"],
      [28, "ANALISTA AMBIENTAL PLENO "],
      [27, "ANALISTA AMBIENTAL JUNIOR "]
    )
  );
  assert.equal(c.soP0.length, 0);
  assert.equal(c.soSenior.length, 0);
  assert.equal(c.pares.length, 9);
  assert.ok(c.pares.every((p) => p.certeza === "igual" && p.itens.length === 1 && p.linhas.length === 1));
  // cada item fica com a SUA linha: 50 x 100, equipe 1 x 2, terrestres x voadores, junior x pleno
  assert.deepEqual(idsDe(c, "Despesas Reembolsáveis"), [10]);
  assert.deepEqual(idsDe(c, "Horas extras Biólogo 100%"), [8]);
  assert.deepEqual(idsDe(c, "Horas extras Biólogo 50%"), [9]);
  assert.deepEqual(idsDe(c, "Analista Fauna Equipe 1"), [21]);
  assert.deepEqual(idsDe(c, "Analista Fauna Equipe 2"), [22]);
  assert.deepEqual(idsDe(c, "Analista em Mamíferos terrestres - coleta de dados em campo"), [13]);
  assert.deepEqual(idsDe(c, "Analista em Mamíferos voadores - coleta de dados em campo"), [14]);
  assert.deepEqual(idsDe(c, "Analista ambiental Junior"), [27]);
  assert.deepEqual(idsDe(c, "Analista ambiental Pleno"), [28]);
});

test("nomes que so' diferem no numero, na equipe, no cargo ou no tipo NAO casam: ninguem e' forcado", () => {
  const c = casarReceita(
    itens("Hora extra 50% Biólogo", "Analista Fauna Equipe 2", "Analista ambiental Júnior", "Analista em Mamíferos terrestres - coleta de dados em campo"),
    linhas([1, "HORA EXTRA 100% BIÓLOGO"], [2, "ANALISTA FAUNA EQUIPE 1"], [3, "ANALISTA AMBIENTAL SÊNIOR"], [4, "ANALISTA EM MAMÍFEROS VOADORES - COLETA DE DADOS EM CAMPO"])
  );
  assert.equal(c.pares.length, 0);
  assert.equal(c.soP0.length, 4);
  assert.equal(c.soSenior.length, 4);
});

test("grupo: itens e linhas com o mesmo nome (de um lado e do outro) formam UM par k x m, comparado pelo total", () => {
  const c = casarReceita(
    itens("Supervisor / Coordenador de Campo (Preposto)", "Supervisor/Coordenador de Campo (Preposto)", "Técnico de geoprocessamento", "Técnico geoprocessamento", "Técnico de Meio Ambiente (1 profissional)", "Relatórios Anuais"),
    linhas(
      [2, "SUPERVISOR/COORDENADOR DE CAMPO (PREPOSTO)"],
      [16, "SUPERVISOR / COORDENADOR DE CAMPO (PREPOSTO) "],
      [5, "TÉCNICO DE GEOPROCESSAMENTO"],
      [18, "TÉCNICO DE GEOPROCESSAMENTO "],
      [23, "TÉCNICO DE MEIO AMBIENTE 1 PROFISSIONAL"],
      [6, "TECNICO DE MEIO AMBIENTE (1 PROFISSIONAL)"],
      [7, "RELATÓRIOS ANUAIS"]
    )
  );
  assert.equal(c.pares.length, 4);
  assert.equal(c.soP0.length + c.soSenior.length, 0);
  const sup = parDe(c, "Supervisor / Coordenador de Campo (Preposto)")!;
  assert.equal(sup.certeza, "igual");
  assert.deepEqual(sup.itens.map((i) => i.nome), ["Supervisor / Coordenador de Campo (Preposto)", "Supervisor/Coordenador de Campo (Preposto)"]);
  assert.deepEqual(ids(sup.linhas), [2, 16]);
  const geo = parDe(c, "Técnico geoprocessamento")!;
  assert.equal(geo.itens.length, 2);
  assert.deepEqual(ids(geo.linhas), [5, 18]);
  const tec = parDe(c, "Técnico de Meio Ambiente (1 profissional)")!; // 1 item x 2 linhas
  assert.equal(tec.itens.length, 1);
  assert.deepEqual(ids(tec.linhas), [6, 23]);
  assert.deepEqual(idsDe(c, "Relatórios Anuais"), [7]);
});

test("parecido: so' a separacao das palavras muda, erro de digitacao e plural trocado", () => {
  const c = casarReceita(
    itens("Auxiliar de campo FloraEquipe 1", "Auxiliar de campo Flora Equipe 2", "Hospedagem para execução de campo", "Hospedagem translados"),
    linhas([27, "AUXILIAR DE CAMPO FLORA  EQUIPE 1"], [28, "AUXILIAR DE CAMPO FLORA EQUIPE 2"], [26, "HOSPEDAGRM PARA EXECUÇÃO DE CAMPO "], [20, "HOSPEDAGENS TRANSLADOS "])
  );
  assert.equal(c.pares.length, 4);
  assert.equal(c.soP0.length + c.soSenior.length, 0);
  assert.equal(parDe(c, "Auxiliar de campo FloraEquipe 1")!.certeza, "parecido");
  assert.deepEqual(idsDe(c, "Auxiliar de campo FloraEquipe 1"), [27]);
  assert.equal(parDe(c, "Auxiliar de campo Flora Equipe 2")!.certeza, "igual");
  assert.deepEqual(idsDe(c, "Auxiliar de campo Flora Equipe 2"), [28]);
  assert.equal(parDe(c, "Hospedagem para execução de campo")!.certeza, "parecido");
  assert.deepEqual(idsDe(c, "Hospedagem para execução de campo"), [26]);
  assert.equal(parDe(c, "Hospedagem translados")!.certeza, "parecido");
  assert.deepEqual(idsDe(c, "Hospedagem translados"), [20]);
});

test("contido: o nome de um lado esta inteiro no do outro e so' ha' esse candidato", () => {
  const c = casarReceita(
    itens("Biólogo (atropelamentos)", "Biólogo (passagem de fauna)", "Viveirista (1 profissional)", "Viveirista (50%)", "Coordenador de campo - preposto", "Materiais de campo e transporte"),
    linhas(
      [13, "BIÓLOGO (MONITORAMENTO DE ESTRADAS) - ATROPELAMENTO"],
      [14, "BIÓLOGO (MONITORAMENTO DE ESTRADAS) - PASSAGEM DE FAUNA"],
      [2, "VIVEIRISTA"],
      [15, "VIVEIRISTA (50%)"],
      [3, "SUPERVISOR/COORDENADOR DE CAMPO (PREPOSTO)"],
      [27, "MATERIAIS DE CAMPO "]
    )
  );
  assert.equal(c.soP0.length + c.soSenior.length, 0);
  const certeza = (nome: string) => parDe(c, nome)!.certeza;
  assert.equal(certeza("Biólogo (atropelamentos)"), "contido");
  assert.deepEqual(idsDe(c, "Biólogo (atropelamentos)"), [13]); // e nao a linha de passagem de fauna
  assert.equal(certeza("Biólogo (passagem de fauna)"), "contido");
  assert.deepEqual(idsDe(c, "Biólogo (passagem de fauna)"), [14]);
  assert.equal(certeza("Viveirista (50%)"), "igual");
  assert.deepEqual(idsDe(c, "Viveirista (50%)"), [15]);
  assert.equal(certeza("Viveirista (1 profissional)"), "contido"); // a linha "VIVEIRISTA" so' tem esse candidato depois do (50%)
  assert.deepEqual(idsDe(c, "Viveirista (1 profissional)"), [2]);
  assert.equal(certeza("Coordenador de campo - preposto"), "contido");
  assert.deepEqual(idsDe(c, "Coordenador de campo - preposto"), [3]);
  assert.equal(certeza("Materiais de campo e transporte"), "contido");
  assert.deepEqual(idsDe(c, "Materiais de campo e transporte"), [27]);
});

test("ambiguidade nao vira palpite: a linha que cabe em dois itens do P0 fica sem par", () => {
  const c = casarReceita(
    itens("Analista em Mamíferos terrestres - coleta de dados em campo", "Analista em Mamíferos voadores - coleta de dados em campo"),
    linhas([39, "ANALISTA EM MAMÍFEROS - COLETA DE DADOS EM CAMPO"])
  );
  assert.equal(c.pares.length, 0);
  assert.equal(c.soP0.length, 2);
  assert.deepEqual(ids(c.soSenior), [39]);
});

test("nome cortado: o Senior corta a descricao em 70 caracteres e a ultima palavra incompleta vale como comeco -- so' quando o nome parece cortado", () => {
  const cortada = "ESPECIALISTA EM HERPETOFAUNA TODOS OS GRUPOS (TAXONOMIA, ANÁLISES DE D";
  assert.equal(cortada.length, 70);
  const c = casarReceita(itens("Especialista em Herpetofauna todos os grupos (taxonomia, análises de dados e redação)"), linhas([9, cortada]));
  assert.equal(c.pares.length, 1);
  assert.equal(c.pares[0].certeza, "contido");
  assert.deepEqual(ids(c.pares[0].linhas), [9]);
  // o mesmo fim solto num nome curto (que nao foi cortado) e' so' um erro de digitacao grande demais: nao casa
  const curta = casarReceita(itens("Análise de dados"), linhas([1, "ANÁLISE DE D"]));
  assert.equal(curta.pares.length, 0);
});

// frentes de servico (contrato 210): o P0 tem a funcao; o Senior, uma linha por frente
const P0_210 = itens(
  "Biólogo para resgate de Abelhas",
  "Hora extra 50% Biólogo",
  "Hora extra 100% Biólogo",
  "Hora extra 50% Coordenador Preposto",
  "Hora extra 50% Médico veterinário",
  "Médico Veterinário"
);
const SENIOR_210 = linhas(
  [79, "BIÓLOGO PARA RESGATE DE ABELHAS - (SUPRESSÃO DE LAVRA) "],
  [103, "BIÓLOGO PARA RESGATE DE ABELHAS - (SUPRESSÃO DE ESTRADAS PNM) "],
  [84, "HORA EXTRA 50% BIÓLOGO - (SUPRESSÃO DE LAVRA) "],
  [107, "HORA EXTRA 50% BIÓLOGO - (SUPRESSÃO DE ESTRADAS PNM) "],
  [85, "HORA EXTRA 100% BIÓLOGO - (SUPRESSÃO DE LAVRA) "],
  [108, "HORA EXTRA 100% BIÓLOGO - (SUPRESSÃO DE ESTRADAS PNM) "],
  [69, "HORA EXTRA 50% COORDENADOR PREPOSTO MÉDICO VETERINÁRIO - (EQUIPE SST) "],
  [68, "MÉDICO VETERINÁRIO - (EQUIPE SST) "],
  [75, "MÉDICO VETERINÁRIO - (SUPRESSÃO DE LAVRA "],
  [101, "MÉDICO VETERINÁRIO - (SUPRESSÃO DE ESTRADAS PNM) "],
  [95, "HORA EXTRA 50% MÉDICO VETERINÁRIO - (SUPRESSÃO DE SONDAGEM) "],
  [105, "HORA EXTRA 50% MÉDICO VETERINÁRIO - (SUPRESSÃO DE ESTRADAS PNM) "]
);

test("agrupado: as linhas por frente do Senior somam no item da funcao do P0 -- cada porcentagem no seu, o mais especifico primeiro", () => {
  const c = casarReceita(P0_210, SENIOR_210);
  const so = (nome: string) => {
    const p = parDe(c, nome)!;
    assert.equal(p.certeza, "agrupado", nome);
    assert.equal(p.itens.length, 1, nome);
    return ids(p.linhas);
  };
  assert.deepEqual(so("Biólogo para resgate de Abelhas"), [79, 103]);
  assert.deepEqual(so("Hora extra 50% Biólogo"), [84, 107]); // as linhas de 100% nao entram aqui
  assert.deepEqual(so("Hora extra 100% Biólogo"), [85, 108]);
  assert.deepEqual(so("Hora extra 50% Médico veterinário"), [95, 105]); // e nao no "Médico Veterinário", que e' mais geral
  assert.deepEqual(so("Médico Veterinário"), [68, 75, 101]);
  assert.equal(c.pares.length, 5);
  // a linha que cabe em dois itens do mesmo tamanho (coordenador preposto E medico veterinario) fica de fora, e o item do preposto tambem
  assert.deepEqual(ids(c.soSenior), [69]);
  assert.deepEqual(nomesDe(c.soP0), ["Hora extra 50% Coordenador Preposto"]);
});

test("agrupado so' junta FRENTE: se na linha sobra numero (50%, 100%) ela e' outra funcao e fica de fora", () => {
  const c = casarReceita(
    itens("Técnico de campo", "Auxiliar operacional"),
    linhas([31, "TÉCNICO DE CAMPO - FRENTE NORTE"], [32, "TÉCNICO DE CAMPO - FRENTE SUL"], [15, "AUXILIAR OPERACIONAL (50%)"], [18, "AUXILIAR OPERACIONAL (100%)"])
  );
  assert.equal(c.pares.length, 1);
  assert.equal(c.pares[0].certeza, "agrupado");
  assert.deepEqual(ids(c.pares[0].linhas), [31, 32]);
  assert.deepEqual(ids(c.soSenior), [15, 18]);
  assert.deepEqual(nomesDe(c.soP0), ["Auxiliar operacional"]);
});

test("a linha de um item que ja' tem par nao engorda o par nem vai para o item mais geral", () => {
  const c = casarReceita(
    itens("Hora extra 50% Médico veterinário", "Hora extra 50% Médico veterinário CETAS"),
    linhas([73, "HORA EXTRA 50% MÉDICO VETERINÁRIO CETAS "], [75, "HORA EXTRA 50% MÉDICO VETERINÁRIO CETAS - (OUTRA FRENTE)"])
  );
  assert.equal(c.pares.length, 1);
  assert.deepEqual(idsDe(c, "Hora extra 50% Médico veterinário CETAS"), [73]);
  assert.deepEqual(ids(c.soSenior), [75]);
  assert.deepEqual(nomesDe(c.soP0), ["Hora extra 50% Médico veterinário"]);
});

test("o que nao casa fica a parte, inteiro (nada e' descartado)", () => {
  const c = casarReceita(itens("Reajuste Ano 1 - 3,11%", "Demais documentos sob demanda"), linhas([11, "TAC - 1 REAJUSTE CONTRATUAL 3,11%"]));
  assert.equal(c.pares.length, 0);
  assert.deepEqual(nomesDe(c.soP0), ["Demais documentos sob demanda", "Reajuste Ano 1 - 3,11%"]);
  assert.deepEqual(ids(c.soSenior), [11]);
  const vazio = casarReceita([], []);
  assert.deepEqual(vazio, { pares: [], soP0: [], soSenior: [] });
  // nome sem palavra nenhuma (so' simbolos) nunca casa com outro nome sem palavra
  const simbolos = casarReceita(itens("---"), linhas([1, "..."]));
  assert.equal(simbolos.pares.length, 0);
});

test("a ordem em que os itens e as linhas chegam nao muda o resultado", () => {
  const direto = canonico(casarReceita(P0_210, SENIOR_210));
  const invertido = canonico(casarReceita([...P0_210].reverse(), [...SENIOR_210].reverse()));
  assert.deepEqual(invertido, direto);
});

// ---------------------------------------------------------------- contratos inteiros (nomes como os do P0 e do Senior de cada contrato)

const P0_230 = itens(
  "Alimentação na execução dos serviços",
  "Alimentação traslados",
  "Aluguel de camionetes",
  "Aluguel de embarcações com abastecimento de combustível",
  "Aluguel/hospedagem para execução de campo",
  "Analista Fauna Equipe 1",
  "Analista Fauna Equipe 2",
  "Analista Flora Equipe 1",
  "Auxiliar de campo Fauna Equipe 1",
  "Auxiliar de campo Fauna Equipe 2",
  "Auxiliar de campo Flora Equipe 2",
  "Auxiliar de campo FloraEquipe 1",
  "Biólogo (atropelamentos)",
  "Biólogo (passagem de fauna)",
  "Combustível veículos (camionetes)",
  "Demais documentos sob demanda",
  "Deslocamento traslados (táxi, uber, lancha, ônibus intermunicipais)",
  "Despesas Reembolsáveis",
  "Horas extras Biólogo 100%",
  "Horas extras Biólogo 50%",
  "Hospedagem traslados",
  "Insumos veterinários",
  "Materias e petrechos de campo",
  "Médico (a) Veterinário Equipe 1",
  "Médico (a) Veterinário Equipe 2",
  "Motosserista Fauna Equipe 1",
  "Motosserrista Fauna Equipe 2",
  "Pagamento retroativo (Maio a Outubro/25)",
  "Passagens aéreas traslados de mobilização e desmobilização",
  "Reajuste Ano 1 - 3,11%",
  "Reajuste Ano 2 - 5,32%",
  "Relatórios Anuais",
  "Sênior-ART (Relatórios)",
  "Supervisor / Coordenador de Campo (Preposto)",
  "Supervisor/Coordenador de Campo (Preposto)",
  "Técnico (a) de segurança",
  "Técnico de geoprocessamento",
  "Técnico geoprocessamento"
);
const SENIOR_230 = linhas(
  [2, "SUPERVISOR/COORDENADOR DE CAMPO (PREPOSTO)"],
  [5, "TÉCNICO DE GEOPROCESSAMENTO"],
  [6, "RELATÓRIOS ANUAIS"],
  [8, "HORAS EXTRAS BIÓLOGO 100%"],
  [9, "HORAS EXTRAS BIÓLOGO 50%"],
  [10, "DESPESAS REEMBOLSÁVEIS"],
  [11, "TAC - 1 REAJUSTE CONTRATUAL 3,11%"],
  [13, "BIÓLOGO (MONITORAMENTO DE ESTRADAS) - ATROPELAMENTO"],
  [14, "BIÓLOGO (MONITORAMENTO DE ESTRADAS) - PASSAGEM DE FAUNA"],
  [15, "SÊNIOR-ART (RELATÓRIOS)"],
  [16, "SUPERVISOR / COORDENADOR DE CAMPO (PREPOSTO) "],
  [17, "TÉCNICO (A) DE SEGURANÇA "],
  [18, "TÉCNICO DE GEOPROCESSAMENTO "],
  [19, "MÉDICO (A) VETERINÁRIO EQUIPE 1"],
  [20, "MÉDICO (A) VETERINÁRIO EQUIPE 2"],
  [21, "ANALISTA FAUNA EQUIPE 1"],
  [22, "ANALISTA FAUNA EQUIPE 2 "],
  [23, "AUXILIAR DE CAMPO FAUNA EQUIPE 1 "],
  [24, "AUXILIAR DE CAMPO FAUNA EQUIPE 2"],
  [25, "ANALISTA FLORA EQUIPE 1 "],
  [26, "ANALISTA FLORA EQUIPE 2"],
  [27, "AUXILIAR DE CAMPO FLORA  EQUIPE 1"],
  [28, "AUXILIAR DE CAMPO FLORA EQUIPE 2"],
  [29, "MOTOSSERISTA FAUNA EQUIPE 1 "],
  [30, "MOTOSSERRISTA FAUNA EQUIPE 2 "],
  [31, "ALUGUEL/HOSPEDAGEM PARA EXECUÇÃO DE CAMPO "],
  [32, "HOSPEDAGEM TRASLADOS "],
  [33, "DESLOCAMENTO TRASLADOS (TÁXI, UBER, LANCHA, ÔNIBUS INTERMUNICIPAIS) "],
  [34, "ALIMENTAÇÃO TRASLADOS' "],
  [35, "ALIMENTAÇÃO NA EXECUÇÃO DOS SERVIÇOS"],
  [36, "ALUGUEL DE CAMIONETES"],
  [37, "ALUGUEL DE EMBARCAÇÕES COM ABASTECIMENTO DE COMBUSTÍVEL"],
  [38, "PASSAGENS AÉREAS TRASLADOS DE MOBILIZAÇÃO E DESMOBILIZAÇÃO"],
  [39, "COMBUSTÍVEL VEÍCULOS (CAMIONETES)"],
  [40, "MATERIAS E PETRECHOS DE CAMPO "],
  [41, "INSUMOS VETERINÁRIOS "],
  [42, "PAGAMENTO RETROATIVO (MAIO A OUTUBRO/25) "],
  [43, "REAJUSTE ANO 2 - 5,32% "]
);

test("contrato 230: 38 itens do P0 x 38 linhas do Senior -- 34 pares, e o que sobra e' so' o que realmente nao tem par", () => {
  const c = casarReceita(P0_230, SENIOR_230);
  const por = (certeza: string) => c.pares.filter((p) => p.certeza === certeza).length;
  assert.equal(c.pares.length, 34);
  assert.deepEqual([por("igual"), por("parecido"), por("contido"), por("agrupado")], [31, 1, 2, 0]);
  // nada se perde nem se repete: cada item e cada linha esta em exatamente um lugar
  const itensVistos = [...c.pares.flatMap((p) => p.itens), ...c.soP0].map((i) => i.nome).sort();
  assert.deepEqual(itensVistos, nomesDe(P0_230));
  assert.deepEqual([...c.pares.flatMap((p) => p.linhas), ...c.soSenior].map((l) => Number(l.id)).sort((a, b) => a - b), ids(SENIOR_230));
  // so' ficam de fora: o item sem linha, o reajuste (o Senior chama de TAC) e a equipe 2 de flora (que o P0 nao tem)
  assert.deepEqual(nomesDe(c.soP0), ["Demais documentos sob demanda", "Reajuste Ano 1 - 3,11%"]);
  assert.deepEqual(ids(c.soSenior), [11, 26]);
  // grupos e casos de risco
  assert.deepEqual(idsDe(c, "Supervisor / Coordenador de Campo (Preposto)"), [2, 16]);
  assert.equal(parDe(c, "Supervisor / Coordenador de Campo (Preposto)")!.itens.length, 2);
  assert.deepEqual(idsDe(c, "Técnico geoprocessamento"), [5, 18]);
  assert.equal(parDe(c, "Técnico geoprocessamento")!.itens.length, 2);
  assert.deepEqual(idsDe(c, "Horas extras Biólogo 100%"), [8]);
  assert.deepEqual(idsDe(c, "Horas extras Biólogo 50%"), [9]);
  assert.deepEqual(idsDe(c, "Analista Fauna Equipe 1"), [21]);
  assert.deepEqual(idsDe(c, "Analista Fauna Equipe 2"), [22]);
  assert.deepEqual(idsDe(c, "Analista Flora Equipe 1"), [25]);
  assert.deepEqual(idsDe(c, "Médico (a) Veterinário Equipe 1"), [19]);
  assert.deepEqual(idsDe(c, "Médico (a) Veterinário Equipe 2"), [20]);
  assert.deepEqual(idsDe(c, "Motosserrista Fauna Equipe 2"), [30]);
  assert.deepEqual(idsDe(c, "Auxiliar de campo FloraEquipe 1"), [27]);
  assert.equal(parDe(c, "Auxiliar de campo FloraEquipe 1")!.certeza, "parecido");
  assert.deepEqual(idsDe(c, "Biólogo (atropelamentos)"), [13]);
  assert.deepEqual(idsDe(c, "Biólogo (passagem de fauna)"), [14]);
  assert.deepEqual(idsDe(c, "Sênior-ART (Relatórios)"), [15]);
  assert.deepEqual(idsDe(c, "Reajuste Ano 2 - 5,32%"), [43]);
  // a ordem de chegada nao importa
  assert.deepEqual(canonico(casarReceita([...P0_230].reverse(), [...SENIOR_230].reverse())), canonico(c));
});

const P0_102385 = itens(
  "Alimentação na execução dos serviços",
  "Alimentação translados",
  "Aluguel de caminhonetes",
  "Aluguel de embarcações com abastecimento de combustível",
  "Analista de Geoprocessamento",
  "Analista em Segurança do Trabalho",
  "Auxiliar para Avifauna - coleta de dados em campo",
  "Auxiliar para Herpetofauna - coleta de dados em campo",
  "Auxiliar para Mamíferos terrestres Pequenos, médios e grandes) - coleta de dados em campo",
  "Auxiliar para Mamíferos voadores - coleta de dados em campo",
  "Auxiliar para Monitoramento de animais voadores em colisão",
  "Biólogo em Avifauna - coleta de dados em campo",
  "Biólogo em Herpetofauna - coleta de dados em campo",
  "Biólogo em Mamíferos terrestres Pequenos, médios e grandes) - coleta de dados em campo",
  "Biólogo em Mamíferos voadores - coleta de dados em campo",
  "Biólogo em Monitoramento de animais voadores em colisão",
  "Combustível veículos (caminhonetes)",
  "Coordenador de campo - preposto",
  "Coordenador geral ART (revisão, adequação e emissão de relatórios)",
  "Deslocamento translados (táxi, uber, lancha, ônibus intermunicipais)",
  "Envio de materiais de campo",
  "Hospedagem para execução de campo",
  "Hospedagem translados",
  "Material (petrechos e equipamentos) de Campo",
  "Passagens aéreas/fluviais traslados de mobilização e desmobilização",
  "Preservação e envio de amostras biológicas"
);
const SENIOR_102385 = linhas(
  [1, "COORDENADOR GERAL - ART "],
  [3, "SUPERVISOR/COORDENADOR DE CAMPO (PREPOSTO) "],
  [4, "ANALISTA EM SEGURANÇA DO TRABALHO "],
  [5, "BIÓLOGO EM AVIFAUNA - COLETA DE DADOS EM CAMPO "],
  [6, "BIÓLOGO EM MAMÍFEROS TERRESTRES - COLETA DE DADOS EM CAMPO..."],
  [7, "BIÓLOGO EM MAMÍFEROS VOADORES - COLETA DE DADOS EM CAMPO "],
  [8, "BIÓLOGO EM HERPETOFAUNA - COLETA DE DADOS EM CAMPO "],
  [9, "BIÓLOGO EM MONITORAMENTO DE ANIMAIS VOADORES EM COLISÃO "],
  [10, "AUXILIAR PARA AVIFAUNA - COLETA DE DADOS EM CAMPO "],
  [11, "AUXILIAR MAMÍFEROS TERRESTRES - COLETA DE DADOS EM CAMPO "],
  [12, "AUXILIAR MAMÍFEROS VOADORES - COLETA DE DADOS EM CAMPO "],
  [13, "AUXILIAR PARA HERPETOFAUNA - COLETA DE DADOS EM CAMPO "],
  [14, "AUXILIAR PARA MONITORAMENTO DE ANIMAIS VOADORES EM COLISÃO "],
  [15, "MATERIAL (PETRCHOS E EQUIPAMENTOS) DE CAMPO "],
  [18, "PASSAGENS AÉREAS/FLUVIAIS TRASLADOS DE MOBILIZAÇÃO E DESMOBILIZAÇÃO "],
  [19, "DESLOCAMENTO TRANSLADOS (TÁXI,UBER,LANCHA,ÔNIBUS INTERMUNICIPAIS) "],
  [20, "HOSPEDAGENS TRANSLADOS "],
  [21, "ALIMENTAÇÃO TRANSLADOS "],
  [22, "ALIMENTAÇÃO NA EXECUÇÃO DOS SERVIÇOS "],
  [23, "ALUGUEL DE CAMINHONETES "],
  [25, "COMBUSTÍVEL VEÍCULOS (CAMINHONETES) "],
  [26, "HOSPEDAGRM PARA EXECUÇÃO DE CAMPO "]
);

test("contrato 102385: todas as 22 linhas do Senior casam, cada uma com o seu item (biologo x auxiliar, terrestres x voadores)", () => {
  const c = casarReceita(P0_102385, SENIOR_102385);
  const por = (certeza: string) => c.pares.filter((p) => p.certeza === certeza).length;
  assert.equal(c.soSenior.length, 0);
  assert.equal(c.pares.length, 22);
  assert.deepEqual([por("igual"), por("parecido"), por("contido"), por("agrupado")], [15, 3, 4, 0]);
  assert.deepEqual(nomesDe(c.soP0), [
    "Aluguel de embarcações com abastecimento de combustível",
    "Analista de Geoprocessamento",
    "Envio de materiais de campo",
    "Preservação e envio de amostras biológicas",
  ]);
  assert.deepEqual(idsDe(c, "Biólogo em Mamíferos terrestres Pequenos, médios e grandes) - coleta de dados em campo"), [6]);
  assert.deepEqual(idsDe(c, "Auxiliar para Mamíferos terrestres Pequenos, médios e grandes) - coleta de dados em campo"), [11]);
  assert.deepEqual(idsDe(c, "Biólogo em Mamíferos voadores - coleta de dados em campo"), [7]);
  assert.deepEqual(idsDe(c, "Auxiliar para Mamíferos voadores - coleta de dados em campo"), [12]);
  assert.deepEqual(idsDe(c, "Coordenador de campo - preposto"), [3]);
  assert.deepEqual(idsDe(c, "Coordenador geral ART (revisão, adequação e emissão de relatórios)"), [1]);
  assert.deepEqual(idsDe(c, "Material (petrechos e equipamentos) de Campo"), [15]);
  assert.deepEqual(idsDe(c, "Hospedagem para execução de campo"), [26]);
  assert.deepEqual(idsDe(c, "Hospedagem translados"), [20]);
  assert.deepEqual(canonico(casarReceita([...P0_102385].reverse(), [...SENIOR_102385].reverse())), canonico(c));
});

test("casarReceita nao altera o que recebe", () => {
  const its = congelar(itens("Hora extra 50% Biólogo", "Médico Veterinário", "Despesas Reembolsáveis"));
  const lns = congelar(linhas([1, "HORA EXTRA 50% BIÓLOGO - (SUPRESSÃO DE LAVRA)"], [2, "MÉDICO VETERINÁRIO - (EQUIPE SST)"], [3, "DESPESAS REEMBOLSÁVEIS"]));
  const antes = JSON.stringify([its, lns]);
  const c = casarReceita(its, lns);
  assert.equal(JSON.stringify([its, lns]), antes);
  assert.equal(c.pares.length, 3);
  // o resultado reaproveita os mesmos objetos (o que a tela mostra e' o que veio do P0 e do Senior)
  assert.ok(c.pares.every((p) => p.itens.every((i) => its.includes(i)) && p.linhas.every((l) => lns.includes(l))));
});

// ---------------------------------------------------------------- mapeamento dos dados da tela

test("itensDoP0: usa o nome da conta e soma as parcelas do mesmo mes", () => {
  const contas: ContaDoContrato[] = [
    {
      contaFinanceira: "Coordenador geral ART",
      codigo: null,
      grupoCodigo: "receita",
      grupoNome: "Receita",
      reembolsavel: false,
      total: 300,
      meses: [
        { competencia: "2026-08-01T00:00:00.000Z", valor: 100 },
        { competencia: "2026-08-15T00:00:00.000Z", valor: 50 },
        { competencia: "2026-09-01T00:00:00.000Z", valor: 150 },
      ],
    },
    { contaFinanceira: "Despesas Reembolsáveis", codigo: null, grupoCodigo: "receita", grupoNome: "Receita", reembolsavel: true, total: 0, meses: [] },
  ];
  assert.deepEqual(itensDoP0(contas), [
    { nome: "Coordenador geral ART", porMes: { "2026-08": 150, "2026-09": 150 } },
    { nome: "Despesas Reembolsáveis", porMes: {} },
  ]);
});

test("linhasMedidasDaResposta: a linha do contrato (seqCvs) vira id e o medido de cada mes fica so' com o valor", () => {
  const resposta: Array<{ seqCvs: number; descricao: string; porMes: Record<string, { qtd: number; valor: number }> }> = [
    { seqCvs: 9, descricao: "ESPECIALISTA EM HERPETOFAUNA", porMes: { "2026-08": { valor: 10.5, qtd: 2 }, "2026-09": { valor: 0, qtd: 0 } } },
    { seqCvs: 12, descricao: "PILOTO DE DRONE ", porMes: {} },
  ];
  assert.deepEqual(linhasMedidasDaResposta(resposta), [
    { id: "9", descricao: "ESPECIALISTA EM HERPETOFAUNA", porMes: { "2026-08": 10.5, "2026-09": 0 } },
    { id: "12", descricao: "PILOTO DE DRONE ", porMes: {} },
  ]);
});

// ---------------------------------------------------------------- comparacao linha a linha, mes a mes

const MESES = ["2026-08", "2026-09", "2026-10", "2026-11"];
const PERIODO = { mesIni: "2026-08", mesFim: "2026-12" };
const MES_ATUAL = "2026-10"; // agosto e setembro fechados, outubro em andamento, novembro por vir
const serie = (v: number[]): Record<string, number> => Object.fromEntries(MESES.map((m, i) => [m, v[i]]));

const A = item("Coordenador geral ART", serie([1000, 1000, 1000, 1000]));
const B = item("Biólogo", serie([500, 500, 500, 500]));
const C = item("Despesas Reembolsáveis", { "2026-08": 200 });
const Z = item("Linha zerada", { "2026-08": 0, "2026-09": 0 });
const L1 = linha(1, "COORDENADOR GERAL - ART", { "2026-08": 1000, "2026-09": 900, "2026-10": 1100, "2026-11": 777 }); // novembro ainda nao chegou: nao conta
const L2 = linha(2, "BIÓLOGO", { "2026-08": 500, "2026-10": 250 });
const L3 = linha(3, "TAXA AVULSA", { "2026-09": 80 });
const L4 = linha(4, "LINHA SEM MEDIÇÃO");
const CASAMENTO: CasamentoReceita = {
  pares: [
    { itens: [A], linhas: [L1], certeza: "igual" },
    { itens: [B], linhas: [L2], certeza: "igual" },
  ],
  soP0: [C, Z],
  soSenior: [L3, L4],
};
const col = <K extends "previsto" | "realizado" | "delta" | "pct">(l: { meses: Array<Record<K, number | null>> }, k: K) => l.meses.map((c) => c[k]);

test("compararReceitaPorLinha: previsto dentro do periodo, realizado ate o mes atual, desvio so' em mes FECHADO e nos pares", () => {
  const r = compararReceitaPorLinha({ casamento: CASAMENTO, meses: MESES, periodo: PERIODO, mesAtual: MES_ATUAL });
  assert.deepEqual(r.meses, MESES);
  assert.deepEqual(r.fechados, { n: 2, ate: "2026-09" });
  assert.deepEqual(r.secoes.map((s) => s.tipo), ["par", "soP0", "soSenior"]);
  assert.equal(r.secoes.flatMap((s) => s.linhas).length, 4); // a linha zerada e a sem medicao somem

  // pares, do maior para o menor
  const [a, b] = r.secoes[0].linhas;
  assert.deepEqual([a.nome, b.nome], ["Coordenador geral ART", "Biólogo"]);
  assert.equal(a.tipo, "par");
  assert.equal(a.certeza, "igual");
  assert.equal(a.id, "par:Coordenador geral ART:1"); // estavel: so' depende dos nomes e das linhas, nao da posicao nem do periodo
  assert.deepEqual(a.itensP0, [{ nome: "Coordenador geral ART", previstoMes: [1000, 1000, 1000, 1000], previsto: 4000, fechado: 2000 }]);
  assert.deepEqual(col(a, "previsto"), [1000, 1000, 1000, 1000]);
  assert.deepEqual(col(a, "realizado"), [1000, 900, 1100, null]); // novembro: por vir
  assert.deepEqual(col(a, "delta"), [0, -100, null, null]); // outubro: em andamento, sem desvio
  assert.deepEqual(col(a, "pct"), [0, -0.1, null, null]);
  assert.deepEqual(a.fechado, { previsto: 2000, realizado: 1900, delta: -100, pct: -0.05 });
  assert.equal(a.previsto, 4000);
  assert.equal(a.realizado, 3000);
  assert.deepEqual(a.linhasSenior, [{ id: "1", descricao: "COORDENADOR GERAL - ART", realizadoMes: [1000, 900, 1100, null], realizado: 3000, fechado: 1900 }]);
  assert.deepEqual(col(b, "realizado"), [500, 0, 250, null]); // setembro sem medicao = zero, nao vazio
  assert.deepEqual(col(b, "delta"), [0, -500, null, null]);
  assert.deepEqual(col(b, "pct"), [0, -1, null, null]);
  assert.deepEqual(b.fechado, { previsto: 1000, realizado: 500, delta: -500, pct: -0.5 });

  // so' no P0: previsto, mas realizado vazio (nao zero) e sem desvio; mes dentro do periodo sem valor = zero
  const c = r.secoes[1].linhas[0];
  assert.equal(c.tipo, "soP0");
  assert.equal(c.certeza, null);
  assert.deepEqual(c.linhasSenior, []);
  assert.deepEqual(col(c, "previsto"), [200, 0, 0, 0]);
  assert.deepEqual(col(c, "realizado"), [null, null, null, null]);
  assert.deepEqual(col(c, "delta"), [null, null, null, null]);
  assert.deepEqual(c.fechado, { previsto: 200, realizado: 0, delta: null, pct: null });

  // so' no Senior: realizado, mas sem previsto (vazio) e sem desvio
  const t = r.secoes[2].linhas[0];
  assert.equal(t.tipo, "soSenior");
  assert.equal(t.nome, "TAXA AVULSA");
  assert.deepEqual(t.itensP0, []);
  assert.deepEqual(col(t, "previsto"), [null, null, null, null]);
  assert.deepEqual(col(t, "realizado"), [0, 80, 0, null]);
  assert.deepEqual(col(t, "delta"), [null, null, null, null]);
  assert.deepEqual(t.fechado, { previsto: 0, realizado: 80, delta: null, pct: null });
  assert.equal(t.previsto, 0);
  assert.equal(t.realizado, 80);

  // subtotais: o desvio so' existe nos pares
  const [sp, s0, ss] = r.secoes;
  assert.deepEqual(col(sp, "previsto"), [1500, 1500, 1500, 1500]);
  assert.deepEqual(col(sp, "realizado"), [1500, 900, 1350, null]);
  assert.deepEqual(col(sp, "delta"), [0, -600, null, null]);
  assert.deepEqual(sp.fechado, { previsto: 3000, realizado: 2400, delta: -600, pct: -0.2 });
  assert.deepEqual(col(s0, "delta"), [null, null, null, null]);
  assert.deepEqual(col(ss, "previsto"), [null, null, null, null]);

  // total geral: fecha com o P0 (6.200) e com o medido (3.830)
  assert.deepEqual(col(r.total, "previsto"), [1700, 1500, 1500, 1500]);
  assert.deepEqual(col(r.total, "realizado"), [1500, 980, 1350, null]);
  assert.deepEqual(col(r.total, "delta"), [-200, -520, null, null]);
  assert.deepEqual(col(r.total, "pct"), [-200 / 1700, -520 / 1500, null, null]);
  assert.deepEqual(r.total.fechado, { previsto: 3200, realizado: 2480, delta: -720, pct: -0.225 });
  assert.equal(col(r.total, "previsto").reduce<number>((s, v) => s + (v ?? 0), 0), 6200);
  assert.equal(col(r.total, "realizado").reduce<number>((s, v) => s + (v ?? 0), 0), 3830);

  assert.deepEqual(r.resumo, {
    itens: 4,
    linhas: 4,
    itensCasados: 2,
    linhasCasadas: 2,
    porCerteza: { igual: 2, parecido: 0, contido: 0, agrupado: 0 },
    soP0: 2,
    soSenior: 2,
  });
  assert.equal(new Set(r.secoes.flatMap((s) => s.linhas.map((l) => l.id))).size, 4); // ids unicos (chave da linha na tela)
});

test("compararReceitaPorLinha: previsto fora do periodo do P0 e' vazio e nao gera desvio; o realizado mostrado fora dele nao entra no fechado", () => {
  const casamento: CasamentoReceita = {
    pares: [{ itens: [item("Piloto de drone", { "2026-09": 100, "2026-10": 100 })], linhas: [linha(7, "PILOTO DE DRONE", { "2026-08": 50, "2026-09": 100, "2026-10": 120, "2026-11": 30 })], certeza: "igual" }],
    soP0: [],
    soSenior: [],
  };
  const r = compararReceitaPorLinha({ casamento, meses: MESES, periodo: { mesIni: "2026-09", mesFim: "2026-10" }, mesAtual: "2026-11" });
  const l = r.secoes[0].linhas[0];
  assert.deepEqual(col(l, "previsto"), [null, 100, 100, null]);
  assert.deepEqual(col(l, "realizado"), [50, 100, 120, 30]);
  assert.deepEqual(col(l, "delta"), [null, 0, 20, null]); // agosto sem previsto; novembro e' o mes atual
  assert.deepEqual(col(l, "pct"), [null, 0, 0.2, null]);
  assert.deepEqual(r.fechados, { n: 2, ate: "2026-10" }); // agosto fechou, mas esta fora do periodo
  assert.deepEqual(l.fechado, { previsto: 200, realizado: 220, delta: 20, pct: 0.1 });
  assert.equal(l.previsto, 200);
  assert.equal(l.realizado, 300);
});

test("compararReceitaPorLinha: mes que o Senior nao devolveu (realizadoDesde) fica sem realizado e fora do desvio, e o id da linha nao muda com o periodo", () => {
  const completo = compararReceitaPorLinha({ casamento: CASAMENTO, meses: MESES, periodo: PERIODO, mesAtual: "2026-11" });
  const lido = compararReceitaPorLinha({ casamento: CASAMENTO, meses: MESES, periodo: PERIODO, mesAtual: "2026-11", realizadoDesde: "2026-09" });
  assert.deepEqual(completo.fechados, { n: 3, ate: "2026-10" });
  assert.deepEqual(lido.fechados, { n: 2, ate: "2026-10" }); // agosto nao foi lido: nao fecha
  const a = lido.secoes[0].linhas[0];
  assert.deepEqual(col(a, "previsto"), [1000, 1000, 1000, 1000]);
  assert.deepEqual(col(a, "realizado"), [null, 900, 1100, 777]); // agosto: null, nao zero
  assert.deepEqual(col(a, "delta"), [null, -100, 100, null]);
  assert.deepEqual(a.fechado, { previsto: 2000, realizado: 2000, delta: 0, pct: 0 });
  assert.deepEqual(completo.secoes[0].linhas[0].fechado, { previsto: 3000, realizado: 3000, delta: 0, pct: 0 });
  // o id so' depende dos nomes e das linhas: abrir/fechar o periodo nao troca a linha aberta na tela
  const recorte = compararReceitaPorLinha({ casamento: CASAMENTO, meses: MESES.slice(1), periodo: PERIODO, mesAtual: "2026-11" });
  const idsCompleto = completo.secoes.flatMap((s) => s.linhas.map((l) => l.id));
  const idsRecorte = recorte.secoes.flatMap((s) => s.linhas.map((l) => l.id)); // a linha so' do P0 (sem valor nos meses recortados) some, as outras mantem o id
  assert.ok(idsRecorte.length > 0 && idsRecorte.every((id) => idsCompleto.includes(id)));
  assert.equal(recorte.secoes[0].linhas[0].id, a.id);
});

test("mesFechado: antes do mes atual, dentro do periodo do P0 e ja' lido do Senior -- a mesma regra do fechado da comparacao", () => {
  const ctx = { periodo: PERIODO, mesAtual: MES_ATUAL };
  assert.equal(mesFechado("2026-09", ctx), true);
  assert.equal(mesFechado("2026-10", ctx), false); // mes atual: em andamento
  assert.equal(mesFechado("2026-11", ctx), false); // por vir
  assert.equal(mesFechado("2026-07", ctx), false); // antes do periodo do P0
  assert.equal(mesFechado("2027-01", { ...ctx, mesAtual: "2027-03" }), false); // depois do periodo do P0
  assert.equal(mesFechado("2026-08", { ...ctx, realizadoDesde: "2026-09" }), false); // o Senior nao devolveu agosto
  assert.equal(mesFechado("2026-09", { ...ctx, realizadoDesde: "2026-09" }), true);
  // a comparacao e a funcao concordam em cada mes
  for (const mesAtual of ["2026-08", "2026-10", "2026-12", "2027-02"]) {
    const r = compararReceitaPorLinha({ casamento: CASAMENTO, meses: MESES, periodo: PERIODO, mesAtual, realizadoDesde: "2026-09" });
    const esperado = MESES.filter((m) => mesFechado(m, { periodo: PERIODO, mesAtual, realizadoDesde: "2026-09" }));
    assert.equal(r.fechados?.n ?? 0, esperado.length);
    assert.equal(r.fechados?.ate ?? "", esperado[esperado.length - 1] ?? "");
  }
});

test("compararReceitaPorLinha: sem mes fechado nao ha' desvio nem 'fechado'; com previsto zero nao ha' percentual; sub-centavo vira zero", () => {
  const cedo = compararReceitaPorLinha({ casamento: CASAMENTO, meses: MESES, periodo: PERIODO, mesAtual: "2026-08" });
  assert.equal(cedo.fechados, null);
  assert.equal(cedo.total.fechado, null);
  assert.ok(cedo.secoes.every((s) => s.fechado === null && s.linhas.every((l) => l.fechado === null && l.meses.every((c) => c.delta === null && c.pct === null))));
  assert.deepEqual(col(cedo.total, "realizado"), [1500, null, null, null]); // so' ate' o mes atual

  const zero = compararReceitaPorLinha({
    casamento: { pares: [{ itens: [item("Extra", { "2026-08": 0, "2026-09": 100 })], linhas: [linha(1, "EXTRA", { "2026-08": 40, "2026-09": 100 })], certeza: "igual" }], soP0: [], soSenior: [] },
    meses: ["2026-08", "2026-09"],
    periodo: PERIODO,
    mesAtual: "2026-10",
  });
  const e = zero.secoes[0].linhas[0];
  assert.deepEqual(col(e, "delta"), [40, 0]);
  assert.deepEqual(col(e, "pct"), [null, 0]); // previsto zero: nao ha' percentual

  // sub-centavo: -0,001 arredonda para zero, nunca para "-0" (que a tela mostraria como "-0,00")
  const sub = compararReceitaPorLinha({
    casamento: { pares: [{ itens: [item("Sobra", { "2026-08": 0, "2026-09": 100 })], linhas: [linha(1, "SOBRA", { "2026-08": -0.001, "2026-09": 100 })], certeza: "igual" }], soP0: [], soSenior: [] },
    meses: ["2026-08", "2026-09"],
    periodo: PERIODO,
    mesAtual: "2026-10",
  });
  const s = sub.secoes[0].linhas[0];
  assert.ok(Object.is(s.meses[0].previsto, 0));
  assert.ok(Object.is(s.meses[0].realizado, 0));
  assert.ok(Object.is(s.meses[0].delta, 0));
});

test("compararReceitaPorLinha, contrato 230: as linhas fecham com o total do P0 e com o total medido, e o desvio de cada par e' realizado - previsto", () => {
  const meses = ["2026-08", "2026-09", "2026-10", "2026-11"];
  const periodo = { mesIni: "2026-08", mesFim: "2026-12" };
  const mesAtual = "2026-10";
  const itensP0 = P0_230.map((it, i) => item(it.nome, { "2026-08": 1000 + i, "2026-09": 2000 + i }));
  const linhasSr = SENIOR_230.map((l, j) => linha(Number(l.id), l.descricao, { "2026-08": 900 + j, "2026-09": 2100 + j, "2026-10": 50 }));
  const c = casarReceita(itensP0, linhasSr);
  const r = compararReceitaPorLinha({ casamento: c, meses, periodo, mesAtual });

  const somaItens = (m: string) => itensP0.reduce((s, i) => s + (i.porMes[m] ?? 0), 0);
  const somaLinhas = (m: string) => linhasSr.reduce((s, l) => s + (l.porMes[m] ?? 0), 0);
  assert.deepEqual(col(r.total, "previsto"), [somaItens("2026-08"), somaItens("2026-09"), 0, 0]);
  assert.deepEqual(col(r.total, "realizado"), [somaLinhas("2026-08"), somaLinhas("2026-09"), somaLinhas("2026-10"), null]);

  // a soma das linhas de cada secao = o subtotal da secao; a soma das secoes = o total
  for (const s of r.secoes) {
    for (let i = 0; i < meses.length; i++) {
      const ps = s.linhas.map((l) => l.meses[i].previsto).filter((v): v is number => v !== null);
      const rs = s.linhas.map((l) => l.meses[i].realizado).filter((v): v is number => v !== null);
      assert.equal(s.meses[i].previsto, ps.length > 0 ? ps.reduce((a, b) => a + b, 0) : null);
      assert.equal(s.meses[i].realizado, rs.length > 0 ? rs.reduce((a, b) => a + b, 0) : null);
    }
  }
  for (let i = 0; i < meses.length; i++) {
    const ps = r.secoes.map((s) => s.meses[i].previsto).filter((v): v is number => v !== null);
    assert.equal(r.total.meses[i].previsto, ps.reduce((a, b) => a + b, 0));
  }
  // so' os pares tem desvio, e ele e' realizado - previsto
  for (const s of r.secoes) {
    for (const l of s.linhas) {
      for (const cel of l.meses) {
        if (l.tipo !== "par") assert.equal(cel.delta, null);
        else if (cel.delta !== null) assert.equal(cel.delta, (cel.realizado as number) - (cel.previsto as number));
      }
    }
  }
  assert.deepEqual(r.fechados, { n: 2, ate: "2026-09" });
  assert.deepEqual(r.resumo, {
    itens: 38,
    linhas: 38,
    itensCasados: 36,
    linhasCasadas: 36,
    porCerteza: { igual: 31, parecido: 1, contido: 2, agrupado: 0 },
    soP0: 2,
    soSenior: 2,
  });
  // o grupo de 2 itens x 2 linhas: previsto e realizado somados, e as linhas do Senior aparecem uma a uma
  const sup = r.secoes[0].linhas.find((l) => l.itensP0.length === 2 && l.nome.startsWith("Supervisor"))!;
  assert.deepEqual(sup.linhasSenior.map((l) => l.id).sort(), ["16", "2"]);
  assert.equal(sup.realizado, sup.linhasSenior.reduce((s, l) => s + l.realizado, 0));
  assert.equal(sup.previsto, sup.itensP0.reduce((s, i) => s + i.previsto, 0));
  assert.equal(sup.fechado!.realizado, sup.linhasSenior.reduce((s, l) => s + l.fechado, 0));
  assert.equal(sup.fechado!.previsto, sup.itensP0.reduce((s, i) => s + i.fechado, 0));

  // nao altera o que recebe
  const congelado = congelar(c);
  compararReceitaPorLinha({ casamento: congelado, meses: congelar([...meses]), periodo: congelar({ ...periodo }), mesAtual });
});
