// Comercial: leitura das duas planilhas da carga inicial (PURA: recebe as linhas ja lidas do Excel, sem arquivo nem banco).
// Acha o cabecalho pelo TEXTO (nao pela posicao), entao funciona mesmo se a planilha ganhar ou perder linhas no topo.
// Planilha 1 "Controle de propostas" (FOR 2.0.8) -> propostas. Planilha 2 "Lista 7.5 de documentos externos dos contratos" -> contratos.

import {
  SEM_STATUS,
  SETORES,
  anoDaProposta,
  chaveTexto,
  ehAditivo,
  normalizarNumero,
  normalizarStatus,
  numeroBr,
  paraData,
  partesDoNome,
  partesDoNumero,
  respostaDoc,
  textoCurto,
  textoLongo,
  type DadosContrato,
  type DadosProposta,
  type Setor,
} from "./regras";

type Linha = ReadonlyArray<unknown>;

export type PropostaImportada = Omit<DadosProposta, "status"> & { status: string; notasMensais: Record<string, string> };
export type ContratoImportado = DadosContrato;

export type LeituraPropostas = { ok: true; linhas: PropostaImportada[]; avisos: string[]; ignoradas: number } | { ok: false; erro: string };
export type LeituraContratos = { ok: true; linhas: ContratoImportado[]; avisos: string[]; ignoradas: number } | { ok: false; erro: string };

function acharCabecalho(aoa: ReadonlyArray<Linha>, serve: (chaves: string[]) => boolean): { indice: number; chaves: string[] } | null {
  const limite = Math.min(aoa.length, 80);
  for (let i = 0; i < limite; i++) {
    const chaves = (aoa[i] ?? []).map((c) => chaveTexto(c));
    if (serve(chaves)) return { indice: i, chaves };
  }
  return null;
}

const MESES: Record<string, string> = { JAN: "01", FEV: "02", MAR: "03", ABR: "04", MAI: "05", JUN: "06", JUL: "07", AGO: "08", SET: "09", OUT: "10", NOV: "11", DEZ: "12" };

function temValor(v: unknown): boolean {
  return v !== null && v !== undefined && String(v).trim() !== "";
}

