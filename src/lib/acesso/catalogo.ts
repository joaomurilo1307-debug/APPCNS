// Catalogo dos MODULOS do sistema e a regra UNICA de quem entra em cada um.
//
// Decisao do Joao (22/10/2026): o financeiro (pagamentos, SISPAG, conferencia de OC, programacao...) so' e' acessado por pessoas
// NOMEADAS (time financeiro), nunca por papel. Os demais modulos continuam valendo pelo papel, como sempre, e o ADMIN pode liberar ou
// bloquear qualquer modulo para uma pessoa (tela Usuarios > Acesso).
//
// Regra (moduloPermitido):
//   1. ADMIN entra em tudo (menos nos modulos EXCLUSIVOS, que exigem liberacao gravada ate para ADMIN).
//   2. Se ha uma liberacao/bloqueio gravado para a pessoa naquele modulo, vale ele.
//   3. Modulo RESTRITO sem liberacao: bloqueado (nao importa o papel).
//   4. Modulo comum sem liberacao: vale o padrao do papel (o mesmo que o menu ja usava).
// Tela que nasceu de outro modulo (campo `origem`: Resultado operacional, Pagamentos realizados, Aprovadores por CC, Aprovacoes de requisicao) tem chave propria
// para o admin poder bloquear SO' ela. Sem nada gravado, vale o que a pessoa ja tinha na origem (ninguem ganha nem perde acesso quando a tela ganha chave);
// com liberacao/bloqueio gravado vale o gravado, mas so' se a pessoa tambem entra na origem (a tela mostra os dados dela).
// Este arquivo e' PURO (sem banco): testavel e usado tanto pelo menu quanto pelas rotas.

export type GrupoModulo = "gestao" | "obras" | "financeiro" | "contratos" | "pessoal" | "admin";

export type ModuloId =
  | "painel" | "projetos" | "tarefas" | "sprint" | "gantt" | "calendario" | "chat" | "equipes" | "nucleos" | "metas" | "relatorios" | "pdi" | "aprovacoes_projetos" | "timesheet_auto" | "minhas_ocs" | "inventario" | "comercial" | "diario_obra_svpm"
  | "programacao_pagamento" | "pagamentos_realizados" | "pagamentos_itau" | "conferencia_oc" | "despesas_recorrentes" | "alertas_financeiro" | "notas_fiscais" | "aprovacoes_oc_todas" | "contestacoes_custo"
  | "custo_pessoal" | "pjs_cadastro"
  | "aprovacoes_oc"
  | "contratos" | "custos" | "medicao" | "previsao" | "p0" | "resultado_operacional" | "rito_gestao" | "assistente" | "aprovacoes_requisicao" | "aprovadores_cc"
  | "usuarios" | "usuarios_senior";

export type ModuloDef = {
  id: ModuloId;
  href: string;
  label: string;
  grupo: GrupoModulo;
  /** true = so' entra quem recebeu a liberacao (nem o papel basta). */
  restrito: boolean;
  /** true = nem o ADMIN entra sozinho: so' quem tem a liberacao gravada (dado de remuneracao). */
  exclusivo?: boolean;
  /** papeis que entram quando NAO ha liberacao/bloqueio gravado (ignorado nos restritos e nas telas com `origem`). */
  padraoPapeis: ReadonlyArray<string>;
  /** tela que nasceu de outro modulo: entra quem entra em ALGUM da origem; um bloqueio gravado fecha so' esta tela, e uma liberacao sem a origem nao vale. */
  origem?: ReadonlyArray<ModuloId>;
  descricao: string;
};

const TODOS = ["ADMIN", "DIRETOR", "GESTOR_PROJETO", "APROVADOR", "COLABORADOR", "VISUALIZADOR"] as const;
const GESTAO = ["ADMIN", "DIRETOR", "GESTOR_PROJETO"] as const;

