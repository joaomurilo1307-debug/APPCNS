import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { MODULOS, PERFIS_PRONTOS } from "../src/lib/acesso/catalogo";
import { CENTROS } from "../src/lib/areas";
import { chaveNome, escolherPorPalavra, escolherUsuario } from "../prisma/achar-usuario";

const dados = JSON.parse(fs.readFileSync(path.join(process.cwd(), "prisma", "data", "acessos_iniciais.json"), "utf-8"));
const idsDoCatalogo = MODULOS.filter((m) => m.grupo !== "admin").map((m) => m.id as string);

test("seed de acessos: lista de modulos do seed = catalogo (sem os de administracao)", () => {
  assert.deepEqual([...dados.todosOsModulos].sort(), [...idsDoCatalogo].sort());
});

test("seed de acessos: perfis do seed iguais aos perfis prontos do painel", () => {
  const catalogo = (id: string) => PERFIS_PRONTOS.find((p) => p.id === id)!.modulos as string[];
  assert.deepEqual([...dados.perfis.visao_total].sort(), [...catalogo("visao_total")].sort());
  assert.deepEqual([...dados.perfis.membro_projetos].sort(), [...catalogo("membro_projetos")].sort());
  const restritos = MODULOS.filter((m) => m.grupo === "financeiro").map((m) => m.id as string);
  assert.deepEqual([...dados.perfis.financeiro].sort(), [...restritos].sort(), "financeiro = todo o grupo financeiro restrito");
});

test("seed de acessos: perfis de nucleo iguais ao painel; coordenacao financeira = gestao + todo o financeiro, sem contratos", () => {
  const catalogo = (id: string) => PERFIS_PRONTOS.find((p) => p.id === id)!.modulos as string[];
  assert.deepEqual([...dados.perfis.gerente_nucleo].sort(), [...catalogo("gerente_nucleo")].sort());
  assert.deepEqual([...dados.perfis.coordenador_nucleo].sort(), [...catalogo("coordenador_nucleo")].sort());
  const cf = dados.perfis.coordenacao_financeira as string[];
  for (const m of dados.perfis.financeiro) assert.ok(cf.includes(m), `coordenacao financeira precisa de ${m}`);
  const julimar = dados.pessoas.find((p: any) => p.palavraNoNome === "JULIMAR");
  assert.equal(julimar.perfil, "coordenacao_financeira");
  assert.deepEqual([...julimar.bloquear].sort(), ["contratos", "custos", "medicao", "previsao", "p0"].sort());
  for (const m of julimar.bloquear) assert.ok(!cf.includes(m), `${m} nao pode estar liberado`);
  for (const perfil of ["gerente_nucleo", "coordenador_nucleo"]) for (const m of ["programacao_pagamento", "pagamentos_itau", "conferencia_oc", "aprovacoes_oc_todas"]) assert.ok(!dados.perfis[perfil].includes(m), `${perfil} nao pode ter ${m}`);
});

test("seed de acessos: marca por pessoa e perfil (a Claudia recebe tres aplicacoes sem se confundirem)", () => {
  const marcas = dados.pessoas.map((p: any) => `${p.chapa}${p.marca ? "." + p.marca : ""}`);
  assert.equal(new Set(marcas).size, marcas.length);
  assert.equal(dados.pessoas.filter((p: any) => p.chapa === "46").length, 3, "financeiro, gerente de nucleo e completo");
});

test("seed de acessos: nenhuma chapa repetida sem marca e todo perfil existe", () => {
  const chapas = dados.pessoas.map((p: any) => `${p.chapa}${p.marca ?? ""}`);
  assert.equal(new Set(chapas).size, chapas.length);
  for (const p of dados.pessoas) assert.ok(dados.perfis[p.perfil], `perfil ${p.perfil}`);
});

