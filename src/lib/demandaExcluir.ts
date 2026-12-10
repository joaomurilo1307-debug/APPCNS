// Quem pode EXCLUIR uma demanda (pedido do Joao, 10/12/2026: faltava apagar/cancelar demanda na tela de demandas).
// - ADMIN: qualquer demanda, de qualquer pessoa e em qualquer situacao.
// - quem abriu a demanda: so' enquanto ninguem pegou (NOVA) ou depois de recusada (RECUSADA). Em analise, em projeto ou concluida quem decide
//   e' a gestao (que pode recusar) ou o administrador.
// Funcao pura (sem banco): a rota DELETE e o GET (que diz se a tela mostra o botao) usam a mesma regra.
export type QuemExclui = { id: string; role: string };
export type DemandaParaExcluir = { solicitanteId: string; status: string };
export type ResultadoExclusao = { ok: boolean; erro?: string };

export function avaliarExclusaoDemanda(u: QuemExclui, d: DemandaParaExcluir): ResultadoExclusao {
  if (u.role === "ADMIN") return { ok: true };
  if (d.solicitanteId !== u.id) return { ok: false, erro: "Só quem abriu a demanda (ou o administrador) pode excluí-la" };
  if (d.status === "NOVA" || d.status === "RECUSADA") return { ok: true };
  return { ok: false, erro: "Esta demanda já está em andamento: peça à gestão para recusá-la, ou ao administrador para excluí-la" };
}