export const MODULOS: ReadonlyArray<ModuloDef> = [
  // ---- gestao de projetos
  { id: "painel", href: "/dashboard", label: "Painel", grupo: "gestao", restrito: false, padraoPapeis: TODOS, descricao: "Visão geral dos projetos" },
  { id: "projetos", href: "/projetos", label: "Projetos", grupo: "gestao", restrito: false, padraoPapeis: TODOS, descricao: "Projetos, quadro e cronograma" },
  { id: "tarefas", href: "/tarefas", label: "Tarefas", grupo: "gestao", restrito: false, padraoPapeis: ["ADMIN", "DIRETOR", "GESTOR_PROJETO", "COLABORADOR", "VISUALIZADOR"], descricao: "Tarefas e subtarefas" },
  { id: "sprint", href: "/sprint", label: "Sprint da semana", grupo: "gestao", restrito: false, padraoPapeis: TODOS, descricao: "Planejamento semanal" },
  { id: "gantt", href: "/gantt", label: "Gantt", grupo: "gestao", restrito: false, padraoPapeis: ["ADMIN", "DIRETOR", "GESTOR_PROJETO", "APROVADOR", "VISUALIZADOR"], descricao: "Cronograma" },
  { id: "calendario", href: "/calendario", label: "Calendário", grupo: "gestao", restrito: false, padraoPapeis: TODOS, descricao: "Eventos e prazos" },
  { id: "chat", href: "/chat", label: "Chat", grupo: "gestao", restrito: false, padraoPapeis: TODOS, descricao: "Conversas e equipes" },
  { id: "equipes", href: "/equipes", label: "Equipes", grupo: "gestao", restrito: false, padraoPapeis: GESTAO, descricao: "Equipes e pessoas dos projetos" },
  { id: "nucleos", href: "/nucleos", label: "Núcleos", grupo: "gestao", restrito: false, padraoPapeis: GESTAO, descricao: "Núcleos, coordenadores e demandas" },
  { id: "metas", href: "/metas", label: "Metas e Planos de Ação", grupo: "gestao", restrito: false, padraoPapeis: TODOS, descricao: "Metas gerais e de contratos, indicadores e planos de ação vinculados aos projetos" },
  { id: "relatorios", href: "/relatorios", label: "Relatórios", grupo: "gestao", restrito: false, padraoPapeis: TODOS, descricao: "Relatórios de projetos" },
  { id: "pdi", href: "/pdi", label: "PDI", grupo: "gestao", restrito: false, padraoPapeis: TODOS, descricao: "Desenvolvimento individual" },
  { id: "timesheet_auto", href: "/timesheet", label: "Timesheet automático", grupo: "gestao", restrito: false, padraoPapeis: TODOS, descricao: "Horas e % de dedicação por centro de custo, deduzidos das suas tarefas (opcional: você ativa)" },
  { id: "aprovacoes_projetos", href: "/aprovacoes", label: "Aprovações de projetos", grupo: "gestao", restrito: false, padraoPapeis: TODOS, descricao: "Pedidos de aprovação dentro do sistema" },
  // 30/11/2026 (pedido da Renata): qualquer pessoa ve as OCs que ELA emitiu na Senior e anexa documentos para os aprovadores (entram no dossie)
  { id: "minhas_ocs", href: "/minhas-ocs", label: "Minhas OCs", grupo: "gestao", restrito: false, padraoPapeis: TODOS, descricao: "As OCs que a pessoa emitiu na Senior, para anexar documentos aos aprovadores (precisa do vínculo com o usuário do Senior)" },
  // 17/12/2026: a tela existia sem chave (qualquer pessoa logada abria pelo endereco). Fica restrita: so' ADMIN e quem for liberado.
  { id: "inventario", href: "/inventario", label: "Inventário de equipamentos e licenças", grupo: "gestao", restrito: true, padraoPapeis: [], descricao: "Respostas do formulário de inventário (nome, e-mail, máquinas e licenças de cada colaborador). Não está no menu: abre pelo endereço /inventario" },
  // 17/12/2026: modulo Comercial (propostas e documentos externos dos contratos). Restrito: so' ADMIN e quem for liberado (VER consulta, EDITAR atualiza).
  { id: "comercial", href: "/comercial", label: "Comercial", grupo: "gestao", restrito: true, padraoPapeis: [], descricao: "Acompanhamento das propostas comerciais (indicador de fechamento × meta, status, valores) e dos documentos externos dos contratos (vigências e alertas). Quem tem EDITAR atualiza direto no módulo" },
  // ---- diario de obra (17/12/2026): o RDO de topografia do contrato SVPM, um relatorio por dia no calendario. Segue o papel (Visualizador so' consulta).
  { id: "diario_obra_svpm", href: "/diario-obra-svpm", label: "Diário de Obra SVPM", grupo: "obras", restrito: false, padraoPapeis: TODOS, descricao: "RDO de topografia do SVPM: um relatório por dia no calendário (equipe, tempo, atividades, marcos, pontos de apoio, ocorrências e fotos)" },
  // ---- financeiro RESTRITO (so' quem foi liberado, pelo time financeiro)
  { id: "programacao_pagamento", href: "/programacao-pagamento", label: "Programação de pagamento", grupo: "financeiro", restrito: true, padraoPapeis: [], descricao: "Contas a pagar por título" },
  { id: "pagamentos_realizados", href: "/pagamentos-realizados", label: "Pagamentos realizados", grupo: "financeiro", restrito: true, origem: ["programacao_pagamento"], padraoPapeis: [], descricao: "Os pagamentos já feitos (consulta). Precisa também de Programação de pagamento" },
  { id: "pagamentos_itau", href: "/pagamentos-itau", label: "Pagamentos Itaú (SISPAG)", grupo: "financeiro", restrito: true, padraoPapeis: [], descricao: "Remessas e retornos do banco" },
  { id: "conferencia_oc", href: "/conferencia-oc", label: "Conferência de OC", grupo: "financeiro", restrito: true, padraoPapeis: [], descricao: "OC, nota e título" },
  { id: "despesas_recorrentes", href: "/despesas-recorrentes", label: "Despesas recorrentes", grupo: "financeiro", restrito: true, padraoPapeis: [], descricao: "Contas fixas" },
  { id: "alertas_financeiro", href: "/alertas-financeiro", label: "Alertas do financeiro", grupo: "financeiro", restrito: true, padraoPapeis: [], descricao: "Avisos de pagamento" },
  { id: "notas_fiscais", href: "/notas-fiscais", label: "Notas fiscais recebidas", grupo: "financeiro", restrito: true, padraoPapeis: [], descricao: "Notas contra o CNPJ da empresa" },
  { id: "contestacoes_custo", href: "/aprovacoes", label: "Aprovar contestações de custo", grupo: "financeiro", restrito: true, padraoPapeis: [], descricao: "Recebe e decide as contestações de custo feitas na tela Ao vivo" },
  { id: "custo_pessoal", href: "/custo-pessoal", label: "Custo de pessoal", grupo: "pessoal", restrito: true, exclusivo: true, padraoPapeis: [], descricao: "Folha, encargos e provisões dos CLT por centro de custo (por enquanto só os núcleos ADM). Dado de remuneração: só DP, direção e administradores" },
  { id: "pjs_cadastro", href: "/pjs", label: "PJs (cadastro do DP)", grupo: "pessoal", restrito: true, exclusivo: true, padraoPapeis: [], descricao: "Prestadores PJ por mês (pessoa, fornecedor, valor e centro de custo). O custo cai no centro indicado e aparece em Custo de pessoal. Dado de remuneração: só o DP" },
  { id: "aprovacoes_oc_todas", href: "/aprovacoes/senior", label: "Aprovações de OC: ver todas", grupo: "financeiro", restrito: true, padraoPapeis: [], descricao: "Sem isto, a pessoa vê só as OCs em que está envolvida" },
  // ---- aprovacoes de OC (cada um ve as suas; liberada pessoa a pessoa, por enquanto so' para poucos) e contratos (seguem o papel)
  { id: "aprovacoes_oc", href: "/aprovacoes/senior", label: "Aprovações de OC", grupo: "contratos", restrito: true, padraoPapeis: [], descricao: "As OCs do Senior em que a pessoa está envolvida (precisa do vínculo com o usuário do Senior)" },
  { id: "contratos", href: "/contratos", label: "Contratos", grupo: "contratos", restrito: false, padraoPapeis: TODOS, descricao: "Contratos e centros de custo" },
  { id: "custos", href: "/custos/plano-de-contas", label: "Custo por centro de custo", grupo: "contratos", restrito: false, padraoPapeis: TODOS, descricao: "Custo realizado do Senior" },
  { id: "medicao", href: "/medicao", label: "Receita e medição", grupo: "contratos", restrito: false, padraoPapeis: TODOS, descricao: "Medição, notas e recebimento" },
  { id: "previsao", href: "/previsao", label: "Previsão por centro de custo", grupo: "contratos", restrito: false, padraoPapeis: TODOS, descricao: "Previsão mensal" },
  { id: "p0", href: "/p0", label: "P0 dos contratos", grupo: "contratos", restrito: false, padraoPapeis: TODOS, descricao: "Ficha do contrato" },
  { id: "resultado_operacional", href: "/resultado-operacional", label: "Resultado operacional", grupo: "contratos", restrito: false, origem: ["medicao"], padraoPapeis: TODOS, descricao: "Receita, custo e resultado por contrato, com filtros e comparações. Precisa também de Receita e medição" },
  { id: "rito_gestao", href: "/rito-de-gestao", label: "Rito de Gestão", grupo: "contratos", restrito: true, padraoPapeis: [], descricao: "Faturamento, resultado operacional, custo ADM e lucro por área e por contrato, mais a carteira de medição e o comercial, com os dados dos módulos Contratos, Financeiro e Comercial (Senior). Só consulta; nada é digitado" },
  // 22/12/2026: assistente CNS1 dentro do app (fase 1). Restrito, liberado pessoa a pessoa como o Rito. So leitura: as ferramentas dele usam as rotas das telas com o login da pessoa e exigem tambem os modulos dessas telas.
  { id: "assistente", href: "/assistente", label: "Assistente CNS1", grupo: "contratos", restrito: true, padraoPapeis: [], descricao: "Agente de análise (só leitura): lê resultado, custos, medição, comercial e o Rito com as permissões da própria pessoa. Nunca trata folha, PJ nem timesheet. Precisa também dos módulos das telas que consulta" },
  { id: "aprovacoes_requisicao", href: "/aprovacoes/requisicao", label: "Aprovações de requisição", grupo: "contratos", restrito: true, origem: ["aprovacoes_oc", "aprovacoes_oc_todas"], padraoPapeis: [], descricao: "As requisições de estoque que aguardam a aprovação da pessoa na Senior (precisa do vínculo com o usuário do Senior). Precisa também de Aprovações de OC" },
  { id: "aprovadores_cc", href: "/aprovadores-cc", label: "Aprovadores por centro de custo", grupo: "contratos", restrito: true, origem: ["aprovacoes_oc", "aprovacoes_oc_todas"], padraoPapeis: [], descricao: "Quem aprova OC em cada centro de custo e nível (alçada do Senior, só leitura). Precisa também de Aprovações de OC" },
  // ---- administracao (so' ADMIN)
  { id: "usuarios", href: "/usuarios", label: "Usuários", grupo: "admin", restrito: true, padraoPapeis: [], descricao: "Cadastro e acesso" },
  { id: "usuarios_senior", href: "/usuarios/senior", label: "Usuários do Senior", grupo: "admin", restrito: true, padraoPapeis: [], descricao: "Vínculo com o Senior" },
];

