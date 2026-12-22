// Carteira de projetos: regras puras (estado do item, funil de pendencias, pontuacao, validacao, historico, vinculo com projeto) e leitura do
// arquivo da Central. Dados INVENTADOS: nada de pessoa, projeto ou centro de custo reais.
import test from "node:test";
import assert from "node:assert/strict";
import {
  aplicarEfeitos, compararItens, contagens, dataBr, dataIso, descricaoDoProjeto, diasEntre, eAtivo, estadoDoItem, hojeLocal, lerPadroes, mudancas, numeroSeguinte,
  pontuacao, prioridadeSugerida, similaridade, statusDoProjetoParaItem, sugerirProjetos, sugerirUsuario, validarAlteracao, validarNovoItem, validarPadroes,
} from "../src/lib/carteira/regras";
import { atribuirNumeros, lerArquivoCentral, planoDeImportacao, resumoResponsaveis } from "../src/lib/carteira/importar";
import type { ItemCarteira, LeituraProjeto } from "../src/lib/carteira/tipos";

const HOJE = "2026-06-15";

function item(sobra: Partial<ItemCarteira> = {}): ItemCarteira {
  return {
    id: "x", numero: 1, nome: "Item de teste", nomeCompleto: null, tipo: "PROJETO", area: null, tema: null, horizonte: "H1", prioridade: null, etapa: "EM_ANDAMENTO",
    situacao: null, standby: false, duvida: false, arquivado: false, responsavelId: "u1", prazo: "2026-12-31", proximoPasso: "Validar", proximoPassoData: "2026-06-30",
    precisa: null, resultadoEsperado: null, observacao: null, onde: null, bloqueio: null, impacto: null, urgencia: null, esforco: null, risco: null, ordem: 10,
    projectId: null, ultimaNota: null, atualizadoEm: "2026-06-01T10:00:00.000Z", ...sobra,
  };
}

function projeto(sobra: Partial<LeituraProjeto> = {}): LeituraProjeto {
  return {
    id: "p1", nome: "Projeto de teste", status: "EM_ANDAMENTO", inicio: "2026-01-01", fim: "2026-12-31", total: 10, feitas: 4, atrasadas: 0, bloqueadas: 0, percentual: 40,
    saude: { nivel: "NO_PRAZO", rotulo: "No prazo", motivos: [] }, equipe: "Equipe A", dono: "Pessoa A", ultimaAtualizacao: null, ...sobra,
  };
}

// ---------------------------------------------------------------------------------------------------- datas

test("dataIso aceita datas reais e recusa as que nao existem", () => {
  assert.equal(dataIso("2026-02-28"), "2026-02-28");
  assert.equal(dataIso("2026-02-30"), null);
  assert.equal(dataIso("30/02/2026"), null);
  assert.equal(dataIso("2026-06-15T13:45:00.000Z"), "2026-06-15");
  assert.equal(dataIso(new Date(Date.UTC(2026, 5, 15))), "2026-06-15");
  assert.equal(dataIso(123), null);
  assert.equal(dataIso(null), null);
});

test("datas: formato brasileiro, dias entre e o dia de hoje de quem olha", () => {
  assert.equal(dataBr("2026-06-15"), "15/06/2026");
  assert.equal(dataBr(null), "");
  assert.equal(diasEntre("2026-06-15", "2026-06-20"), 5);
  assert.equal(diasEntre("2026-06-20", "2026-06-15"), -5);
  assert.equal(hojeLocal(new Date(2026, 5, 15, 23, 59)), "2026-06-15");
});

// ---------------------------------------------------------------------------------------------------- pontuacao e prioridade sugerida

test("pontuacao pesa impacto 40, urgencia 30, risco 15 e facilidade 15", () => {
  assert.equal(pontuacao({ impacto: 5, urgencia: 5, esforco: 1, risco: 5 }), 100);
  assert.equal(pontuacao({ impacto: 3, urgencia: 3, esforco: 3, risco: 3 }), 60);
  assert.equal(pontuacao({ impacto: 1, urgencia: 1, esforco: 5, risco: 1 }), 20);
  assert.equal(pontuacao({ impacto: 5, urgencia: null, esforco: 1, risco: 5 }), null);
});

