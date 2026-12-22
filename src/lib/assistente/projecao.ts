// Projecao do que as rotas do app devolvem para o que o assistente pode ver. PURO (sem banco, sem rede).
// Regra: LISTA DE PERMITIDOS. Cada funcao monta o objeto de saida campo a campo, entao qualquer campo novo ou de pessoal que a rota passe a
// devolver (pessoal, rateioAdm, timesheet, pj, notasPj, nomes de pessoas) NAO chega ao modelo. Folha, PJ e timesheet por pessoa ficam fora da fase 1.
// Todo texto livre (nomes, objetos, motivos) passa por limparTexto: vai como dado, curto e sem caractere de controle.

const arred = (v: number) => Math.round(v * 100) / 100;

/** Texto livre vindo do app: sem caractere de controle, espacos colapsados e no maximo `max` caracteres. */
export function limparTexto(v: unknown, max = 160): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return null;
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
}

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const ehMes = (m: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

export type Periodo = { de: string; ate: string };

/** Valida AAAA-MM e a ordem; devolve o periodo ou o erro. */
export function validarPeriodo(de: string, ate: string): { ok: true; periodo: Periodo } | { ok: false; erro: string } {
  if (!ehMes(de) || !ehMes(ate)) return { ok: false, erro: "Use meses no formato AAAA-MM (por exemplo 2026-10)." };
  if (de > ate) return { ok: false, erro: "O mês inicial vem depois do final." };
  return { ok: true, periodo: { de, ate } };
}

function soma(serie: unknown, idx: number[]): number {
  if (!Array.isArray(serie)) return 0;
  return arred(idx.reduce((s, i) => s + num(serie[i]), 0));
}

/** Os centros que a pessoa ve (a rota ja filtrou pelo escopo dela). Sem pessoal, sem valores. */
export function projetarCentros(resp: any, busca?: string) {
  const centros: any[] = Array.isArray(resp?.centros) ? resp.centros : [];
  const q = busca?.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const lista = centros
    .map((c) => ({
      ccu: String(c?.codccu ?? ""),
      nome: limparTexto(c?.nome),
      tipo: c?.tipo === "ADMINISTRATIVO" ? "ADMINISTRATIVO" : "CONTRATO",
      situacao: c?.status === "ENCERRADO" ? "ENCERRADO" : "ATIVO",
      area: limparTexto(c?.area, 40),
      cliente: limparTexto(c?.cliente, 80),
    }))
    .filter((c) => c.ccu && (!q || `${c.ccu} ${c.nome ?? ""} ${c.cliente ?? ""}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(q)));
  const MAX = 60;
  return { total_visiveis: lista.length, centros: lista.slice(0, MAX), omitidos: Math.max(0, lista.length - MAX) };
}

/** Receita por centro no periodo (lado da receita do Resultado Operacional). Nao inclui pessoal, rateio ADM, timesheet nem PJ. */
export function projetarReceita(resp: any, p: Periodo, ccu?: string) {
  const meses: string[] = Array.isArray(resp?.meses) ? resp.meses : [];
  const idx = meses.map((m, i) => (m >= p.de && m <= p.ate ? i : -1)).filter((i) => i >= 0);
  if (idx.length === 0) return { erro: `O período ${p.de} a ${p.ate} não tem meses lidos pelo app (de ${meses[0] ?? "?"} a ${meses[meses.length - 1] ?? "?"}).` };
  const centros: any[] = Array.isArray(resp?.centros) ? resp.centros : [];
  const linhas = centros
    .filter((c) => !ccu || String(c?.codccu) === ccu)
    .map((c) => ({
      ccu: String(c?.codccu ?? ""),
      nome: limparTexto(c?.nome),
      tipo: c?.tipo === "ADMINISTRATIVO" ? "ADMINISTRATIVO" : "CONTRATO",
      receita_liquida: soma(c?.receita, idx),
      retencoes: soma(c?.retencoes, idx),
      receita_sem_nota: soma(c?.semNota, idx),
    }));
  const ordenadas = linhas.sort((a, b) => b.receita_liquida - a.receita_liquida);
  const MAX = ccu ? 5 : 40;
  const total = (f: (l: (typeof linhas)[number]) => number) => arred(linhas.reduce((s, l) => s + f(l), 0));
  return {
    periodo: p,
    mes_atual: typeof resp?.mesAtual === "string" ? resp.mesAtual : null,
    meses_no_periodo: idx.length,
    atualizado_em: typeof resp?.medicaoAtualizadaEm === "string" ? resp.medicaoAtualizadaEm : null,
    filtro_de_contratos_ativo: typeof resp?.selecaoAtiva === "number" ? resp.selecaoAtiva : null,
    sem_dado_para_o_centro: ccu ? linhas.length === 0 : undefined,
    total: { receita_liquida: total((l) => l.receita_liquida), retencoes: total((l) => l.retencoes), receita_sem_nota: total((l) => l.receita_sem_nota) },
    centros: ordenadas.slice(0, MAX),
    omitidos: Math.max(0, ordenadas.length - MAX),
    nota: "Só receita. Não inclui custo, pessoal, rateio ADM nem impostos da empresa.",
  };
}

const CONTA_DE_PESSOAL = /(sal[aá]rio|folha|pr[oó][- ]?labore|f[eé]rias|13[ºo°]\s*sal|rescis|remunera|fgts|inss)/i;
// Contas de prestacao de servico de pessoa juridica (PJ): tambem ficam fora, porque num centro com um unico prestador o total da conta revelaria o valor dele.
const CONTA_DE_PJ = /(\bPJ\b|pessoa\s+jur[ií]dica|servi[cç]os?\s+terceiros?\s+PJ)/i;

/** Custo por conta no periodo. Fora: grupo "Pessoal", contas com cara de remuneracao e contas de prestacao de servico PJ (fase 1 nao trata folha, PJ nem timesheet). */
export function projetarCustos(resp: any, p: Periodo, opc: { base: "pagamento" | "competencia"; ccu?: string; conta?: string }) {
  if (opc.base === "competencia" && !resp?.temCompetencia) return { erro: "O custo por competência ainda não está disponível; use a base de pagamento." };
  const contratos: any[] = Array.isArray(resp?.contratos) ? resp.contratos : [];
  const q = opc.conta?.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  let omitidoPessoalOuPj = false;
  const saida = contratos
    .filter((c) => !opc.ccu || String(c?.codccu) === opc.ccu)
    .map((c) => {
      const contas = (Array.isArray(c?.contas) ? c.contas : [])
        .map((k: any) => {
          const serie: any[] = opc.base === "competencia" && Array.isArray(k?.mesesCompetencia) ? k.mesesCompetencia : Array.isArray(k?.meses) ? k.meses : [];
          const valor = arred(serie.filter((m) => typeof m?.competencia === "string" && m.competencia.slice(0, 7) >= p.de && m.competencia.slice(0, 7) <= p.ate).reduce((s, m) => s + num(m?.valor), 0));
          return { nome: limparTexto(k?.contaFinanceira, 100) ?? "", grupo: limparTexto(k?.grupoNome, 50), grupoCodigo: String(k?.grupoCodigo ?? ""), reembolsavel: k?.reembolsavel === true, valor };
        })
        .filter((k: any) => {
          if (k.grupoCodigo === "206" || CONTA_DE_PESSOAL.test(k.nome) || CONTA_DE_PJ.test(k.nome)) { if (k.valor !== 0) omitidoPessoalOuPj = true; return false; }
          return k.valor !== 0 && (!q || k.nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(q));
        })
        .sort((a: any, b: any) => b.valor - a.valor);
      const MAXC = opc.ccu ? 25 : 5;
      return {
        ccu: String(c?.codccu ?? ""),
        nome: limparTexto(c?.nome),
        total_periodo: arred(contas.reduce((s: number, k: any) => s + k.valor, 0)),
        contas: contas.slice(0, MAXC).map((k: any) => ({ conta: k.nome, grupo: k.grupo, reembolsavel: k.reembolsavel, valor: k.valor })),
        contas_omitidas: Math.max(0, contas.length - MAXC),
      };
    })
    .filter((c) => c.total_periodo !== 0 || !!opc.ccu)
    .sort((a, b) => b.total_periodo - a.total_periodo);
  const MAX = opc.ccu ? 3 : 15;
  return {
    periodo: p,
    base: opc.base,
    mes_atual: typeof resp?.mesCorrente === "string" ? resp.mesCorrente.slice(0, 7) : null,
    total: arred(saida.reduce((s, c) => s + c.total_periodo, 0)),
    centros: saida.slice(0, MAX),
    omitidos: Math.max(0, saida.length - MAX),
    nota: "Custo lançado por conta, sem folha e sem PJ" + (omitidoPessoalOuPj ? " (contas de pessoal e de prestadores PJ foram omitidas nesta fase)" : "") + ". Não inclui rateio ADM nem impostos da empresa.",
  };
}

/** Carteira de medicao por contrato. */
export function projetarCarteira(resp: any, p?: Periodo, ccu?: string) {
  const contratos: any[] = Array.isArray(resp?.contratos) ? resp.contratos : [];
  const linhas = contratos
    .filter((c) => !ccu || String(c?.codccu) === ccu)
    .map((c) => {
      const serie: any[] = Array.isArray(c?.serie) ? c.serie : [];
      const noPeriodo = p ? serie.filter((s) => typeof s?.mes === "string" && s.mes >= p.de && s.mes <= p.ate) : serie;
      return {
        ccu: c?.codccu ? String(c.codccu) : null,
        nome: limparTexto(c?.ccuNome, 100),
        contrato: limparTexto(c?.numOfi, 40),
        contratado: arred(num(c?.valorContratado)),
        medido_acumulado: arred(num(c?.valorMedido)),
        saldo: arred(num(c?.saldo)),
        percentual_medido: arred(num(c?.pct) * 100),
        percentual_fisico: arred(num(c?.pctFisico) * 100),
        medido_no_periodo: arred(noPeriodo.reduce((s, m) => s + num(m?.valor), 0)),
        ultimo_mes_com_medicao: c?.ultimoMes && typeof c.ultimoMes.mes === "string" ? { mes: c.ultimoMes.mes, valor: arred(num(c.ultimoMes.valor)) } : null,
        mais_de_um_ccu: c?.maisDeUmCcu === true,
      };
    })
    .sort((a, b) => b.saldo - a.saldo);
  const MAX = ccu ? 5 : 40;
  return {
    periodo: p ?? null,
    mes_atual: typeof resp?.mesAtual === "string" ? resp.mesAtual : null,
    atualizado_em: typeof resp?.atualizacao?.ultimaOk === "string" ? resp.atualizacao.ultimaOk : null,
    total: { contratado: arred(linhas.reduce((s, l) => s + l.contratado, 0)), medido_acumulado: arred(linhas.reduce((s, l) => s + l.medido_acumulado, 0)) },
    contratos: linhas.slice(0, MAX),
    omitidos: Math.max(0, linhas.length - MAX),
  };
}

/** Resumo do Comercial: contagens e valores por status e setor, e vigencias dos documentos externos. Sem contato nem responsavel (nomes de pessoas). */
export function projetarComercial(resp: any, f: { ano?: number; status?: string; setor?: string }, hoje: string) {
  const propostas: any[] = Array.isArray(resp?.propostas) ? resp.propostas : [];
  const lista = propostas.filter((x) => (!f.ano || x?.ano === f.ano) && (!f.status || x?.status === f.status) && (!f.setor || x?.setor === f.setor));
  const agrupar = (chave: string) => {
    const m = new Map<string, { quantidade: number; valor: number }>();
    for (const x of lista) {
      const k = limparTexto(x?.[chave], 60) ?? "(vazio)";
      const g = m.get(k) ?? { quantidade: 0, valor: 0 };
      g.quantidade += 1;
      g.valor = arred(g.valor + num(x?.valor));
      m.set(k, g);
    }
    return [...m.entries()].map(([nome, g]) => ({ nome, ...g })).sort((a, b) => b.valor - a.valor);
  };
  const contratos: any[] = Array.isArray(resp?.contratos) ? resp.contratos : [];
  const em90 = new Date(hoje + "T00:00:00Z"); em90.setUTCDate(em90.getUTCDate() + 90);
  const limite = em90.toISOString().slice(0, 10);
  const vencidos = contratos.filter((c) => typeof c?.vigenciaFim === "string" && c.vigenciaFim < hoje);
  const aVencer = contratos.filter((c) => typeof c?.vigenciaFim === "string" && c.vigenciaFim >= hoje && c.vigenciaFim <= limite);
  const resumo = (c: any) => ({ identificacao: limparTexto(c?.identificacao, 60), cliente: limparTexto(c?.cliente, 80), area: limparTexto(c?.area, 40), vigencia_fim: c?.vigenciaFim, situacao_reajuste: limparTexto(c?.statusReajuste, 60) });
  return {
    hoje,
    filtro: f,
    propostas: {
      quantidade: lista.length,
      valor_total: arred(lista.reduce((s, x) => s + num(x?.valor), 0)),
      por_status: agrupar("status"),
      por_setor: agrupar("setor"),
      recentes: [...lista].sort((a, b) => String(b?.dataStatus ?? "").localeCompare(String(a?.dataStatus ?? ""))).slice(0, 10).map((x) => ({
        numero: limparTexto(x?.numero, 30), ano: x?.ano ?? null, cliente: limparTexto(x?.cliente, 80), objeto: limparTexto(x?.objeto, 120), valor: x?.valor == null ? null : arred(num(x.valor)),
        status: limparTexto(x?.status, 40), setor: limparTexto(x?.setor, 40), data_envio: x?.dataEnvio ?? null, data_status: x?.dataStatus ?? null, motivo: limparTexto(x?.motivo, 120),
      })),
    },
    documentos_externos: { total: contratos.length, vencidos: vencidos.length, a_vencer_em_90_dias: aVencer.length, lista_vencidos: vencidos.slice(0, 10).map(resumo), lista_a_vencer: aVencer.slice(0, 10).map(resumo) },
  };
}