export const POR_ID: ReadonlyMap<string, ModuloDef> = new Map(MODULOS.map((m) => [m.id, m]));

export const GRUPOS: ReadonlyArray<{ id: GrupoModulo; nome: string; ajuda: string }> = [
  { id: "gestao", nome: "Gestão de projetos", ajuda: "Projetos, tarefas, equipes e núcleos" },
  { id: "obras", nome: "Diário de obra", ajuda: "Relatórios diários de obra (RDO)" },
  { id: "financeiro", nome: "Financeiro restrito", ajuda: "Só o time financeiro: pagamentos, SISPAG, conferência de OC e programação" },
  { id: "contratos", nome: "Contratos e aprovações de OC", ajuda: "Contratos, custo, receita e as OCs em que a pessoa está envolvida" },
  { id: "pessoal", nome: "Custo de pessoal", ajuda: "Remuneração dos colaboradores: só DP, direção e administradores (liberado pessoa a pessoa)" },
  { id: "admin", nome: "Administração", ajuda: "Cadastro de usuários" },
];

/**
 * Os quadros da tela Usuarios > Acesso. TODO grupo de modulos (menos a administracao) precisa estar em algum quadro, senao a tela esconde as chaves dele
 * (foi o que aconteceu com Custo de pessoal e PJs: existiam e nao dava para liberar ou bloquear). O teste confere. `liberaAdmin`: o quadro continua
 * ativo para administrador, porque os modulos dele sao EXCLUSIVOS (exigem liberacao gravada ate para ADMIN).
 */