test("seed: so' o financeiro tem as telas de pagamento; Denise (visao total) e membros nao", () => {
  const pag = ["programacao_pagamento", "pagamentos_itau", "conferencia_oc"];
  for (const perfil of ["visao_total", "membro_projetos"]) for (const m of pag) assert.ok(!dados.perfis[perfil].includes(m), `${perfil} nao pode ter ${m}`);
});

test("achar usuario: nome completo unico, nome curto cadastrado, e duvida devolve null", () => {
  const us = [
    { id: "1", name: "Renata Marinho" },
    { id: "2", name: "Gabriel Furst" },
    { id: "3", name: "Gabriel Silva" },
    { id: "4", name: "André Peres" },
    { id: "5", name: "Andre Carreira Bruinje" },
  ];
  assert.deepEqual(escolherUsuario(us, "RENATA REIS MARINHO"), { id: "1", via: "nome-curto" });
  assert.deepEqual(escolherUsuario(us, "GABRIEL FURST FARIA"), { id: "2", via: "nome-curto" });
  assert.deepEqual(escolherUsuario(us, "ANDRE SILVA PERES"), { id: "4", via: "nome-curto" });
  assert.equal(escolherUsuario(us, "GABRIEL TAYLOR SATURNINO LUIZ"), null, "so' o primeiro nome igual nao basta");
  assert.equal(escolherUsuario([...us, { id: "6", name: "Renata M" }], "RENATA REIS MARINHO")?.id, "1");
  assert.equal(escolherUsuario([{ id: "7", name: "Maria Silva" }, { id: "8", name: "MARIA SILVA" }], "Maria Silva"), null, "nome igual repetido: nao chuta");
  assert.equal(chaveNome("João  Murilo"), "JOAO MURILO");
});

test("seed de acessos: acesso completo so' para as 6 pessoas indicadas; pagamento so' em financeiro, completo e coordenacao financeira", () => {
  // custo_pessoal (remuneracao) nunca vai por perfil: so' pessoa a pessoa, pelo seed proprio (prisma/seed-acesso-custo-pessoal.ts)
  assert.deepEqual([...dados.perfis.completo].sort(), [...dados.todosOsModulos].filter((m: string) => m !== "custo_pessoal").sort());
  for (const [perfil, modulos] of Object.entries(dados.perfis as Record<string, string[]>)) assert.ok(!modulos.includes("custo_pessoal"), `perfil ${perfil} nao pode ter custo_pessoal`);
  const completos = dados.pessoas.filter((p: any) => p.perfil === "completo").map((p: any) => p.chapa).sort();
  assert.deepEqual(completos, ["1", "2", "2074", "2155", "2174", "46"].sort());
  const pag = ["programacao_pagamento", "pagamentos_itau", "conferencia_oc"];
  for (const [perfil, mods] of Object.entries(dados.perfis) as [string, string[]][]) {
    const temPagamento = pag.some((m) => mods.includes(m));
    assert.equal(temPagamento, ["financeiro", "completo", "coordenacao_financeira"].includes(perfil), `perfil ${perfil}`);
  }
  // Bruno e Samara: visao_total sem "ver todos os contratos" (o Joao escolhe os contratos no painel)
  for (const chapa of ["23", "25"]) {
    const e = dados.pessoas.find((p: any) => p.chapa === chapa && p.perfil === "visao_total");
    assert.ok(e && e.verTodosContratos === undefined && e.escopoProjetos === "PROPRIOS", `chapa ${chapa}`);
  }
});

test("achar por palavra: so' quando ha um unico cadastro com a palavra (caso Julimar/Monica)", () => {
  assert.deepEqual(escolherPorPalavra([{ id: "1", name: "Julimar Santos" }, { id: "2", name: "Renata Marinho" }], "JULIMAR"), { id: "1", via: "palavra" });
  assert.equal(escolherPorPalavra([{ id: "1", name: "Julimar Santos" }, { id: "2", name: "Julimar Alves" }], "JULIMAR"), null);
  assert.equal(escolherPorPalavra([{ id: "2", name: "Renata Marinho" }], "JULIMAR"), null);
});