export function lerPropostas(aoa: ReadonlyArray<Linha>): LeituraPropostas {
  const cab = acharCabecalho(aoa, (k) => k.includes("NOME PADRONIZADO") && k.includes("STATUS"));
  if (!cab) return { ok: false, erro: 'Não achei o cabeçalho da planilha de propostas (colunas "NOME PADRONIZADO" e "STATUS").' };
  const { chaves } = cab;
  const achar = (teste: (k: string) => boolean) => chaves.findIndex(teste);
  const col = {
    nome: achar((k) => k === "NOME PADRONIZADO"),
    numero: achar((k) => /^(N\S{0,2}|NUMERO)\s*(DA )?PROPOSTA$/.test(k)),
    dataSolicitacao: achar((k) => k.startsWith("DATA SOLIC")),
    dataEnvio: achar((k) => k.startsWith("DATA ENVIO")),
    receptor: achar((k) => k.startsWith("RECEPTOR")),
    referencia: achar((k) => k.startsWith("REFERENCIA")),
    responsavel: achar((k) => k.startsWith("RESPONSAVEL")),
    valor: achar((k) => k === "VALOR"),
    status: achar((k) => k === "STATUS"),
    dataStatus: achar((k) => k === "DATA STATUS"),
    motivo: achar((k) => k.startsWith("MOTIVO")),
    obs: achar((k) => k === "OBS" || k.startsWith("OBSERV")),
    setor: achar((k) => k === "SETOR"),
  };
  // acompanhamento mes a mes: "Contatos diversos anteriores a janeiro/2026" e "fev/26"..."dez/26"
  const notas: { coluna: number; chave: string }[] = [];
  chaves.forEach((k, i) => {
    const m = k.match(/^(JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)\/(\d{2})$/);
    if (m) notas.push({ coluna: i, chave: `20${m[2]}-${MESES[m[1]]}` });
    else if (k.startsWith("CONTATOS DIVERSOS")) notas.push({ coluna: i, chave: "antes" });
  });

  const linhas: PropostaImportada[] = [];
  const avisos: string[] = [];
  let ignoradas = 0;
  let semStatus = 0;
  let semAno = 0;
  let valorInvalido = 0;
  let anoVizinho: number | null = null; // ano da ultima linha comum lida: o aditivo sem data segue o bloco de linhas ao redor (como a planilha)
  const lerData = (l: Linha, c: number) => (c >= 0 ? paraData(l[c]) : null);

  for (let i = cab.indice + 1; i < aoa.length; i++) {
    const l = aoa[i] ?? [];
    const cel = (c: number): unknown => (c >= 0 ? l[c] : null);
    const nomePadrao = textoCurto(cel(col.nome), 300);
    const numeroBruto = textoCurto(cel(col.numero), 60) ?? (nomePadrao ? nomePadrao.split(" - ")[0] : null);
    if (!numeroBruto) {
      // linha sem numero nem nome: so' conta como ignorada se tinha algo nas colunas de dados (e nao e' linha em branco)
      const dadosAB = [col.dataSolicitacao, col.dataEnvio, col.receptor, col.referencia, col.responsavel, col.valor, col.status].some((c) => c >= 0 && temValor(l[c]));
      if (dadosAB) ignoradas++;
      continue;
    }
    const numero = normalizarNumero(numeroBruto);
    const statusLido = normalizarStatus(cel(col.status));
    if (!statusLido) semStatus++;
    const dataSolicitacao = lerData(l, col.dataSolicitacao);
    const partesNum = partesDoNumero(numero);
    // o ano do indicador segue a planilha (bloco de linhas), nao so' o numero: ver anoDaProposta
    const aditivo = ehAditivo(nomePadrao) || ehAditivo(numero);
    const ano = anoDaProposta({ anoNumero: partesNum.ano, anoData: dataSolicitacao ? dataSolicitacao.getUTCFullYear() : null, aditivo, anoVizinho });
    if (!aditivo && ano !== null) anoVizinho = ano;
    if (ano === null) semAno++;

    let valor: number | null = null;
    const bruto = cel(col.valor);
    if (temValor(bruto)) {
      valor = numeroBr(bruto);
      if (valor === null || valor < 0) {
        valorInvalido++;
        valor = null;
      }
    }
    const nome = partesDoNome(nomePadrao);
    const receptor = textoCurto(cel(col.receptor), 200);
    const cliente = nome.cliente ?? receptor;
    const contato = receptor && (!cliente || chaveTexto(receptor) !== chaveTexto(cliente)) ? receptor : null;
    const setorTxt = chaveTexto(cel(col.setor));
    const setor: Setor | null = (SETORES as ReadonlyArray<string>).includes(setorTxt) ? (setorTxt as Setor) : null;

    const notasMensais: Record<string, string> = {};
    for (const n of notas) {
      const t = textoLongo(l[n.coluna], 4000);
      if (t) notasMensais[n.chave] = t;
    }

    linhas.push({
      numero,
      ano: ano ?? 0,
      sequencia: partesNum.sequencia,
      cliente,
      objeto: nome.objeto,
      contato,
      referencia: textoLongo(cel(col.referencia), 4000),
      responsavel: textoCurto(cel(col.responsavel), 80),
      setor,
      valor,
      status: statusLido ?? SEM_STATUS,
      dataSolicitacao,
      dataEnvio: lerData(l, col.dataEnvio),
      dataStatus: lerData(l, col.dataStatus),
      motivo: textoCurto(cel(col.motivo), 300),
      observacao: textoLongo(cel(col.obs), 4000),
      notasMensais,
    });
  }
  if (semStatus) avisos.push(`${semStatus} linha(s) sem status reconhecido entraram como "${SEM_STATUS}".`);
  if (semAno) avisos.push(`${semAno} linha(s) sem ano (nem no número nem na data de solicitação) entraram com ano 0.`);
  if (valorInvalido) avisos.push(`${valorInvalido} valor(es) ilegíveis ficaram em branco.`);
  if (!linhas.length) return { ok: false, erro: "A planilha de propostas não tem nenhuma linha com número ou nome padronizado." };
  return { ok: true, linhas, avisos, ignoradas };
}