export const BLOCOS_DO_PAINEL: ReadonlyArray<{ id: string; nome: string; ajuda: string; grupos: ReadonlyArray<GrupoModulo>; ordem: ReadonlyArray<GrupoModulo>; liberaAdmin?: boolean }> = [
  { id: "gestao", nome: "Módulo Projetos e Gestão", ajuda: "Projetos, tarefas, sprint, Gantt, calendário, metas, PDI e relatórios.", grupos: ["gestao"], ordem: ["gestao"] },
  { id: "obras", nome: "Módulo Diário de Obra SVPM", ajuda: "RDO de topografia do SVPM, um relatório por dia no calendário.", grupos: ["obras"], ordem: ["obras"] },
  { id: "financeiro", nome: "Módulo Financeiro e Contratos", ajuda: "Contratos, custos, medição, previsão, Aprovações de OC e, só para o time financeiro, os pagamentos.", grupos: ["financeiro", "contratos"], ordem: ["contratos", "financeiro"] },
  { id: "pessoal", nome: "Custo de pessoal (remuneração)", ajuda: "Folha, encargos e PJs. Só entra quem for liberado aqui, mesmo administrador ou diretor. Cada abertura fica registrada na auditoria.", grupos: ["pessoal"], ordem: ["pessoal"], liberaAdmin: true },
];

