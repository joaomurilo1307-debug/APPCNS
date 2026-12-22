// Catalogo de telas e documentos que o assistente pode indicar, e o montador do link "Ver a conta".
// So' entram telas que existem no app (conferidas em src/app/(app) e em docs/rito-de-gestao.md, secao Filtros). O link e' montado AQUI,
// com valores validados: o modelo nunca escreve o endereco. Nao ha link para Custo de pessoal nem PJs (fora da fase 1).
import { z } from "zod";
import type { ModuloId } from "@/lib/acesso/catalogo";

export type TelaId = "rito" | "resultado" | "custos" | "medicao" | "contratos" | "comercial" | "p0" | "previsao";

export type TelaDef = {
  id: TelaId;
  nome: string;
  caminho: string;
  /** a pessoa precisa entrar em ALGUM destes modulos para receber o link */
  modulos: ReadonlyArray<ModuloId>;
  para: string;
  palavras: ReadonlyArray<string>;
};

export const TELAS: ReadonlyArray<TelaDef> = [
  { id: "rito", nome: "Rito de Gestão", caminho: "/rito-de-gestao", modulos: ["rito_gestao"], para: "Faturamento, resultado operacional, custo ADM e lucro por área e por contrato, mais carteira de medição e comercial. Só consulta.", palavras: ["rito", "lucro", "faturamento", "area", "carteira", "adm", "margem"] },
  { id: "resultado", nome: "Resultado operacional", caminho: "/resultado-operacional", modulos: ["resultado_operacional"], para: "Receita, custo e resultado por contrato, mês a mês, com filtros e comparações; abre a composição de cada contrato.", palavras: ["resultado", "margem", "receita", "custo", "contrato", "dre", "lucro"] },
  { id: "custos", nome: "Custo por centro de custo", caminho: "/custos/plano-de-contas", modulos: ["custos"], para: "Custo realizado do Senior por conta financeira e centro de custo; inclui a visão Ao vivo, lançamento a lançamento.", palavras: ["custo", "conta", "plano", "ao vivo", "pagamento", "competencia", "lancamento"] },
  { id: "medicao", nome: "Receita e medição", caminho: "/medicao", modulos: ["medicao"], para: "Contratado, medido, saldo, notas e recebimento por contrato.", palavras: ["medicao", "medido", "contratado", "saldo", "nota", "faturamento", "receita", "carteira"] },
  { id: "contratos", nome: "Contratos", caminho: "/contratos", modulos: ["contratos"], para: "Contratos e centros de custo; a ficha de cada contrato tem a aba Resultado.", palavras: ["contrato", "centro", "ccu", "ficha", "cliente", "vigencia"] },
  { id: "comercial", nome: "Comercial", caminho: "/comercial", modulos: ["comercial"], para: "Propostas comerciais (status, valores, indicador de fechamento) e documentos externos dos contratos (vigências e alertas).", palavras: ["comercial", "proposta", "fechamento", "vigencia", "reajuste", "documento"] },
  { id: "p0", nome: "P0 dos contratos", caminho: "/p0", modulos: ["p0"], para: "Ficha do contrato (P0).", palavras: ["p0", "ficha", "contrato"] },
  { id: "previsao", nome: "Previsão por centro de custo", caminho: "/previsao", modulos: ["previsao"], para: "Previsão mensal por centro de custo.", palavras: ["previsao", "projetado", "mensal"] },
];

export const DOCUMENTOS: ReadonlyArray<{ arquivo: string; assunto: string; palavras: ReadonlyArray<string> }> = [
  { arquivo: "docs/resultado-operacional.md", assunto: "Como a tela Resultado Operacional calcula receita, custo, pessoal, rateio ADM e impostos.", palavras: ["resultado", "receita", "custo", "rateio", "imposto", "pessoal"] },
  { arquivo: "docs/rito-de-gestao.md", assunto: "O Rito de Gestão: abas, filtros (parâmetros do endereço), cartões e a gaveta 'De onde vem este número'.", palavras: ["rito", "filtro", "cartao", "carteira", "comercial", "lucro"] },
];

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Telas que a pessoa pode abrir (por modulo) e que combinam com o assunto. `modulosDaPessoa` vem do servidor, nunca do modelo. */
export function buscarTelas(assunto: string, modulosDaPessoa: ReadonlySet<string>) {
  const q = norm(assunto);
  const pontua = (palavras: ReadonlyArray<string>, extra: string) => palavras.filter((p) => q.includes(p)).length + (norm(extra).split(/\W+/).filter((w) => w.length > 3 && q.includes(w)).length > 0 ? 1 : 0);
  const telas = TELAS.filter((t) => t.modulos.some((m) => modulosDaPessoa.has(m)))
    .map((t) => ({ t, p: pontua(t.palavras, t.nome) }))
    .filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p)
    .map(({ t }) => ({ tela: t.id, nome: t.nome, caminho: t.caminho, para_que_serve: t.para }));
  const documentos = DOCUMENTOS.map((d) => ({ d, p: pontua(d.palavras, d.assunto) })).filter((x) => x.p > 0).map(({ d }) => ({ arquivo: d.arquivo, assunto: d.assunto }));
  return { telas, documentos };
}

