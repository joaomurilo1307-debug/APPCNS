// Carteira: leitura do arquivo exportado da Central do Nucleo (JSON). PURO (sem banco): a rota grava; aqui so' se interpreta e se confere.
// Aceita uma lista, um objeto { items, conceitos } ou uma linha por item (JSONL). O que nao tem coluna na Carteira vai para `extra`, sem perder nada.

import { chaveEnum, chaveTexto, dataIso, lerEtapa, lerHorizonte, lerPrioridade, lerSituacao, lerTipo } from "./regras";
import { LIMITE_NOME, type Etapa, type Horizonte, type Prioridade, type Situacao, type TipoItem } from "./tipos";

export type ItemImportado = {
  origem: string | null;
  numero: number | null;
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
  respChave: string | null;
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
  extra: Record<string, unknown> | null;
};

export type ItemParaGravar = Omit<ItemImportado, "numero"> & { numero: number };

export type LeituraArquivo = { itens: ItemImportado[]; conceitos: number; avisos: string[] };

// campos da Central que a Carteira ja tem em coluna: o resto vai para `extra`
const CONHECIDOS = new Set([
  "id", "n", "nome", "completo", "tipo", "area", "grupo", "horizonte", "prioridade", "etapa", "status", "duvida", "arquivado", "resp", "prazo",
  "proximo", "proximoData", "precisa", "objetivo", "obs", "onde", "bloqueio", "impacto", "urgencia", "esforco", "risco", "ordem", "situacao", "standby",
]);

function texto(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/\r\n/g, "\n").trim();
  return t ? t.slice(0, max) : null;
}

function inteiro(v: unknown, min: number, max: number): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null;
}

function lerItem(o: Record<string, unknown>, posicao: number, avisos: string[]): ItemImportado | null {
  const nome = typeof o.nome === "string" ? o.nome.replace(/\s+/g, " ").trim().slice(0, LIMITE_NOME) : "";
  if (!nome) {
    avisos.push(`Registro ${posicao}: sem nome, ignorado.`);
    return null;
  }
  const rotulo = `Registro ${posicao} (${nome})`;
  const vazio = (v: unknown) => v === undefined || v === null || v === "";

  let tipo: TipoItem = "PROJETO";
  if (!vazio(o.tipo)) {
    const t = lerTipo(o.tipo);
    if (t) tipo = t;
    else avisos.push(`${rotulo}: tipo "${String(o.tipo)}" não reconhecido, ficou como Projeto.`);
  }

  let horizonte: Horizonte | null = null;
  if (!vazio(o.horizonte)) {
    horizonte = lerHorizonte(o.horizonte);
    if (!horizonte) avisos.push(`${rotulo}: horizonte "${String(o.horizonte)}" não reconhecido, ficou sem horizonte.`);
  }

  let prioridade: Prioridade | null = null;
  if (!vazio(o.prioridade)) {
    prioridade = lerPrioridade(o.prioridade);
    if (!prioridade) avisos.push(`${rotulo}: prioridade "${String(o.prioridade)}" não reconhecida, ficou sem prioridade.`);
  }

  let etapa: Etapa = "NAO_INICIADO";
  if (!vazio(o.etapa)) {
    const e = lerEtapa(o.etapa);
    if (e) etapa = e;
    else avisos.push(`${rotulo}: etapa "${String(o.etapa)}" não reconhecida, ficou como Não iniciado.`);
  }

  // "status" da Central mistura situacao e estado: Pausado = stand by, Concluido = etapa concluida, o resto e' a situacao
  let situacao: Situacao | null = null;
  let standby = o.standby === true;
  const st = chaveEnum(o.status);
  if (st === "PAUSADO" || st === "STAND_BY" || st === "STANDBY") standby = true;
  else if (st === "CONCLUIDO") etapa = "CONCLUIDO";
  else if (st) {
    situacao = lerSituacao(st);
    if (!situacao) avisos.push(`${rotulo}: status "${String(o.status)}" não reconhecido, ignorado.`);
  }
  if (!situacao && !vazio(o.situacao)) situacao = lerSituacao(o.situacao);
  if (etapa === "CONCLUIDO") {
    standby = false;
    situacao = null;
  }

  const data = (v: unknown, campo: string): string | null => {
    if (vazio(v)) return null;
    const d = typeof v === "string" ? dataIso(v) : null;
    if (!d) avisos.push(`${rotulo}: ${campo} "${String(v)}" não é uma data válida (aaaa-mm-dd), ignorada.`);
    return d;
  };

  const extra: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if (!CONHECIDOS.has(k) && v !== null && v !== undefined && v !== "") extra[k] = v;
  }

  const id = typeof o.id === "string" ? o.id.trim() : "";
  const resp = typeof o.resp === "string" ? chaveTexto(o.resp) : "";

  return {
    origem: id ? `central:${id}` : null,
    numero: inteiro(o.n, 1, 100000),
    nome,
    nomeCompleto: texto(o.completo, 300),
    tipo,
    area: texto(o.area, 80),
    tema: texto(o.grupo, 80),
    horizonte,
    prioridade,
    etapa,
    situacao,
    standby,
    duvida: o.duvida === true,
    arquivado: o.arquivado === true,
    respChave: resp || null,
    prazo: data(o.prazo, "o prazo"),
    proximoPasso: texto(o.proximo, 300),
    proximoPassoData: data(o.proximoData, "a data do próximo passo"),
    precisa: texto(o.precisa, 4000),
    resultadoEsperado: texto(o.objetivo, 4000),
    observacao: texto(o.obs, 4000),
    onde: texto(o.onde, 300),
    bloqueio: texto(o.bloqueio, 300),
    impacto: inteiro(o.impacto, 1, 5),
    urgencia: inteiro(o.urgencia, 1, 5),
    esforco: inteiro(o.esforco, 1, 5),
    risco: inteiro(o.risco, 1, 5),
    ordem: typeof o.ordem === "number" && Number.isFinite(o.ordem) ? Math.round(o.ordem) : 0,
    extra: Object.keys(extra).length ? extra : null,
  };
}

