// Cliente da porta GravarOrdensCompra_8 (Sapiens G5, com.senior.g5.co.mcm.cpr.ordemcompra): cria UMA OC de servico.
// ESCREVE no Senior -- e cada tentativa com erro consome um numero de OC (visto em 29/11/2026: 17027/17028 pulados).
//
// Contrato: doc ERP 5.10.4 (documentacao.senior.com.br/gestaoempresarialerp/5.10.4/webservices/com_senior_g5_co_mcm_cpr_ordemcompra/)
// + XSD do tenant (...sapiens_Synccom_senior_g5_co_mcm_cpr_ordemcompra?xsd), conferidos em 02/12/2026. Numericos sao xs:double
// (ponto decimal). Aprendido em 29/11/2026 criando 11 OCs pela porta:
//   - identificadorSistema precisa ser sigla ativa da E000SIS (texto livre: "Sigla de sistema desconhecida"); hoje so' N8N existe;
//   - ideExt e' NUMBER(9): 10 digitos dao ORA-01438 e a OC nao e' gravada;
//   - parcelas especiais: temPar=S + parcelas com seqPar/vctPar/vlrPar;
//   - fechaOC=2 deixa a OC em SITOCP=9 e ela entra na aprovacao (17026 ficou SITAPR=ANA);
//   - item de PRODUTO cai na Regra 300 (regra LSP do tenant): so' servico.
// A resposta nao e' a prova do sucesso: quem chama rele a E420OCP.

const URL_PADRAO = "https://web01s1p.seniorcloud.com.br:30901/g5-senior-services/sapiens_Synccom_senior_g5_co_mcm_cpr_ordemcompra";

export type RateioOc = { codCcu: string; ctaFin: string; numPrj: string; codFpj: string; perCta: number; perRat: number; vlrCta: number; vlrRat: number };
export type OcServico = {
  codEmp: number; codFil: number; codFor: number; codCpg: string; codFpg: number; ideExt: number;
  emissao: string; vencimento: string; // yyyy-mm-dd
  valor: number; obs: string;
  codSer: string; tnsSer: string; uniMed: string; complemento: string;
  rateio: RateioOc[];
  camposUsuario: { campo: string; valor: string }[]; // ex.: USU_DATVECT, USU_NUMNFC
};
export type RespostaOc = { numOcp: string | null; mensagem: string; erroExecucao: string };

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const br = (iso: string) => iso.split("-").reverse().join("/");
const dbl = (v: number) => (Math.round(v * 100) / 100).toFixed(2);
const pct = (v: number) => (Math.round(v * 10000) / 10000).toFixed(4);
const tags = (l: [string, string | number | undefined | null][]) => l.filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => `<${k}>${esc(String(v))}</${k}>`).join("");

/** Rateio da OC em 2 niveis: perCta = % da conta no item; perRat = % do CC dentro da conta (E420RAT da 16751/16126). */
export function rateioEmDoisNiveis(linhas: { codCcu: string; ctaFin: string; numPrj: string; codFpj: string; valor: number }[], total: number): RateioOc[] {
  const porConta = new Map<string, number>();
  for (const l of linhas) porConta.set(l.ctaFin, (porConta.get(l.ctaFin) ?? 0) + l.valor);
  return linhas.map((l) => {
    const vlrCta = porConta.get(l.ctaFin)!;
    return { ...l, vlrRat: l.valor, vlrCta, perCta: (vlrCta / total) * 100, perRat: (l.valor / vlrCta) * 100 };
  });
}

