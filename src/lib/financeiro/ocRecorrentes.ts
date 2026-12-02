// Despesas recorrentes, Fase 3 (02/12/2026): com o documento do mes recebido, cria a OC no Senior (GravarOrdensCompra_8) com o
// valor e o vencimento reais, e leva os arquivos do mes para o dossie da OC (os aprovadores veem la). A OC entra na aprovacao
// normal (SITAPR=ANA), igual as 11 OCs criadas pela porta em 29/11/2026.
//
// Cada tentativa com erro consome um numero de OC no Senior, entao: o mes e' reservado (OC_GERANDO) antes de gravar; a prova
// do sucesso e' achar a OC relendo a E420OCP pela marca "[APPCNS-DR <ideExt>]" na observacao (a coluna IDEEXT nao responde
// no GetDBInfo); sem confirmacao, o mes fica reservado e a tela oferece "Conferir no Senior" em vez de gravar de novo.

import path from "path";
import { readFile } from "fs/promises";
import { prisma } from "@/lib/prisma";
import { consultarSenior } from "@/lib/senior/getDbInfo";
import { COD_EMP } from "@/lib/senior/ocsConferencia";
import { gravarOrdemCompra, rateioEmDoisNiveis, type OcServico, type RespostaOc } from "@/lib/senior/gravarOrdemCompra";
import { dossieParaAnexar } from "@/lib/acesso/anexosOc";
import { incluirAnexo } from "@/lib/dossie/anexos";
import { UPLOAD_DIR } from "@/lib/uploadValidation";
import { rateioDoTitulo, type LinhaRateioCad } from "./despesasRecorrentes";

const BASE_IDE_EXT = 710_000_000; // faixa propria do APPCNS para o identificador externo (NUMBER(9))
export const marcaDaOc = (ideExt: number) => `[APPCNS-DR ${ideExt}]`;
const br = (iso: string) => iso.split("-").reverse().join("/");

// ---------- modelo: ultima OC de servico do fornecedor ----------

export type ModeloOc = { numOcp: string; codCpg: string; codFpg: string; codSer: string; tnsSer: string; uniMed: string; complemento: string };

/** Ultima OC nao cancelada do fornecedor que tem item de servico: de onde vem condicao, forma de pagamento e servico. */
export async function modeloDaUltimaOc(codFor: string, consultar = consultarSenior): Promise<ModeloOc | null> {
  if (!/^\d+$/.test(codFor)) throw new Error("Fornecedor inválido.");
  // Sem OBSOCP: a coluna larga estoura o tempo do GetDBInfo
  const ocs = (await consultar(`SELECT NUMOCP, CODCPG, CODFPG, SITOCP FROM E420OCP WHERE CODEMP = ${COD_EMP} AND CODFOR = ${codFor} ORDER BY NUMOCP DESC`))
    .filter((o) => o.SITOCP !== "5")
    .slice(0, 10);
  if (!ocs.length) return null;
  const itens = await consultar(`SELECT NUMOCP, SEQISO, CODSER, CPLISO, UNIMED, TNSSER FROM E420ISO WHERE CODEMP = ${COD_EMP} AND NUMOCP IN (${ocs.map((o) => Number(o.NUMOCP)).join(", ")})`);
  for (const o of ocs) {
    const i = itens.filter((x) => x.NUMOCP === o.NUMOCP).sort((a, b) => Number(a.SEQISO) - Number(b.SEQISO))[0];
    if (i) return { numOcp: o.NUMOCP, codCpg: (o.CODCPG ?? "").trim(), codFpg: (o.CODFPG ?? "").trim(), codSer: (i.CODSER ?? "").trim(), tnsSer: (i.TNSSER ?? "").trim(), uniMed: (i.UNIMED ?? "").trim(), complemento: (i.CPLISO ?? "").trim() };
  }
  return null;
}

// ---------- criacao ----------

export type DepsOc = {
  gravar: (oc: OcServico) => Promise<RespostaOc>;
  /** Numero da OC que tem a marca; null = nao existe; lanca = nao deu pra conferir. */
  acharOc: (codFor: string, ideExt: number) => Promise<string | null>;
  anexar: (numOcp: string, cicloId: string, usuario: Usuario) => Promise<string[]>;
};
type Usuario = { id?: string | null; nome?: string | null };

export async function acharOcPelaMarca(codFor: string, ideExt: number, consultar = consultarSenior): Promise<string | null> {
  const l = await consultar(`SELECT NUMOCP FROM E420OCP WHERE CODEMP = ${COD_EMP} AND CODFOR = ${Number(codFor)} AND OBSOCP LIKE '%APPCNS-DR ${Number(ideExt)}%'`);
  return l[0]?.NUMOCP ?? null;
}