export function lerContratos(aoa: ReadonlyArray<Linha>): LeituraContratos {
  const cab = acharCabecalho(aoa, (k) => k.some((x) => x.startsWith("IDENTIFICACAO DO DOCUMENTO")) && k.some((x) => x.startsWith("VIGENCIA")));
  if (!cab) return { ok: false, erro: 'Não achei o cabeçalho da lista de contratos (colunas "IDENTIFICAÇÃO DO DOCUMENTO" e "VIGÊNCIA").' };
  const { chaves } = cab;
  const achar = (teste: (k: string) => boolean) => chaves.findIndex(teste);
  const col = {
    identificacao: achar((k) => k.startsWith("IDENTIFICACAO DO DOCUMENTO")),
    item: achar((k) => k === "ITEM"),
    emissao: achar((k) => k.startsWith("EMISSAO")),
    vigencia: achar((k) => k.startsWith("VIGENCIA")),
    area: achar((k) => k === "AREA"),
    objeto: achar((k) => k.startsWith("OBJETO")),
    cliente: achar((k) => k.startsWith("CLIENTE")),
    contrato: achar((k) => k.startsWith("CONTRATO /") || k === "CONTRATO"),
    distribuicao: achar((k) => k.startsWith("CONTROLE DE DISTRIBUICAO")),
    gerente: achar((k) => k.startsWith("GERENTE")),
    fisico: achar((k) => k.includes("MEIO FISICO")),
    digital: achar((k) => k.includes("MEIO DIGITAL")),
    artPrincipal: achar((k) => k.startsWith("ART PRINCIPAL")),
    artEquipe: achar((k) => k.startsWith("ART EQUIPE")),
    limiteReajuste: achar((k) => k.startsWith("DATA LIMITE PLEITO")),
    statusReajuste: achar((k) => k.startsWith("STATUS DO PLEITO")),
    atualizacao: achar((k) => k.startsWith("CONTROLE DE ATUALIZACAO")),
    obs: achar((k) => k === "OBS" || k.startsWith("OBSERV")),
  };
  const linhas: ContratoImportado[] = [];
  const avisos: string[] = [];
  let ignoradas = 0;
  let semVigencia = 0;

  for (let i = cab.indice + 1; i < aoa.length; i++) {
    const l = aoa[i] ?? [];
    const cel = (c: number): unknown => (c >= 0 ? l[c] : null);
    const identificacao = textoCurto(cel(col.identificacao), 160);
    if (!identificacao) {
      if (l.some((v) => temValor(v))) ignoradas++;
      continue;
    }
    const vigenciaFim = col.vigencia >= 0 ? paraData(l[col.vigencia]) : null;
    if (!vigenciaFim) semVigencia++;
    const areaTxt = chaveTexto(cel(col.area));
    const area: Setor | null = (SETORES as ReadonlyArray<string>).includes(areaTxt) ? (areaTxt as Setor) : null;
    const reajuste = textoCurto(cel(col.statusReajuste), 160);
    linhas.push({
      identificacao,
      item: textoCurto(cel(col.item), 80) ?? "—",
      emissao: col.emissao >= 0 ? paraData(l[col.emissao]) : null,
      vigenciaFim,
      area,
      objeto: textoLongo(cel(col.objeto), 2000),
      cliente: textoCurto(cel(col.cliente), 200),
      contrato: textoCurto(cel(col.contrato), 120),
      distribuicao: textoCurto(cel(col.distribuicao), 120),
      gerente: textoCurto(cel(col.gerente), 120),
      fisicoNaPasta: respostaDoc(cel(col.fisico)),
      digitalNaPasta: respostaDoc(cel(col.digital)),
      artPrincipal: respostaDoc(cel(col.artPrincipal)),
      artEquipe: respostaDoc(cel(col.artEquipe)),
      dataLimiteReajuste: col.limiteReajuste >= 0 ? paraData(l[col.limiteReajuste]) : null,
      statusReajuste: reajuste && reajuste !== "-" ? reajuste : null,
      controleAtualizacao: col.atualizacao >= 0 ? paraData(l[col.atualizacao]) : null,
      observacao: textoLongo(cel(col.obs), 4000),
    });
  }
  if (semVigencia) avisos.push(`${semVigencia} documento(s) sem data de vigência (ficam como "sem vigência" até alguém preencher).`);
  if (!linhas.length) return { ok: false, erro: "A lista de contratos não tem nenhuma linha com identificação do documento." };
  return { ok: true, linhas, avisos, ignoradas };
}

export type ResumoPropostas = {
  total: number;
  porAno: { ano: number; quantidade: number; porStatus: { status: string; quantidade: number; valor: number }[] }[];
};

/** Conferencia da carga: por ano, quantas propostas e quanto em valor por status (para bater com a aba Dados da planilha). */
export function resumirPropostas(linhas: ReadonlyArray<{ ano: number; status: string; valor: number | null }>): ResumoPropostas {
  const anos = new Map<number, Map<string, { quantidade: number; valor: number }>>();
  for (const p of linhas) {
    const porStatus = anos.get(p.ano) ?? new Map<string, { quantidade: number; valor: number }>();
    const atual = porStatus.get(p.status) ?? { quantidade: 0, valor: 0 };
    atual.quantidade += 1;
    atual.valor += p.valor ?? 0;
    porStatus.set(p.status, atual);
    anos.set(p.ano, porStatus);
  }
  const porAno = [...anos.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([ano, porStatus]) => ({
      ano,
      quantidade: [...porStatus.values()].reduce((s, v) => s + v.quantidade, 0),
      porStatus: [...porStatus.entries()].map(([status, v]) => ({ status, quantidade: v.quantidade, valor: Math.round(v.valor * 100) / 100 })).sort((a, b) => b.quantidade - a.quantidade),
    }));
  return { total: linhas.length, porAno };
}