export function montarEnvelopeOc(oc: OcServico, sigla: string, usuario: string, senha: string): string {
  if (!Number.isInteger(oc.ideExt) || oc.ideExt < 1 || oc.ideExt > 999_999_999) throw new Error("ideExt precisa ter até 9 dígitos.");
  if (!(oc.valor > 0)) throw new Error("Valor da OC inválido.");
  if (!oc.rateio.length) throw new Error("OC sem rateio.");
  if (Math.abs(oc.rateio.reduce((s, r) => s + r.vlrRat, 0) - oc.valor) > 0.005) throw new Error("O rateio precisa somar o valor da OC.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(oc.vencimento) || !/^\d{4}-\d{2}-\d{2}$/.test(oc.emissao)) throw new Error("Data inválida.");
  const rateios = oc.rateio
    .map((r) => `<rateiosServico>${tags([["codCcu", r.codCcu], ["codFpj", r.codFpj], ["ctaFin", r.ctaFin], ["numPrj", r.numPrj], ["perCta", pct(r.perCta)], ["perRat", pct(r.perRat)], ["vlrCta", dbl(r.vlrCta)], ["vlrRat", dbl(r.vlrRat)]])}</rateiosServico>`)
    .join("");
  const servico =
    `<servicos>${tags([["codSer", oc.codSer], ["cplIso", oc.complemento.slice(0, 250)], ["preUni", dbl(oc.valor)], ["qtdPed", "1"]])}` +
    `${rateios}${tags([["seqIso", 1], ["tnsSer", oc.tnsSer], ["uniMed", oc.uniMed]])}</servicos>`;
  const campos = oc.camposUsuario.map((c) => `<camposUsuarioDadosGerais>${tags([["cmpUsu", c.campo], ["vlrUsu", c.valor]])}</camposUsuarioDadosGerais>`).join("");
  const parcela = `<parcelas>${tags([["seqPar", 1], ["vctPar", br(oc.vencimento)], ["vlrPar", dbl(oc.valor)]])}</parcelas>`;
  const dados =
    `<dadosGerais>${campos}${tags([["codCpg", oc.codCpg], ["codEmp", oc.codEmp], ["codFil", oc.codFil], ["codFor", oc.codFor], ["codFpg", oc.codFpg], ["datEmi", br(oc.emissao)], ["fechaOC", 2], ["ideExt", oc.ideExt], ["obsOcp", oc.obs.slice(0, 1000)]])}` +
    `${parcela}${servico}${tags([["temPar", "S"], ["tipoProcessamento", 1]])}</dadosGerais>`;
  return (
    `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ser="http://services.senior.com.br">` +
    `<soapenv:Header/><soapenv:Body><ser:GravarOrdensCompra_8>` +
    `<user>${esc(usuario)}</user><password>${esc(senha)}</password><encryption>0</encryption>` +
    `<parameters>${dados}<fechaOC>2</fechaOC><identificadorSistema>${esc(sigla)}</identificadorSistema><tipoProcessamento>1</tipoProcessamento></parameters>` +
    `</ser:GravarOrdensCompra_8></soapenv:Body></soapenv:Envelope>`
  );
}

const desesc = (t: string) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const campo = (b: string, n: string) => desesc(new RegExp(`<(?:[\\w-]+:)?${n}\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${n}>`).exec(b)?.[1] ?? "").trim();

/** Numero da OC devolvido (0 = nao gravou) e os textos de retorno. */
export function lerRespostaOc(xml: string): RespostaOc {
  const falha = /<(?:[\w-]+:)?faultstring\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?faultstring>/.exec(xml);
  if (falha) return { numOcp: null, mensagem: "", erroExecucao: desesc(falha[1]).trim() };
  const num = campo(xml, "numOcp");
  return { numOcp: /^\d+$/.test(num) && num !== "0" ? num : null, mensagem: [campo(xml, "retorno"), campo(xml, "mensagemRetorno")].filter(Boolean).join(" · "), erroExecucao: campo(xml, "erroExecucao") };
}

export async function gravarOrdemCompra(oc: OcServico, fetchImpl: typeof fetch = fetch): Promise<RespostaOc> {
  const usuario = process.env.SENIOR_WS_SAPIENS_USER;
  const senha = process.env.SENIOR_WS_SAPIENS_PASSWORD;
  if (!usuario || !senha) throw new Error("Defina SENIOR_WS_SAPIENS_USER e SENIOR_WS_SAPIENS_PASSWORD no .env (nao versionado).");
  const sigla = process.env.SENIOR_OC_SIGLA?.trim() || "N8N"; // ponytail: trocar para APPCNS quando a sigla existir na E000SIS
  const r = await fetchImpl(process.env.SENIOR_WS_OC_URL?.trim() || URL_PADRAO, {
    method: "POST",
    headers: { "Content-Type": "text/xml; charset=UTF-8", SOAPAction: '""' },
    body: montarEnvelopeOc(oc, sigla, usuario, senha),
    signal: AbortSignal.timeout(90_000),
  });
  const lido = lerRespostaOc(await r.text());
  if (!r.ok && !lido.erroExecucao) lido.erroExecucao = `HTTP ${r.status} ao gravar a OC. Conferir na Senior antes de repetir.`;
  return lido;
}