test("prioridade sugerida: 70 ou mais e' Alta, 50 ou mais e' Media, o resto Baixa", () => {
  assert.equal(prioridadeSugerida(70), "ALTA");
  assert.equal(prioridadeSugerida(69), "MEDIA");
  assert.equal(prioridadeSugerida(50), "MEDIA");
  assert.equal(prioridadeSugerida(49), "BAIXA");
  assert.equal(prioridadeSugerida(null), null);
});

test("ordem: prioridade, depois a ordem da fila, depois o numero", () => {
  const lista = [
    item({ numero: 3, prioridade: null, ordem: 1 }),
    item({ numero: 2, prioridade: "MEDIA", ordem: 5 }),
    item({ numero: 5, prioridade: "ALTA", ordem: 9 }),
    item({ numero: 4, prioridade: "ALTA", ordem: 9 }),
    item({ numero: 1, prioridade: "BAIXA", ordem: 1 }),
  ];
  assert.deepEqual(lista.sort(compararItens).map((i) => i.numero), [4, 5, 2, 1, 3]);
  assert.equal(numeroSeguinte([1, 2, 7]), 8);
  assert.equal(numeroSeguinte([]), 1);
});

// ---------------------------------------------------------------------------------------------------- estado do item

test("sem projeto ligado vale o que a coordenacao registrou", () => {
  const vencido = estadoDoItem(item({ prazo: "2026-06-01" }), undefined, HOJE);
  assert.equal(vencido.atrasado, true);
  assert.equal(vencido.doProjeto, false);
  assert.equal(estadoDoItem(item({ situacao: "BLOQUEADO" }), undefined, HOJE).bloqueado, true);
  assert.equal(estadoDoItem(item({ situacao: "EM_RISCO" }), undefined, HOJE).emRisco, true);
  assert.equal(estadoDoItem(item({ standby: true }), undefined, HOJE).standby, true);
  const concluido = estadoDoItem(item({ etapa: "CONCLUIDO", prazo: "2026-01-01", standby: true, situacao: "ATRASADO" }), undefined, HOJE);
  assert.equal(concluido.concluido, true);
  assert.equal(concluido.atrasado, false);
  assert.equal(concluido.standby, false);
});

test("com projeto ligado, o projeto manda no andamento", () => {
  const ligado = item({ etapa: "NAO_INICIADO", projectId: "p1" });
  assert.equal(estadoDoItem(ligado, projeto({ status: "CONCLUIDO" }), HOJE).concluido, true);
  assert.equal(estadoDoItem(ligado, projeto({ status: "PAUSADO" }), HOJE).standby, true);
  assert.equal(estadoDoItem(ligado, projeto({ status: "EM_ANDAMENTO" }), HOJE).etapa, "EM_ANDAMENTO");
  assert.equal(estadoDoItem(ligado, projeto({ status: "PLANEJADO" }), HOJE).etapa, "NAO_INICIADO");
  assert.equal(estadoDoItem(ligado, projeto({ saude: { nivel: "ATRASADO", rotulo: "Atrasado", motivos: [] } }), HOJE).atrasado, true);
  assert.equal(estadoDoItem(ligado, projeto({ saude: { nivel: "ATENCAO", rotulo: "Atenção", motivos: [] } }), HOJE).emRisco, true);
  assert.equal(estadoDoItem(ligado, projeto({ bloqueadas: 2 }), HOJE).bloqueado, true);
  assert.equal(estadoDoItem(ligado, projeto(), HOJE).doProjeto, true);
  // sem prazo proprio, vale o fim do projeto
  assert.equal(estadoDoItem(item({ prazo: null }), projeto({ fim: "2026-03-01" }), HOJE).atrasado, true);
  // o que a coordenacao marcou a mao nao vale quando o projeto diz outra coisa
  assert.equal(estadoDoItem(item({ situacao: "ATRASADO", projectId: "p1" }), projeto(), HOJE).atrasado, false);
});

test("ativo precisa de horizonte e nao pode estar em duvida, parado, concluido ou arquivado", () => {
  const bom = item();
  assert.equal(eAtivo(bom, estadoDoItem(bom, undefined, HOJE)), true);
  for (const fora of [item({ horizonte: null }), item({ duvida: true }), item({ standby: true }), item({ etapa: "CONCLUIDO" }), item({ arquivado: true })]) {
    assert.equal(eAtivo(fora, estadoDoItem(fora, undefined, HOJE)), false);
  }
});