test("seed de acessos: quem decide contestacoes de custo = Monica (e-mail monica.oliveira, o do Outlook) e o Joao; so' esse modulo", () => {
  assert.deepEqual(dados.perfis.revisor_contestacao, ["contestacoes_custo"]);
  const revisores = dados.pessoas.filter((p: any) => p.perfil === "revisor_contestacao");
  assert.ok(!revisores.some((p: any) => p.palavraNoNome === "JULIMAR"), "o usuario do Julimar (quem saiu) nao e' revisor; so' o login da Monica no Senior era dele");
  assert.ok(revisores.some((p: any) => p.emailPrefixo === "monica.oliveira"));
  assert.equal(dados.configuracoes["contestacoes.emails"], "monica.oliveira@consominas.com.br");
  assert.ok(revisores.some((p: any) => p.chapa === "2074"));
  for (const perfil of ["financeiro", "completo", "coordenacao_financeira"]) assert.ok(dados.perfis[perfil].includes("contestacoes_custo"), perfil);
  for (const perfil of ["visao_total", "membro_projetos", "gerente_nucleo", "coordenador_nucleo"]) assert.ok(!dados.perfis[perfil].includes("contestacoes_custo"), perfil);
});

test("seed de acessos: Cris (Cristina Azevedo Gomes) recebe so' contratos e Aprovacoes de OC (as dela), sem nenhuma tela de pagamento", () => {
  assert.deepEqual([...dados.perfis.contratos_oc].sort(), ["aprovacoes_oc", "contratos", "custos", "medicao", "p0", "previsao"]);
  const cris = dados.pessoas.find((p: any) => p.chapa === "1085");
  assert.equal(cris.perfil, "contratos_oc");
  assert.equal(cris.verTodosContratos, undefined, "os contratos dela o Joao escolhe no painel");
  assert.ok(!("bloquearOutros" in cris), "o resto das telas dela continua como estava");
});

test("seed de acessos: Breno e Bruno veem so' os projetos deles (criados ou adicionados), com o login do Senior vinculado e sem mexer nas telas", () => {
  const escopos = dados.pessoas.filter((p: any) => p.marca === "projetos-proprios");
  assert.deepEqual(escopos.map((p: any) => [p.chapa, p.escopoProjetos]).sort(), [["16", "PROPRIOS"], ["23", "PROPRIOS"]]);
  assert.deepEqual(dados.perfis.so_visao_projetos, [], "so mexe na visao, nunca nas telas ja ajustadas no painel");
  const vinculos = dados.pessoas.filter((p: any) => p.marca === "senior-vinculo");
  assert.deepEqual(vinculos.map((p: any) => [p.chapa, p.senior]).sort(), [["16", ["58"]], ["23", ["54"]]]);
  const bruno = vinculos.find((p: any) => p.chapa === "23");
  assert.equal(bruno.verTodosContratos, false, "Bruno ve so' os contratos que o Joao marcar");
  const breno = dados.pessoas.filter((p: any) => p.chapa === "16" && p.marca !== "visao");
  for (const p of breno) assert.equal(p.verTodosContratos, undefined, "os contratos do Breno nao mudam");
  for (const p of dados.pessoas) for (const c of p.senior ?? []) assert.match(c, /^\d+$/, "codigo do Senior e' numerico");
});

test("seed de acessos: Bruno recebe os 24 centros de custo em que aprova como coordenacao/gerencia no Senior (so' soma, sem tela nem visao)", () => {
  const e = dados.pessoas.find((p: any) => p.chapa === "23" && p.marca === "contratos-alcada");
  assert.equal(e.perfil, "so_visao_projetos");
  assert.equal(e.contratos.length, 24);
  assert.equal(new Set(e.contratos).size, 24, "sem repetidos");
  for (const c of e.contratos) assert.match(c, /^\d+$/);
  assert.equal(e.escopoProjetos, undefined);
  assert.equal(e.verTodosContratos, undefined);
});