export const PAPEIS_DO_SISTEMA = ["ADMIN", "DIRETOR", "GESTOR_PROJETO", "APROVADOR", "COLABORADOR", "VISUALIZADOR", "CLIENTE"] as const;

/** Liberacoes e bloqueios gravados para a pessoa: modulo -> true (libera) | false (bloqueia). */
export type Sobreposicoes = ReadonlyMap<string, boolean>;

/** VER = so' consulta; EDITAR = consulta e altera. */
export type NivelAcesso = "VER" | "EDITAR";
export type Niveis = ReadonlyMap<string, NivelAcesso>;

/** Nivel quando nada foi gravado: VISUALIZADOR so' consulta, os demais papeis consultam e alteram (como sempre foi). */
export function nivelPadraoDoPapel(papel: string): NivelAcesso {
  return papel === "VISUALIZADOR" ? "VER" : "EDITAR";
}

/** O nivel da pessoa neste modulo; null quando ela nem entra nele. ADMIN sempre edita. */
export function nivelDoModulo(def: ModuloDef, papel: string, sobre: Sobreposicoes, niveis: Niveis): NivelAcesso | null {
  if (!moduloPermitido(def, papel, sobre)) return null;
  if (papel === "ADMIN") return "EDITAR";
  const proprio = niveis.get(def.id);
  if (proprio) return proprio;
  if (def.origem?.length) {
    // tela com origem e sem nivel proprio gravado: vale o nivel da origem (o maior, se ela nasceu de mais de um modulo)
    const naOrigem = def.origem.flatMap((id) => {
      const o = POR_ID.get(id);
      const n = o ? nivelDoModulo(o, papel, sobre, niveis) : null;
      return n ? [n] : [];
    });
    if (naOrigem.includes("EDITAR")) return "EDITAR";
    if (naOrigem.includes("VER")) return "VER";
  }
  return nivelPadraoDoPapel(papel);
}

export function lerNiveis(linhas: ReadonlyArray<{ modulo: string; permitido: boolean; nivel?: string | null }>): Map<string, NivelAcesso> {
  const m = new Map<string, NivelAcesso>();
  for (const l of linhas) if (POR_ID.has(l.modulo) && l.permitido && (l.nivel === "VER" || l.nivel === "EDITAR")) m.set(l.modulo, l.nivel);
  return m;
}

/** Modulo + nivel de tudo o que a pessoa enxerga, na ordem do catalogo. */
export function acessosEfetivos(papel: string, sobre: Sobreposicoes, niveis: Niveis): { modulo: ModuloId; nivel: NivelAcesso }[] {
  return MODULOS.flatMap((m) => {
    const n = nivelDoModulo(m, papel, sobre, niveis);
    return n ? [{ modulo: m.id, nivel: n }] : [];
  });
}

export function moduloPermitido(def: ModuloDef, papel: string, sobre: Sobreposicoes): boolean {
  if (papel === "ADMIN" && !def.exclusivo) return true;
  if (def.grupo === "admin") return false; // administracao e' so' do ADMIN, nao se libera por pessoa
  if (def.origem?.length) {
    // tela que nasceu de outro modulo: so' entra quem entra na origem; la dentro, sem nada gravado vale a origem, e o bloqueio gravado fecha so' esta tela
    const naOrigem = def.origem.some((id) => {
      const o = POR_ID.get(id);
      return !!o && moduloPermitido(o, papel, sobre);
    });
    if (!naOrigem) return false;
    return sobre.get(def.id) ?? true;
  }
  const gravado = sobre.get(def.id);
  if (gravado !== undefined) return gravado;
  if (def.restrito) return false;
  return def.padraoPapeis.includes(papel);
}