/** Arquivos do mes -> dossie da OC; NF-e do eDocs -> NF associada a OC (Conferencia de OC). Devolve avisos, nunca desfaz a OC. */
export async function anexarNaOc(numOcp: string, cicloId: string, u: Usuario): Promise<string[]> {
  const avisos: string[] = [];
  const c = await prisma.despesaRecorrenteCiclo.findUniqueOrThrow({ where: { id: cicloId }, include: { anexos: true, despesa: true } });
  if (c.anexos.length) {
    try {
      const dossie = await dossieParaAnexar(numOcp);
      for (const a of c.anexos) {
        try {
          await incluirAnexo(dossie.id, { nome: a.nome, bytes: new Uint8Array(await readFile(path.join(UPLOAD_DIR, a.caminho))) }, u);
        } catch (e) {
          avisos.push(`Arquivo ${a.nome} não foi para o dossiê: ${(e as Error).message}`);
        }
      }
    } catch (e) {
      avisos.push(`Dossiê da OC ${numOcp} não preparado: ${(e as Error).message}. Anexe pelo dossiê.`);
    }
  }
  if (c.docFonte === "EDOCS" && c.docChave && /^\d{44}$/.test(c.docChave)) {
    await prisma.nfAssociadaOC
      .create({
        data: {
          numOcp, codFil: c.despesa.codFil, chaveAcesso: c.docChave, numeroNf: c.docNumero ?? String(Number(c.docChave.slice(25, 34))), serie: String(Number(c.docChave.slice(22, 25))),
          emitente: c.despesa.fornecedorNome ?? c.despesa.codFor, emitenteDoc: c.docChave.slice(6, 20), valor: c.docValor ?? 0, emissao: c.docEmissao, associadoPor: u.nome ?? "APPCNS despesas recorrentes",
        },
      })
      .catch((e) => avisos.push(`NF-e não associada à OC na Conferência: ${(e as Error).message}`));
  }
  return avisos;
}

export const depsReais: DepsOc = { gravar: (oc) => gravarOrdemCompra(oc), acharOc: (f, i) => acharOcPelaMarca(f, i), anexar: anexarNaOc };

async function proximoIdeExt(): Promise<number> {
  const m = await prisma.despesaRecorrenteCiclo.aggregate({ _max: { ocIdeExt: true } });
  return Math.max(m._max.ocIdeExt ?? 0, BASE_IDE_EXT) + 1;
}

export type ResultadoOc = { ok: boolean; numOcp: string | null; mensagem: string; avisos: string[] };

/**
 * Cria a OC do mes. `valor`/`vencimento` vem da tela (padrao: valor do documento e vencimento previsto).
 * Recusa: mes sem documento, ja com OC (ou gerando), despesa sem servico/condicao/forma, vencimento no passado.
 */