// ---------------------------------------------------------------------------------------------------- funil de pendencias

test("contagens: cada pendencia conta so' quem deve entrar nela", () => {
  const itens = [
    item({ id: "a", numero: 1 }),
    item({ id: "b", numero: 2, responsavelId: null, prazo: null, proximoPasso: null }),
    item({ id: "c", numero: 3, horizonte: null }),
    item({ id: "d", numero: 4, duvida: true, horizonte: null }),
    item({ id: "e", numero: 5, standby: true }),
    item({ id: "f", numero: 6, etapa: "CONCLUIDO" }),
    item({ id: "g", numero: 7, proximoPassoData: "2026-06-01" }),
    item({ id: "h", numero: 8, tipo: "MELHORIA" }),
    item({ id: "i", numero: 9, arquivado: true }),
    item({ id: "j", numero: 10, projectId: "p1" }),
  ];
  const c = contagens(itens, { p1: projeto() }, HOJE);
  assert.equal(c.total, 9);
  assert.equal(c.arquivados, 1);
  assert.equal(c.concluidos, 1);
  assert.equal(c.ativos, 5);
  assert.equal(c.emAndamento, 7);
  assert.equal(c.standby, 1);
  assert.equal(c.duvida, 1);
  assert.equal(c.triagem, 1);
  assert.equal(c.semResponsavel, 1);
  assert.equal(c.semPrazo, 1);
  assert.equal(c.semProximoPasso, 1);
  assert.equal(c.passoAtrasado, 1);
  assert.equal(c.atrasados, 0);
  assert.equal(c.ligados, 1);
  // "levar ao app": ativo, do tipo projeto e ainda sem projeto (a melhoria e o ja ligado ficam de fora)
  assert.equal(c.paraLevar, 3);
  assert.equal(c.filtros.todos, 8);
});

test("o prazo do projeto ligado conta como prazo do item", () => {
  const c = contagens([item({ prazo: null, projectId: "p1" })], { p1: projeto({ fim: "2026-12-31" }) }, HOJE);
  assert.equal(c.semPrazo, 0);
  const sem = contagens([item({ prazo: null, projectId: "p1" })], { p1: projeto({ fim: null }) }, HOJE);
  assert.equal(sem.semPrazo, 1);
});

// ---------------------------------------------------------------------------------------------------- validacao do que a tela envia

test("validarAlteracao limpa, converte e aceita limpar um campo", () => {
  const r = validarAlteracao({ nome: "  Novo   nome ", horizonte: "h2", prioridade: "média", prazo: "2026-09-01", proximoPasso: "", impacto: 4, standby: true, responsavelId: null });
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual(r.dados, { nome: "Novo nome", horizonte: "H2", prioridade: "MEDIA", prazo: "2026-09-01", proximoPasso: null, impacto: 4, standby: true, responsavelId: null });
  const limpar = validarAlteracao({ horizonte: null, prazo: null, impacto: null });
  assert.equal(limpar.ok, true);
  if (limpar.ok) assert.deepEqual(limpar.dados, { horizonte: null, prazo: null, impacto: null });
});

test("validarAlteracao recusa campo desconhecido, texto vazio, data e numero invalidos", () => {
  const ruim = validarAlteracao({ nome: "", prazo: "31/12/2026", impacto: 9, horizonte: "H9", campoInventado: 1, standby: "sim" });
  assert.equal(ruim.ok, false);
  if (!ruim.ok) assert.equal(ruim.erros.length, 6);
  assert.equal(validarAlteracao(null).ok, false);
  assert.equal(validarAlteracao([]).ok, false);
  assert.equal(validarAlteracao({ nome: "x".repeat(151) }).ok, false);
  assert.equal(validarAlteracao({ impacto: 2.5 }).ok, false);
  assert.equal(validarAlteracao({ responsavelId: "a b" }).ok, false);
  assert.equal(validarNovoItem({ tipo: "ROTINA" }).ok, false);
  const novo = validarNovoItem({ nome: "Rotina mensal", tipo: "rotina" });
  assert.equal(novo.ok, true);
  if (novo.ok) assert.equal(novo.dados.tipo, "ROTINA");
});