// ---- link "Ver a conta" ----
const ANO = z.number().int().min(2026).max(2040);
const MES = z.number().int().min(1).max(12);
const DET = z.enum(["fat", "ro", "adm", "lucro", "custo", "margem", "pessoal", "impostos", "custos", "impostosTotal", "pessoalTotal"]);

export const ENTRADA_LINK = z
  .object({
    tela: z.enum(["rito", "resultado", "custos", "medicao", "contratos", "comercial", "p0", "previsao"]),
    ano: ANO.optional(),
    mes: MES.optional(),
    vis: z.enum(["Empresa", "ENGENHARIA", "AMBIENTAL"]).optional(),
    cli: z.string().trim().min(1).max(120).optional(),
    rec: z.enum(["liquida", "bruta"]).optional(),
    tipo: z.enum(["todos", "proprio", "reembolsavel"]).optional(),
    base: z.enum(["pagamento", "competencia"]).optional(),
    pes: z.enum(["1", "0"]).optional(),
    imp: z.enum(["1", "0"]).optional(),
    rad: z.enum(["1", "0"]).optional(),
    junto: z.enum(["1", "0"]).optional(),
    aba: z.string().regex(/^[a-z0-9_-]{1,30}$/).optional(),
    ccu: z.string().regex(/^\d{1,10}$/).optional(),
    det: DET.optional(),
    detm: z.enum(["mes", "acum"]).optional(),
  })
  .strict();
export type EntradaLink = z.infer<typeof ENTRADA_LINK>;

/**
 * Monta o caminho com filtros. So' valores do padrao saem do endereco (o app volta ao padrao com valor desconhecido, mas aqui nada desconhecido entra).
 * Filtros do Rito/Resultado: docs/rito-de-gestao.md (secao Filtros). Contratos: /contratos/<ccu> e ?aba=resultado.
 */
export function montarLink(e: EntradaLink, modulosDaPessoa: ReadonlySet<string>): { ok: true; caminho: string; nome: string } | { ok: false; erro: string } {
  const def = TELAS.find((t) => t.id === e.tela)!;
  if (!def.modulos.some((m) => modulosDaPessoa.has(m))) return { ok: false, erro: `A pessoa não tem acesso à tela ${def.nome}; não ofereça este link.` };
  const filtrosDaTela = e.tela === "rito" || e.tela === "resultado";
  const { tela, ...resto } = e;
  const usados = Object.entries(resto).filter(([, v]) => v !== undefined);
  if (e.tela === "contratos") {
    const fora = usados.filter(([k]) => k !== "ccu" && k !== "aba");
    if (fora.length) return { ok: false, erro: `Para Contratos só valem ccu e aba; recusado: ${fora.map(([k]) => k).join(", ")}.` };
    if (!e.ccu) return { ok: true, caminho: def.caminho, nome: def.nome };
    return { ok: true, caminho: `/contratos/${e.ccu}${e.aba === "resultado" ? "?aba=resultado" : ""}`, nome: def.nome };
  }
  if (!filtrosDaTela && usados.length) return { ok: false, erro: `Esta tela não aceita filtros no endereço; recusado: ${usados.map(([k]) => k).join(", ")}.` };
  const q = new URLSearchParams();
  const padrao: Record<string, string> = { vis: "Empresa", rec: "liquida", tipo: "todos", base: "pagamento", pes: "1", imp: "1", rad: "1", junto: "1" };
  for (const [k, v] of usados) {
    if (v === undefined || padrao[k] === String(v)) continue;
    q.set(k, String(v));
  }
  const qs = q.toString();
  return { ok: true, caminho: def.caminho + (qs ? `?${qs}` : ""), nome: def.nome };
}