/** Ids dos modulos que a pessoa enxerga, na ordem do catalogo. */
export function modulosEfetivos(papel: string, sobre: Sobreposicoes): ModuloId[] {
  return MODULOS.filter((m) => moduloPermitido(m, papel, sobre)).map((m) => m.id);
}

/** Modulos que so' mostram os centros de custo (contratos) liberados para a pessoa: sem nenhum liberado, abrem vazios. */
export const MODULOS_POR_CENTRO_DE_CUSTO: ReadonlyArray<ModuloId> = ["contratos", "custos", "medicao", "previsao", "p0", "resultado_operacional"];

/**
 * Para o MENU e a tela inicial (10/12/2026: "mostra os modulos, mas quando entra diz que esta bloqueado"): quem nao tem nenhum centro de custo
 * liberado nao ve esses modulos, em vez de abri-los vazios. So' esconde: nao concede nem retira acesso (as rotas e as paginas seguem as regras de sempre).
 */
export function modulosVisiveisNoMenu(modulos: ReadonlyArray<ModuloId>, temCentroDeCusto: boolean): ModuloId[] {
  return temCentroDeCusto ? [...modulos] : modulos.filter((m) => !MODULOS_POR_CENTRO_DE_CUSTO.includes(m));
}

export function lerSobreposicoes(linhas: ReadonlyArray<{ modulo: string; permitido: boolean }>): Map<string, boolean> {
  const m = new Map<string, boolean>();
  for (const l of linhas) if (POR_ID.has(l.modulo)) m.set(l.modulo, l.permitido);
  return m;
}

/**
 * O que gravar para que a pessoa fique EXATAMENTE com `desejados` (ids de modulo): so' guarda a diferenca em relacao ao padrao do papel,
 * para a tela nao encher o banco de linhas redundantes. ADMIN nao tem linhas.
 */
export function sobreposicoesParaGravar(
  papel: string,
  desejados: ReadonlyArray<string>,
  niveisDesejados: Readonly<Record<string, NivelAcesso | undefined>> = {}
): { modulo: string; permitido: boolean; nivel?: NivelAcesso }[] {
  if (papel === "ADMIN") {
    // ADMIN entra em tudo sem linhas; so' os modulos EXCLUSIVOS precisam da liberacao gravada (senao salvar o painel de um admin a apagaria)
    return MODULOS.filter((m) => m.exclusivo && desejados.includes(m.id)).map((m) => ({ modulo: m.id, permitido: true, nivel: niveisDesejados[m.id] ?? "VER" }));
  }
  const quer = new Set(desejados);
  const padraoNivel = nivelPadraoDoPapel(papel);
  const saida: { modulo: string; permitido: boolean; nivel?: NivelAcesso }[] = [];
  for (const m of MODULOS) {
    if (m.grupo === "admin") continue;
    // tela com origem: so' tem o que gravar quando a pessoa entra na origem; o padrao dela e' acompanhar a origem (mesmo acesso, mesmo nivel)
    const naOrigem = m.origem?.filter((id) => quer.has(id)) ?? [];
    if (m.origem?.length && naOrigem.length === 0) continue;
    const padrao = m.origem?.length ? true : !m.restrito && m.padraoPapeis.includes(papel);
    const nivelDoPadrao: NivelAcesso = m.origem?.length ? (naOrigem.some((id) => (niveisDesejados[id] ?? padraoNivel) === "EDITAR") ? "EDITAR" : "VER") : padraoNivel;
    const q = quer.has(m.id);
    const nivel = niveisDesejados[m.id] ?? nivelDoPadrao;
    if (q !== padrao || (q && nivel !== nivelDoPadrao)) saida.push(q ? { modulo: m.id, permitido: true, nivel } : { modulo: m.id, permitido: false });
  }
  return saida;
}

// ---------------------------------------------------------------- perfis prontos (atalhos da tela de acesso)

export type PerfilPronto = {
  id: string;
  nome: string;
  descricao: string;
  /** papel sugerido para quem recebe o perfil */
  papel: (typeof PAPEIS_DO_SISTEMA)[number];
  modulos: ModuloId[];
  escopoProjetos: "PROPRIOS" | "NUCLEO" | "TODOS";
  /** nivel que o perfil da em todas as telas (padrao EDITAR) */
  nivel?: NivelAcesso;
  /** true = o perfil ja marca "ve todos os contratos" */
  verTodosContratos?: boolean;
};