test("aplicarEfeitos: classificar tira da duvida e concluir tira do stand by", () => {
  const atual = { etapa: "EM_ANDAMENTO" as const, standby: false };
  assert.deepEqual(aplicarEfeitos(atual, { horizonte: "H1" }), { horizonte: "H1", duvida: false });
  assert.deepEqual(aplicarEfeitos(atual, { horizonte: "H1", duvida: true }), { horizonte: "H1", duvida: true });
  assert.deepEqual(aplicarEfeitos({ etapa: "EM_ANDAMENTO", standby: true }, { etapa: "CONCLUIDO" }), { etapa: "CONCLUIDO", standby: false, situacao: null });
  assert.deepEqual(aplicarEfeitos({ etapa: "CONCLUIDO", standby: false }, { standby: true }), { standby: false });
});

// ---------------------------------------------------------------------------------------------------- historico

test("mudancas lista so' o que mudou, com texto legivel", () => {
  const nomes: Record<string, string> = { u1: "Ana", u2: "Bruno" };
  const antes = { horizonte: "H1", prioridade: null, responsavelId: "u1", prazo: "2026-12-31", standby: false, nome: "A", impacto: 3 };
  const lista = mudancas(antes, { horizonte: "H2", prioridade: "ALTA", responsavelId: "u2", prazo: "2026-12-31", standby: false, nome: "A", impacto: 5 }, (id) => nomes[id] ?? null);
  assert.deepEqual(lista, [
    { campo: "horizonte", de: "H1", para: "H2" },
    { campo: "prioridade", de: null, para: "Alta" },
    { campo: "responsável", de: "Ana", para: "Bruno" },
  ]);
  assert.deepEqual(mudancas({ prazo: null }, { prazo: "2026-07-01" }, () => null), [{ campo: "prazo", de: null, para: "01/07/2026" }]);
  assert.deepEqual(mudancas({ responsavelId: "u9" }, { responsavelId: null }, () => null), [{ campo: "responsável", de: "(pessoa removida)", para: null }]);
});

// ---------------------------------------------------------------------------------------------------- ligacao com o projeto do app

test("o projeto criado nasce com o status que o item tem", () => {
  assert.equal(statusDoProjetoParaItem({ etapa: "CONCLUIDO", standby: false }), "CONCLUIDO");
  assert.equal(statusDoProjetoParaItem({ etapa: "EM_ANDAMENTO", standby: true }), "PAUSADO");
  assert.equal(statusDoProjetoParaItem({ etapa: "EM_FINALIZACAO", standby: false }), "EM_ANDAMENTO");
  assert.equal(statusDoProjetoParaItem({ etapa: "NAO_INICIADO", standby: false }), "PLANEJADO");
});

test("a descricao do projeto leva o resultado esperado e a origem, sem repetir o nome", () => {
  assert.equal(
    descricaoDoProjeto({ numero: 7, nome: "Painel", nomeCompleto: "painel", resultadoEsperado: "Menos retrabalho", precisa: null }),
    "Resultado esperado: Menos retrabalho\nOrigem: Carteira de projetos, item nº 7.",
  );
  assert.equal(
    descricaoDoProjeto({ numero: 8, nome: "Painel", nomeCompleto: "Painel de acompanhamento", resultadoEsperado: null, precisa: "Acesso ao banco" }),
    "Painel de acompanhamento\nPrecisa de: Acesso ao banco\nOrigem: Carteira de projetos, item nº 8.",
  );
});

test("sugerirProjetos acha o projeto parecido e ignora o que nao tem nada a ver", () => {
  const projetos = [{ id: "1", name: "Painel de metas do núcleo" }, { id: "2", name: "Controle de frota" }, { id: "3", name: "Painel de metas" }];
  const r = sugerirProjetos({ nome: "Painel de Metas", nomeCompleto: null }, projetos);
  assert.deepEqual(r.map((x) => x.projeto.id), ["3", "1"]);
  assert.equal(similaridade("Controle de frota", "Painel de metas"), 0);
  assert.deepEqual(sugerirProjetos({ nome: "Algo sem relacao", nomeCompleto: null }, projetos), []);
  // o nome completo tambem conta
  assert.equal(sugerirProjetos({ nome: "PM", nomeCompleto: "Controle de frota" }, projetos)[0]?.projeto.id, "2");
});

