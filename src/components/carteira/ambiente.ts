// Tipos que a tela da Carteira reparte entre as abas (sem React aqui).
import type { Contagens, Contexto, FiltroId } from "@/lib/carteira/regras";
import type { AlteracaoItem, CargaCarteira, PessoaCarteira } from "@/lib/carteira/tipos";

export type Aba = "hoje" | "piramide" | "prioridades" | "acoes" | "projetos";

export type Ambiente = {
  carga: CargaCarteira;
  hoje: string;
  pessoas: Map<string, PessoaCarteira>;
  ctx: Contexto[];
  cont: Contagens;
  editar: boolean;
  /** grava a mudanca na hora (a tela ja mostra o novo valor); devolve false se o servidor recusou (e a tela volta ao que era) */
  salvar: (id: string, alteracao: AlteracaoItem) => Promise<boolean>;
  abrir: (id: string) => void;
  irParaAcoes: (filtro: FiltroId) => void;
  recarregar: () => Promise<void>;
  avisar: (texto: string, tom?: "ok" | "erro") => void;
  virarProjeto: (id: string) => void;
  vincularProjeto: (id: string) => void;
};

export type Criterio = "impacto" | "urgencia" | "esforco" | "risco";

/** Monta a alteracao de um dos quatro criterios de prioridade (nota de 1 a 5, ou vazio). */
export function alteracaoCriterio(campo: Criterio, v: number | null): AlteracaoItem {
  switch (campo) {
    case "impacto":
      return { impacto: v };
    case "urgencia":
      return { urgencia: v };
    case "esforco":
      return { esforco: v };
    default:
      return { risco: v };
  }
}
