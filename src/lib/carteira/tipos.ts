// Carteira de projetos do Nucleo: tipos e vocabulario. PURO (sem banco, sem React): usado pelas rotas, pelas telas e pelos testes.
// O item da carteira e' a decisao de portfolio (horizonte, prioridade, responsavel, proximo passo, prazo). O andamento de verdade fica no Projeto
// do app: quando o item esta ligado a um projeto, a situacao e' LIDA dele (LeituraProjeto) e nunca copiada.

export type Horizonte = "H1" | "H2" | "H3";
export const HORIZONTES: ReadonlyArray<Horizonte> = ["H1", "H2", "H3"];
export const HORIZONTE_INFO: Record<Horizonte, { titulo: string; legenda: string }> = {
  H1: { titulo: "Agora", legenda: "Núcleo do negócio: executar" },
  H2: { titulo: "Próximos", legenda: "Em desenvolvimento: preparar" },
  H3: { titulo: "Futuro", legenda: "Ideias: explorar" },
};

export type TipoItem = "PROJETO" | "MELHORIA" | "ROTINA" | "CHAMADO";
export const TIPOS: ReadonlyArray<TipoItem> = ["PROJETO", "MELHORIA", "ROTINA", "CHAMADO"];
export const ROTULO_TIPO: Record<TipoItem, string> = { PROJETO: "Projeto", MELHORIA: "Melhoria", ROTINA: "Rotina", CHAMADO: "Chamado" };
export const ROTULO_TIPO_PLURAL: Record<TipoItem, string> = { PROJETO: "Projetos", MELHORIA: "Melhorias", ROTINA: "Rotinas e manutenção", CHAMADO: "Chamados" };

export type Prioridade = "ALTA" | "MEDIA" | "BAIXA";
export const PRIORIDADES: ReadonlyArray<Prioridade> = ["ALTA", "MEDIA", "BAIXA"];
export const ROTULO_PRIORIDADE: Record<Prioridade, string> = { ALTA: "Alta", MEDIA: "Média", BAIXA: "Baixa" };

export type Etapa = "NAO_INICIADO" | "EM_ANDAMENTO" | "EM_FINALIZACAO" | "CONCLUIDO";
export const ETAPAS: ReadonlyArray<Etapa> = ["NAO_INICIADO", "EM_ANDAMENTO", "EM_FINALIZACAO", "CONCLUIDO"];
export const ROTULO_ETAPA: Record<Etapa, string> = { NAO_INICIADO: "Não iniciado", EM_ANDAMENTO: "Em andamento", EM_FINALIZACAO: "Em finalização", CONCLUIDO: "Concluído" };

// leitura manual da coordenacao (so' vale para item SEM projeto ligado; com projeto, a saude vem do projeto)
export type Situacao = "NO_PRAZO" | "EM_RISCO" | "ATRASADO" | "BLOQUEADO";
export const SITUACOES: ReadonlyArray<Situacao> = ["NO_PRAZO", "EM_RISCO", "ATRASADO", "BLOQUEADO"];
export const ROTULO_SITUACAO: Record<Situacao, string> = { NO_PRAZO: "No prazo", EM_RISCO: "Em risco", ATRASADO: "Atrasado", BLOQUEADO: "Bloqueado" };

export type StatusProjeto = "PLANEJADO" | "EM_ANDAMENTO" | "PAUSADO" | "CONCLUIDO";
export const ROTULO_STATUS_PROJETO: Record<StatusProjeto, string> = { PLANEJADO: "Planejado", EM_ANDAMENTO: "Em andamento", PAUSADO: "Pausado", CONCLUIDO: "Concluído" };

export type NivelSaudeProjeto = "NO_PRAZO" | "ATENCAO" | "ATRASADO" | "CONCLUIDO" | "SEM_DADOS";

/** Um item como a tela recebe (datas em "aaaa-mm-dd"). */
export type ItemCarteira = {
  id: string;
  numero: number;
  nome: string;
  nomeCompleto: string | null;
  tipo: TipoItem;
  area: string | null;
  tema: string | null;
  horizonte: Horizonte | null;
  prioridade: Prioridade | null;
  etapa: Etapa;
  situacao: Situacao | null;
  standby: boolean;
  duvida: boolean;
  arquivado: boolean;
  responsavelId: string | null;
  prazo: string | null;
  proximoPasso: string | null;
  proximoPassoData: string | null;
  precisa: string | null;
  resultadoEsperado: string | null;
  observacao: string | null;
  onde: string | null;
  bloqueio: string | null;
  impacto: number | null;
  urgencia: number | null;
  esforco: number | null;
  risco: number | null;
  ordem: number;
  projectId: string | null;
  ultimaNota: { texto: string; em: string; autor: string | null } | null;
  atualizadoEm: string;
};

/** O que o projeto ligado diz agora (lido do app na hora, so' para quem pode ver o projeto). */
export type LeituraProjeto = {
  id: string;
  nome: string;
  status: StatusProjeto;
  inicio: string | null;
  fim: string | null;
  total: number;
  feitas: number;
  atrasadas: number;
  bloqueadas: number;
  percentual: number;
  saude: { nivel: NivelSaudeProjeto; rotulo: string; motivos: string[] };
  equipe: string | null;
  dono: string | null;
  ultimaAtualizacao: { saude: string; texto: string; em: string; autor: string | null } | null;
};

export type PessoaCarteira = { id: string; nome: string; cor: string };

export type PadroesCarteira = { codccu: string | null; teamId: string | null; nucleoId: string | null };

export type RegistroCarteira = { id: string; itemId: string; itemNumero: number | null; itemNome: string | null; autor: string | null; campo: string; de: string | null; para: string | null; em: string };

export type CargaCarteira = {
  editar: boolean;
  ehAdmin: boolean;
  itens: ItemCarteira[];
  pessoas: PessoaCarteira[];
  /** andamento dos projetos ligados que a pessoa pode ver, por id do projeto */
  projetos: Record<string, LeituraProjeto>;
  /** projetos ligados que a pessoa NAO pode ver (os projetos sao particulares) */
  restritos: string[];
  atividade: RegistroCarteira[];
  padroes: PadroesCarteira;
};

/** Campos que a tela pode alterar (PATCH). Datas em "aaaa-mm-dd"; texto vazio vira nulo. */
export type AlteracaoItem = Partial<{
  nome: string;
  nomeCompleto: string | null;
  tipo: TipoItem;
  area: string | null;
  tema: string | null;
  horizonte: Horizonte | null;
  prioridade: Prioridade | null;
  etapa: Etapa;
  situacao: Situacao | null;
  standby: boolean;
  duvida: boolean;
  arquivado: boolean;
  responsavelId: string | null;
  prazo: string | null;
  proximoPasso: string | null;
  proximoPassoData: string | null;
  precisa: string | null;
  resultadoEsperado: string | null;
  observacao: string | null;
  onde: string | null;
  bloqueio: string | null;
  impacto: number | null;
  urgencia: number | null;
  esforco: number | null;
  risco: number | null;
}>;

export const CAMPOS_ALTERAVEIS: ReadonlyArray<keyof AlteracaoItem> = [
  "nome", "nomeCompleto", "tipo", "area", "tema", "horizonte", "prioridade", "etapa", "situacao", "standby", "duvida", "arquivado", "responsavelId",
  "prazo", "proximoPasso", "proximoPassoData", "precisa", "resultadoEsperado", "observacao", "onde", "bloqueio", "impacto", "urgencia", "esforco", "risco",
];

export const LIMITE_NOME = 150;
export const LIMITE_TEXTO = 4000;