test("sugerirUsuario so' sugere quando ha uma unica pessoa com aquele primeiro nome", () => {
  const us = [{ id: "u1", name: "Ana Souza" }, { id: "u2", name: "Bruno Lima" }, { id: "u3", name: "Ana Maria Costa" }];
  assert.equal(sugerirUsuario("bruno", us), "u2");
  assert.equal(sugerirUsuario("BRUNO", us), "u2");
  assert.equal(sugerirUsuario("ana", us), null);
  assert.equal(sugerirUsuario("carlos", us), null);
  assert.equal(sugerirUsuario("", us), null);
});

// ---------------------------------------------------------------------------------------------------- padroes do "Virar projeto"

test("padroes: leitura tolerante e validacao", () => {
  const vazio = { codccu: null, teamId: null, nucleoId: null };
  assert.deepEqual(lerPadroes(null), vazio);
  assert.deepEqual(lerPadroes("lixo{"), vazio);
  assert.deepEqual(lerPadroes(JSON.stringify({ codccu: "123", teamId: "t1", nucleoId: 5 })), { codccu: "123", teamId: "t1", nucleoId: null });
  assert.deepEqual(lerPadroes(JSON.stringify({ codccu: "12a" })), vazio);
  assert.equal(validarPadroes({ codccu: "12a" }).ok, false);
  assert.equal(validarPadroes({ teamId: "a b" }).ok, false);
  assert.equal(validarPadroes(null).ok, false);
  const ok = validarPadroes({ codccu: "123", teamId: "", nucleoId: "n1" });
  assert.equal(ok.ok, true);
  if (ok.ok) assert.deepEqual(ok.dados, { codccu: "123", teamId: null, nucleoId: "n1" });
});

// ---------------------------------------------------------------------------------------------------- arquivo da Central

const CENTRAL = [
  { id: "i01", n: 1, nome: "Projeto Alfa", completo: "Projeto Alfa completo", tipo: "Projeto", etapa: "Concluído", status: "Concluído", grupo: "Tema X", horizonte: "H1", ordem: 10, resp: "Ana", area: "Area 1", obs: "uma observação" },
  { id: "i02", n: 2, nome: "Projeto Beta", tipo: "Melhoria", etapa: "Em andamento", status: "Pausado", horizonte: "H2", prioridade: "Média", resp: "bruno", ordem: 20, sprint: "S3", horas: 12 },
  {
    id: "i03", n: 3, nome: "Projeto Gama", etapa: "Não iniciado", duvida: true, ordem: 30, status: "Em risco", proximo: "Ligar para o fornecedor", proximoData: "2026-07-01", prazo: "2026-08-15",
    impacto: 4, urgencia: 3, esforco: 2, risco: 1, objetivo: "Reduzir erro", precisa: "Acesso", onde: "Planilha X", bloqueio: "Aguardando", resp: "ana",
  },
];

test("lerArquivoCentral traduz os campos da Central para os da Carteira", () => {
  const r = lerArquivoCentral(JSON.stringify(CENTRAL));
  assert.equal(r.itens.length, 3);
  assert.deepEqual(r.avisos, []);
  const [a, b, c] = r.itens;
  assert.equal(a.origem, "central:i01");
  assert.equal(a.numero, 1);
  assert.equal(a.etapa, "CONCLUIDO");
  assert.equal(a.situacao, null);
  assert.equal(a.standby, false);
  assert.equal(a.tipo, "PROJETO");
  assert.equal(a.tema, "Tema X");
  assert.equal(a.nomeCompleto, "Projeto Alfa completo");
  assert.equal(a.horizonte, "H1");
  assert.equal(a.respChave, "ana");
  assert.equal(a.observacao, "uma observação");
  assert.equal(a.area, "Area 1");
  assert.equal(a.extra, null);
  assert.equal(b.standby, true);
  assert.equal(b.etapa, "EM_ANDAMENTO");
  assert.equal(b.prioridade, "MEDIA");
  assert.equal(b.tipo, "MELHORIA");
  assert.deepEqual(b.extra, { sprint: "S3", horas: 12 });
  assert.equal(c.etapa, "NAO_INICIADO");
  assert.equal(c.duvida, true);
  assert.equal(c.situacao, "EM_RISCO");
  assert.equal(c.proximoPasso, "Ligar para o fornecedor");
  assert.equal(c.proximoPassoData, "2026-07-01");
  assert.equal(c.prazo, "2026-08-15");
  assert.deepEqual([c.impacto, c.urgencia, c.esforco, c.risco], [4, 3, 2, 1]);
  assert.equal(c.resultadoEsperado, "Reduzir erro");
  assert.equal(c.precisa, "Acesso");
  assert.equal(c.onde, "Planilha X");
  assert.equal(c.bloqueio, "Aguardando");
});