export function lerArquivoCentral(bruto: string): LeituraArquivo {
  const avisos: string[] = [];
  const conteudo = bruto.replace(/^\uFEFF/, "").trim();
  if (!conteudo) return { itens: [], conceitos: 0, avisos: ["O arquivo está vazio."] };

  let registros: unknown[] = [];
  let conceitos = 0;
  let json: unknown;
  let ehJson = true;
  try {
    json = JSON.parse(conteudo);
  } catch {
    ehJson = false;
  }

  if (ehJson) {
    if (Array.isArray(json)) registros = json;
    else if (json && typeof json === "object") {
      const p = json as Record<string, unknown>;
      const lista = Array.isArray(p.items) ? p.items : Array.isArray(p.itens) ? p.itens : null;
      if (lista) {
        registros = lista;
        if (Array.isArray(p.conceitos)) conceitos = p.conceitos.length;
      } else registros = [json];
    } else avisos.push("O arquivo não tem itens.");
  } else {
    // uma linha por item
    conteudo
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .forEach((linha, i) => {
        try {
          registros.push(JSON.parse(linha));
        } catch {
          avisos.push(`Linha ${i + 1}: não é JSON, ignorada.`);
        }
      });
    if (registros.length === 0) return { itens: [], conceitos: 0, avisos: ["O arquivo não está em JSON (nem uma linha por item). Nada foi lido.", ...avisos] };
  }

  const itens: ItemImportado[] = [];
  const vistos = new Set<string>();
  registros.forEach((r, i) => {
    const posicao = i + 1;
    if (!r || typeof r !== "object" || Array.isArray(r)) {
      avisos.push(`Registro ${posicao}: não é um item, ignorado.`);
      return;
    }
    const o = r as Record<string, unknown>;
    // conceito da Cartilha (Fase 2): tem corpo ou categoria e nao tem nome
    if (typeof o.nome !== "string" && (typeof o.corpo === "string" || typeof o.categoria === "string")) {
      conceitos++;
      return;
    }
    const item = lerItem(o, posicao, avisos);
    if (!item) return;
    if (item.origem) {
      if (vistos.has(item.origem)) {
        avisos.push(`Registro ${posicao} (${item.nome}): repetido no arquivo, ignorado.`);
        return;
      }
      vistos.add(item.origem);
    }
    itens.push(item);
  });

  return { itens, conceitos, avisos };
}

/** Numeros dos itens novos: mantem o que o arquivo traz se estiver livre; repetido ou ocupado recebe o seguinte ao maior. */
export function atribuirNumeros(itens: ReadonlyArray<ItemImportado>, usados: ReadonlySet<number>): ItemParaGravar[] {
  const ocupados = new Set<number>(usados);
  let maximo = 0;
  ocupados.forEach((n) => {
    if (n > maximo) maximo = n;
  });
  for (const i of itens) if (i.numero != null && i.numero > maximo) maximo = i.numero;
  const saida: ItemParaGravar[] = [];
  for (const i of itens) {
    let numero = i.numero;
    if (numero == null || ocupados.has(numero)) numero = ++maximo;
    ocupados.add(numero);
    saida.push({ ...i, numero });
  }
  return saida;
}

/** Quem ja foi importado (pela origem) nao entra de novo: a importacao pode ser repetida sem duplicar nem sobrescrever edicoes. */
export function planoDeImportacao(itens: ReadonlyArray<ItemImportado>, origensExistentes: ReadonlySet<string>, numerosUsados: ReadonlySet<number>): { novos: ItemParaGravar[]; jaExistem: number } {
  const faltam = itens.filter((i) => !i.origem || !origensExistentes.has(i.origem));
  return { novos: atribuirNumeros(faltam, numerosUsados), jaExistem: itens.length - faltam.length };
}

/** Quantos itens cada responsavel (chave da Central, ex.: "ana") tem no arquivo: a tela pede para ligar cada chave a uma pessoa do app. */
export function resumoResponsaveis(itens: ReadonlyArray<Pick<ItemImportado, "respChave">>): Array<{ chave: string; quantidade: number }> {
  const mapa = new Map<string, number>();
  for (const i of itens) if (i.respChave) mapa.set(i.respChave, (mapa.get(i.respChave) ?? 0) + 1);
  return Array.from(mapa.entries())
    .map(([chave, quantidade]) => ({ chave, quantidade }))
    .sort((a, b) => b.quantidade - a.quantidade || a.chave.localeCompare(b.chave, "pt-BR"));
}
