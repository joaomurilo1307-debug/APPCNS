// Comercial: formas dos dados que a API devolve e a tela usa (datas em "AAAA-MM-DD"). Sem logica: so' tipos.

export type PropostaLeve = {
  id: string;
  numero: string;
  ano: number;
  cliente: string | null;
  objeto: string | null;
  contato: string | null;
  responsavel: string | null;
  setor: string | null;
  valor: number | null;
  status: string;
  dataSolicitacao: string | null;
  dataEnvio: string | null;
  dataStatus: string | null;
  motivo: string | null;
  origem: string;
  atualizadoEm: string;
};

export type HistoricoItem = {
  quando: string;
  quem: string | null;
  acao: string;
  mudancas: { campo: string; antes: string | null; depois: string | null }[];
};

export type PropostaCompleta = PropostaLeve & {
  referencia: string | null;
  observacao: string | null;
  notasMensais: Record<string, string>;
  atualizadoPorNome: string | null;
  historico: HistoricoItem[];
};

export type ContratoTela = {
  id: string;
  identificacao: string;
  item: string;
  emissao: string | null;
  vigenciaFim: string | null;
  area: string | null;
  objeto: string | null;
  cliente: string | null;
  contrato: string | null;
  distribuicao: string | null;
  gerente: string | null;
  fisicoNaPasta: string | null;
  digitalNaPasta: string | null;
  artPrincipal: string | null;
  artEquipe: string | null;
  dataLimiteReajuste: string | null;
  statusReajuste: string | null;
  controleAtualizacao: string | null;
  observacao: string | null;
  origem: string;
  atualizadoEm: string;
};

export type CargaComercial = {
  editar: boolean;
  ehAdmin: boolean;
  propostas: PropostaLeve[];
  contratos: ContratoTela[];
};
