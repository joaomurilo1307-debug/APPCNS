// Parte da inicializacao que so' existe no runtime Node (agendadores internos). Fica num arquivo proprio porque o Next compila
// instrumentation.ts tambem para o runtime Edge, que nao tem 'crypto', 'fs' etc.; o import dinamico abaixo, dentro do teste
// de NEXT_RUNTIME, tira este arquivo (e tudo que ele importa) do pacote do Edge.
//
// Liga os agendadores -- so' em producao, e nunca em homologacao/desenvolvimento:
//   - Custo por Contrato e Medicao (CUSTOS_AUTO=0 desliga);
//   - dossies de OC (DOSSIE_AUTO=0 desliga);
//   - busca de titulos e OCs na Senior, no lugar do n8n + VPS (SENIOR_SYNC_AUTO=0 desliga);
//   - documentos e avisos das despesas recorrentes (DESPESAS_AUTO=0 desliga).
export async function iniciarAgendadores() {
  if (process.env.NODE_ENV !== "production") return;
  if (process.env.APP_ENV === "homologacao") return;
  if (process.env.SENIOR_SYNC_AUTO !== "0") {
    const { iniciarAgendadorSincronizacao } = await import("./lib/senior/sincronizacao/agendador");
    iniciarAgendadorSincronizacao();
  }
  if (process.env.CUSTOS_AUTO !== "0") {
    const { iniciarAgendadorCustos } = await import("./lib/custos/agendador");
    iniciarAgendadorCustos();
  }
  if (process.env.DOSSIE_AUTO !== "0") {
    const { iniciarAgendadorDossies } = await import("./lib/dossie/agendador");
    iniciarAgendadorDossies();
  }
  if (process.env.DESPESAS_AUTO !== "0") {
    const { iniciarAgendadorRecorrentes } = await import("./lib/financeiro/agendadorRecorrentes");
    iniciarAgendadorRecorrentes();
  }
}