const GESTAO_IDS: ModuloId[] = ["painel", "projetos", "tarefas", "sprint", "gantt", "calendario", "chat", "metas", "relatorios", "pdi", "aprovacoes_projetos", "timesheet_auto", "minhas_ocs", "diario_obra_svpm"];
const FINANCEIRO_IDS: ModuloId[] = ["programacao_pagamento", "pagamentos_realizados", "pagamentos_itau", "conferencia_oc", "despesas_recorrentes", "alertas_financeiro", "notas_fiscais", "aprovacoes_oc_todas", "contestacoes_custo"];
const CONTRATOS_IDS: ModuloId[] = ["aprovacoes_oc", "aprovacoes_requisicao", "aprovadores_cc", "contratos", "custos", "medicao", "previsao", "p0", "resultado_operacional"];

export const PERFIS_PRONTOS: ReadonlyArray<PerfilPronto> = [
  { id: "financeiro", nome: "Time financeiro", descricao: "Tudo do financeiro, contratos e todas as aprovações de OC", papel: "APROVADOR", modulos: [...GESTAO_IDS, ...FINANCEIRO_IDS, ...CONTRATOS_IDS], escopoProjetos: "PROPRIOS" },
  { id: "gerente_nucleo", nome: "Gerente de núcleo", descricao: "Gere o núcleo (equipe, demandas e projetos associados a ele) e os projetos em que participa; sem financeiro", papel: "GESTOR_PROJETO", modulos: [...GESTAO_IDS, "equipes", "nucleos", "aprovacoes_oc", "aprovacoes_requisicao", "aprovadores_cc", "contratos"], escopoProjetos: "PROPRIOS" },
  { id: "coordenador_nucleo", nome: "Coordenador de núcleo", descricao: "Gere tarefas e demandas do núcleo e os projetos em que participa; sem financeiro", papel: "GESTOR_PROJETO", modulos: [...GESTAO_IDS, "equipes", "nucleos", "aprovacoes_oc", "aprovacoes_requisicao", "aprovadores_cc", "contratos"], escopoProjetos: "PROPRIOS" },
  { id: "membro_projetos", nome: "Membro de projetos", descricao: "Só acompanha projetos e tarefas; sem financeiro nem contratos", papel: "COLABORADOR", modulos: ["painel", "projetos", "tarefas", "sprint", "calendario", "chat", "metas", "pdi", "timesheet_auto", "minhas_ocs", "diario_obra_svpm"], escopoProjetos: "PROPRIOS" },
  { id: "gestor_contratos", nome: "Gestor de contratos", descricao: "Projetos e gestão, mais contratos, custos, medição e previsão; sem financeiro de pagamento", papel: "GESTOR_PROJETO", modulos: [...GESTAO_IDS, "aprovacoes_oc", "aprovacoes_requisicao", "aprovadores_cc", "contratos", "custos", "medicao", "previsao", "p0", "resultado_operacional"], escopoProjetos: "PROPRIOS" },
  { id: "visao_total", nome: "Visão total (sem pagamentos)", descricao: "Vê todas as telas, núcleos e contratos (os projetos continuam particulares); fora só o financeiro de pagamento (SISPAG, programação, conferência de OC...)", papel: "GESTOR_PROJETO", modulos: [...GESTAO_IDS, "equipes", "nucleos", ...CONTRATOS_IDS], escopoProjetos: "PROPRIOS", verTodosContratos: true },
  { id: "consulta", nome: "Somente consulta", descricao: "Vê projetos e contratos, sem alterar nada", papel: "VISUALIZADOR", modulos: ["painel", "projetos", "tarefas", "sprint", "gantt", "calendario", "metas", "relatorios", "contratos", "custos", "medicao", "resultado_operacional", "previsao", "minhas_ocs", "diario_obra_svpm"], escopoProjetos: "PROPRIOS", nivel: "VER" },
  { id: "aprovador", nome: "Aprovador de OC", descricao: "Vê só as OCs em que está envolvido, mais contratos", papel: "APROVADOR", modulos: ["painel", "chat", "aprovacoes_projetos", "aprovacoes_oc", "aprovacoes_requisicao", "aprovadores_cc", "contratos", "minhas_ocs"], escopoProjetos: "PROPRIOS" },
];