test("achar usuario: primeiro nome abreviado no cadastro (Cris x Cristina) vale, mas so' com o resto do nome batendo e unico", () => {
  const us = [{ id: "1", name: "Cris Gomes" }, { id: "2", name: "Carlos Gomes" }];
  assert.deepEqual(escolherUsuario(us, "CRISTINA AZEVEDO GOMES"), { id: "1", via: "nome-curto" });
  assert.equal(escolherUsuario([{ id: "1", name: "Cris Silva" }], "CRISTINA AZEVEDO GOMES"), null, "sobrenome diferente nao vale");
  assert.equal(escolherUsuario([{ id: "1", name: "Cris Gomes" }, { id: "2", name: "Cristi Gomes" }], "CRISTINA AZEVEDO GOMES"), null, "dois candidatos: nao chuta");
  assert.equal(escolherUsuario([{ id: "1", name: "Cris Gomes" }, { id: "2", name: "Cristiane Gomes" }], "CRISTINA AZEVEDO GOMES")?.id, "1", "Cristiane nao e' abreviacao de Cristina");
  assert.equal(escolherUsuario([{ id: "1", name: "Ca Gomes" }], "CRISTINA AZEVEDO GOMES"), null, "abreviacao com menos de 3 letras nao vale");
});

test("seed de acessos (10/12/2026): Geiziane so' Engenharia e sem financeiro nem custo de pessoal; Mariana (coordenadora) so' Custo por centro de custo e P0 de custo; Juan e Luigi so' Projetos; contratos da engenharia", () => {
  const pessoa = (chapa: string) => dados.pessoas.find((p: any) => p.chapa === chapa);
  const financeiros = MODULOS.filter((m) => m.grupo === "financeiro").map((m) => m.id as string);
  const pagamento = ["programacao_pagamento", "pagamentos_itau", "conferencia_oc"];

  const geizi = pessoa("GMATIAS");
  const perfilG = dados.perfis[geizi.perfil] as string[];
  assert.equal(geizi.emailPrefixo, "gmatias@");
  assert.equal(geizi.verTodosContratos, false, "nao ve todos os custos: so' os contratos da lista");
  for (const m of [...financeiros, "custo_pessoal", "aprovacoes_oc"]) assert.ok(!perfilG.includes(m), `o perfil da Geiziane nao libera ${m}`);
  for (const m of [...financeiros, "custo_pessoal"]) assert.ok(geizi.bloquear.includes(m), `${m} fica bloqueado de forma explicita para a Geiziane`);
  for (const m of ["projetos", "tarefas", "sprint", "gantt", "equipes", "nucleos", "relatorios", "contratos", "custos", "medicao", "previsao", "p0"]) assert.ok(perfilG.includes(m), `a Geiziane ve ${m}`);
  const engenharia = CENTROS.filter((c) => c.area === "ENGENHARIA").map((c) => c.ccu).sort();
  assert.deepEqual([...geizi.contratos].sort(), engenharia, "so' os centros da area Engenharia: nem um a mais, nem um a menos");
  assert.equal(geizi.contratosMesmoSemFicha, true, "centros novos ou antigos sem custo lido tambem entram");

  // contratos do time da engenharia (pedido do Joao): AGA (7 centros), Jaguar (5), MRN 4337 (102335) e MRN 4343 (102345)
  const doTime = ["102185", "102195", "102205", "140", "150", "160", "170", "102415", "102425", "102475", "102485", "102495", "102335", "102345"].sort();

  const mariana = pessoa("MARIANA.SILVA");
  const perfilM = dados.perfis[mariana.perfil] as string[];
  assert.deepEqual([...mariana.contratos].sort(), doTime);
  assert.deepEqual([...perfilM].sort(), ["custos", "p0"], "coordenadora: so' Custo por centro de custo e o P0 de custo, nada alem");
  assert.equal(mariana.bloquearOutros, true);
  assert.equal(mariana.verTodosContratos, false);
  assert.equal(mariana.contratosMesmoSemFicha, true);
  for (const m of dados.todosOsModulos.filter((x: string) => !perfilM.includes(x))) assert.ok(MODULOS.some((d) => d.id === m), `${m} (bloqueado para a Mariana) existe no catalogo`);
  for (const m of ["projetos", "contratos", "medicao", "previsao", "minhas_ocs", "custo_pessoal", ...pagamento]) assert.ok(dados.todosOsModulos.includes(m) && !perfilM.includes(m), `${m} fica bloqueado para a Mariana`);

  assert.equal(pessoa("JUAN.QUEIROZ"), undefined, "Juan fica so' com a conta administrativoaga");
  for (const chapa of ["ADMINISTRATIVOAGA", "LUIGI.CAMPOS", "THALITA.COSTA"]) {
    const p = pessoa(chapa);
    assert.equal(p.perfil, "membro_projetos");
    assert.equal(p.bloquearOutros, true);
    assert.equal(p.verTodosContratos, false);
    assert.equal(p.contratosMesmoSemFicha, true);
    assert.deepEqual([...p.contratos].sort(), doTime);
    assert.match(p.emailPrefixo, /^[a-z.]+@$/, "prefixo com o @: so' esse e-mail, nao um parecido");
    for (const m of ["minhas_ocs", "contratos", "custos", "medicao", "previsao", "p0", "custo_pessoal", ...pagamento]) assert.ok(dados.todosOsModulos.includes(m) && !dados.perfis.membro_projetos.includes(m), `${m} fica bloqueado para ${chapa}`);
  }
  // o time entra no nucleo ADM ENGENHARIA (pedido do Joao, 10/12/2026): o nome tem que existir na lista dos nucleos ADM e a conta e' achada pelo e-mail
  const nucleosAdm = JSON.parse(fs.readFileSync(path.join(process.cwd(), "prisma", "data", "nucleos_adm_listagem.json"), "utf-8")) as { name: string }[];
  for (const chapa of ["MARIANA.SILVA", "ADMINISTRATIVOAGA", "LUIGI.CAMPOS", "THALITA.COSTA"]) {
    const p = pessoa(chapa);
    assert.equal(p.nucleo, "ADM ENGENHARIA", `${chapa} entra no nucleo ADM ENGENHARIA`);
    assert.ok(nucleosAdm.some((n) => n.name === p.nucleo), "o nucleo existe na lista dos nucleos ADM");
    assert.ok(p.emailPrefixo.endsWith("@"), "a conta do nucleo e' achada por e-mail exato");
  }
  // Thalita (admitida em 03/11/2026, depois da importacao do Senior): ainda nao tem conta, entao o seed cria; so' ela tem "criar"
  assert.deepEqual(dados.pessoas.filter((p: any) => p.criar).map((p: any) => p.chapa), ["THALITA.COSTA"]);
  const thalita = pessoa("THALITA.COSTA");
  assert.ok(thalita.criar.email.startsWith(thalita.emailPrefixo), "a conta criada e' achada pelo mesmo prefixo de e-mail");
  assert.match(thalita.criar.email, /^[a-z.]+@consominas\.com\.br$/);
  assert.match(thalita.criar.matriculaSenior, /^\d+$/, "matricula da folha: so' numeros");
  assert.ok(thalita.criar.nome.trim().split(/\s+/).length >= 2, "nome completo");
  // a tela Contestacoes (menu e pagina) some so' para a Mariana (pedido do Joao, 10/12/2026); a Geiziane e os demais continuam vendo
  assert.equal(dados.configuracoes["menu.ocultar.contestacoes"], "mariana.silva@");
  assert.ok(!dados.configuracoes["menu.ocultar.contestacoes"].includes("gmatias"));
  for (const centro of [...geizi.contratos, ...doTime]) assert.ok(CENTROS.some((c) => c.ccu === centro), `centro ${centro} existe na lista oficial`);
  for (const centro of doTime) assert.ok(geizi.contratos.includes(centro), `a Geiziane (diretora) tem todos os contratos do time: ${centro}`);
});