test("lerArquivoCentral aceita objeto com items e conceitos, e uma linha por item", () => {
  const obj = lerArquivoCentral(JSON.stringify({ items: CENTRAL, conceitos: [{ id: "c01", titulo: "T", corpo: "C" }, { id: "c02", titulo: "U", corpo: "D" }] }));
  assert.equal(obj.itens.length, 3);
  assert.equal(obj.conceitos, 2);
  const linhas = lerArquivoCentral('\uFEFF{"id":"x1","nome":"Um"}\n{"id":"x2","nome":"Dois"}\nnao e json\n{"categoria":"Scrum","titulo":"T","corpo":"C"}');
  assert.equal(linhas.itens.length, 2);
  assert.equal(linhas.conceitos, 1);
  assert.equal(linhas.avisos.length, 1);
  const unico = lerArquivoCentral(JSON.stringify({ id: "u1", nome: "Item solto" }));
  assert.equal(unico.itens.length, 1);
});

test("lerArquivoCentral avisa e segue quando o arquivo tem problemas", () => {
  assert.deepEqual(lerArquivoCentral("   ").itens, []);
  const lixo = lerArquivoCentral("isto nao e json");
  assert.equal(lixo.itens.length, 0);
  assert.ok(lixo.avisos.length > 0);
  const misto = lerArquivoCentral(JSON.stringify([{ id: "a", nome: "" }, { id: "b", nome: "Bom", prazo: "2026-02-31", horizonte: "H7", tipo: "Coisa" }, { id: "b", nome: "Repetido" }, 5]));
  assert.equal(misto.itens.length, 1);
  assert.equal(misto.itens[0].nome, "Bom");
  assert.equal(misto.itens[0].prazo, null);
  assert.equal(misto.itens[0].horizonte, null);
  assert.equal(misto.itens[0].tipo, "PROJETO");
  assert.ok(misto.avisos.length >= 5);
  const numero = lerArquivoCentral(JSON.stringify("so um texto"));
  assert.equal(numero.itens.length, 0);
  assert.ok(numero.avisos.length > 0);
});

test("atribuirNumeros mantem o numero livre e da o seguinte ao repetido ou ocupado", () => {
  const base = lerArquivoCentral(JSON.stringify([{ id: "a", n: 5, nome: "A" }, { id: "b", n: 5, nome: "B" }, { id: "c", nome: "C" }, { id: "d", n: 2, nome: "D" }])).itens;
  assert.deepEqual(atribuirNumeros(base, new Set([2])).map((i) => i.numero), [5, 6, 7, 8]);
});

test("planoDeImportacao nao repete quem ja foi importado e numera o resto", () => {
  const todos = lerArquivoCentral(JSON.stringify(CENTRAL)).itens;
  const plano = planoDeImportacao(todos, new Set(["central:i01"]), new Set([1, 2, 3]));
  assert.equal(plano.jaExistem, 1);
  assert.deepEqual(plano.novos.map((n) => n.numero), [4, 5]);
  const tudo = planoDeImportacao(todos, new Set(), new Set());
  assert.equal(tudo.jaExistem, 0);
  assert.deepEqual(tudo.novos.map((n) => n.numero), [1, 2, 3]);
  assert.equal(planoDeImportacao(todos, new Set(["central:i01", "central:i02", "central:i03"]), new Set([1, 2, 3])).novos.length, 0);
});

test("resumoResponsaveis conta por chave, do maior para o menor", () => {
  const r = lerArquivoCentral(JSON.stringify([{ id: "a", nome: "A", resp: "Ana" }, { id: "b", nome: "B", resp: "bruno" }, { id: "c", nome: "C", resp: "ANA" }, { id: "d", nome: "D" }])).itens;
  assert.deepEqual(resumoResponsaveis(r), [{ chave: "ana", quantidade: 2 }, { chave: "bruno", quantidade: 1 }]);
});