export async function criarOcDoMes(cicloId: string, pedido: { valor: number; vencimento: string }, hoje: string, u: Usuario, deps: DepsOc = depsReais): Promise<ResultadoOc> {
  const c = await prisma.despesaRecorrenteCiclo.findUnique({ where: { id: cicloId }, include: { despesa: true } });
  if (!c) throw new Error("Mês não encontrado.");
  const d = c.despesa;
  if (c.status === "OC_CRIADA") throw new Error(`Este mês já tem a OC ${c.ocNumero}.`);
  if (c.status === "OC_GERANDO") throw new Error("A OC deste mês está sendo gerada ou ficou sem confirmação. Use “Conferir no Senior”.");
  if (c.status !== "DOC_RECEBIDO") throw new Error("Receba o documento do mês antes de criar a OC.");
  if (!d.ativa) throw new Error("Despesa desativada.");
  const faltam = [["serviço", d.codSer], ["transação do serviço", d.tnsSer], ["condição de pagamento", d.codCpg], ["forma de pagamento", d.codFpg]].filter(([, v]) => !v).map(([n]) => n);
  if (faltam.length) throw new Error(`Complete no cadastro da despesa: ${faltam.join(", ")}.`);
  if (!(pedido.valor > 0) || pedido.valor > 1e9) throw new Error("Valor da OC inválido.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(pedido.vencimento) || pedido.vencimento < hoje) throw new Error("Vencimento inválido (não pode ser no passado).");
  const valor = Math.round(pedido.valor * 100) / 100;
  const linhas = rateioDoTitulo(JSON.parse(d.rateio) as LinhaRateioCad[], valor);
  if (!linhas.length) throw new Error("Despesa sem rateio.");

  // reserva (concorrencia: so' um pedido passa do DOC_RECEBIDO para OC_GERANDO)
  let ideExt = 0;
  for (let tentativa = 0; tentativa < 3 && !ideExt; tentativa++) {
    const candidato = await proximoIdeExt();
    try {
      const n = await prisma.despesaRecorrenteCiclo.updateMany({
        where: { id: cicloId, status: "DOC_RECEBIDO" },
        data: { status: "OC_GERANDO", ocIdeExt: candidato, ocValor: valor, ocVencimento: new Date(`${pedido.vencimento}T00:00:00Z`), ocErro: null, ocAvisos: null },
      });
      if (!n.count) throw new Error("Outro pedido já está criando a OC deste mês.");
      ideExt = candidato;
    } catch (e: any) {
      if (e?.code !== "P2002") throw e; // ideExt pego por outro mes ao mesmo tempo: tenta o proximo
    }
  }
  if (!ideExt) throw new Error("Não foi possível reservar o identificador da OC. Tente de novo.");

  const comp = `${c.competencia.slice(5)}/${c.competencia.slice(0, 4)}`;
  const doc = [c.docNumero ? `NF/DOC ${c.docNumero}` : "", c.docValor != null ? `VALOR DOC ${c.docValor.toFixed(2)}` : ""].filter(Boolean).join(" ");
  const oc: OcServico = {
    codEmp: COD_EMP, codFil: Number(d.codFil), codFor: Number(d.codFor), codCpg: d.codCpg!, codFpg: Number(d.codFpg), ideExt,
    emissao: hoje, vencimento: pedido.vencimento, valor,
    obs: `DESPESA RECORRENTE ${d.descricao} ${comp}${doc ? ` - ${doc}` : ""} ${marcaDaOc(ideExt)}`,
    codSer: d.codSer!, tnsSer: d.tnsSer!, uniMed: d.uniMed || "UN", complemento: `${d.descricao} ${comp}`.toUpperCase(),
    rateio: rateioEmDoisNiveis(linhas.map((l) => ({ codCcu: l.codCcu, ctaFin: l.ctaFin ?? "", numPrj: l.numPrj ?? "1", codFpj: l.codFpj ?? "1", valor: l.valor })), valor),
    camposUsuario: [{ campo: "USU_DATVECT", valor: br(pedido.vencimento) }, ...(c.docNumero && /^\d{1,15}$/.test(c.docNumero) ? [{ campo: "USU_NUMNFC", valor: c.docNumero }] : [])],
  };

  let resp: RespostaOc | null = null;
  let falha = "";
  try { resp = await deps.gravar(oc); } catch (e) { falha = (e as Error).message; }
  const motivo = resp ? [resp.erroExecucao, resp.mensagem].filter(Boolean).join(" · ") : falha;
  let numOcp: string | null | undefined;
  try { numOcp = await deps.acharOc(d.codFor, ideExt); } catch { numOcp = undefined; }

  if (numOcp) return concluir(cicloId, numOcp, u, deps, motivo);
  if (numOcp === null) {
    await prisma.despesaRecorrenteCiclo.update({ where: { id: cicloId }, data: { status: "DOC_RECEBIDO", ocIdeExt: null, ocErro: `O Senior não criou a OC: ${motivo || "sem detalhe"}` } });
    return { ok: false, numOcp: null, mensagem: `O Senior não criou a OC: ${motivo || "sem detalhe"}`, avisos: [] };
  }
  await prisma.despesaRecorrenteCiclo.update({ where: { id: cicloId }, data: { ocErro: `Sem confirmação do Senior (${motivo || "sem resposta"}). Use “Conferir no Senior” antes de tentar de novo.` } });
  return { ok: false, numOcp: null, mensagem: "Sem confirmação do Senior. Use “Conferir no Senior” antes de tentar de novo.", avisos: [] };
}

async function concluir(cicloId: string, numOcp: string, u: Usuario, deps: DepsOc, motivo: string): Promise<ResultadoOc> {
  await prisma.despesaRecorrenteCiclo.update({ where: { id: cicloId }, data: { status: "OC_CRIADA", ocNumero: numOcp, ocCriadaPor: u.nome ?? "?", ocCriadaEm: new Date(), ocErro: null } });
  const avisos = await deps.anexar(numOcp, cicloId, u).catch((e) => [`Anexos não copiados: ${(e as Error).message}`]);
  if (avisos.length) await prisma.despesaRecorrenteCiclo.update({ where: { id: cicloId }, data: { ocAvisos: avisos.join("\n") } });
  await prisma.auditLog.create({ data: { userId: u.id ?? null, action: "DESPESA_RECORRENTE_OC_CRIADA", entityType: "DespesaRecorrenteCiclo", entityId: cicloId, metadata: JSON.stringify({ numOcp, motivo, avisos }) } });
  return { ok: true, numOcp, mensagem: `OC ${numOcp} criada no Senior e enviada para aprovação.`, avisos };
}

/** Mes que ficou OC_GERANDO sem confirmacao: rele o Senior. Achou -> OC_CRIADA; nao existe -> libera para tentar de novo. */
export async function conferirOcDoMes(cicloId: string, u: Usuario, deps: DepsOc = depsReais): Promise<ResultadoOc> {
  const c = await prisma.despesaRecorrenteCiclo.findUnique({ where: { id: cicloId }, include: { despesa: true } });
  if (!c) throw new Error("Mês não encontrado.");
  if (c.status !== "OC_GERANDO" || !c.ocIdeExt) throw new Error("Este mês não tem OC pendente de confirmação.");
  const numOcp = await deps.acharOc(c.despesa.codFor, c.ocIdeExt);
  if (numOcp) return concluir(cicloId, numOcp, u, deps, "confirmada depois");
  await prisma.despesaRecorrenteCiclo.update({ where: { id: cicloId }, data: { status: "DOC_RECEBIDO", ocIdeExt: null, ocErro: "A OC não foi criada no Senior. Pode tentar de novo." } });
  return { ok: false, numOcp: null, mensagem: "A OC não existe no Senior. O mês foi liberado para tentar de novo.", avisos: [] };
}
