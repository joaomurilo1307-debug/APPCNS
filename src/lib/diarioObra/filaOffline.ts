// Diario de Obra SVPM sem internet (22/12/2026): o que o celular guarda e a fila de envio. PURO (sem navegador nem banco): o armazem e as
// chamadas ao servidor entram por parametro, para testar em tests/diario-obra-offline.test.ts. A parte do navegador fica em ./aparelho.ts.
//
// Regra geral: Salvar grava PRIMEIRO no aparelho e so' depois tenta enviar. Um item so' sai da fila quando o servidor confirmou.

import { mesmoRdo, rdoTemConteudo, type Rdo } from "./rdo";
import { cadastrosVazios, type Cadastros, type TipoCadastro } from "./cadastros";

export type ResumoDia = { data: string; completo: boolean; atividades: string; tempoManha: string; tempoTarde: string; pessoas: number; anexos: number; atualizadoPorNome: string | null; atualizadoEm: string };
export type Anexo = { id: string; nome: string; tipo: string; bytes: number; legenda: string; criadoPorNome: string | null; criadoEm: string };
export type Dia = {
  data: string;
  rdo: Rdo | null;
  anexos: Anexo[];
  criadoPorNome: string | null;
  criadoEm: string | null;
  atualizadoPorNome: string | null;
  atualizadoEm: string | null;
  legado: { assinaturaConsominas: string; assinaturaCliente: string; materialRecebido: string } | null;
  anterior: { data: string; rdo: Rdo } | null;
  folhaSugerida: string;
  podeEditar: boolean;
};

// ---------------------------------------------------------------- o que fica no aparelho

type DoUsuario = { chave: string; usuario: string };
export type DiaGuardado = DoUsuario & { dia: Dia; guardadoEm: string };
export type MesGuardado = DoUsuario & { mes: string; dias: ResumoDia[] };
export type CadastrosGuardados = DoUsuario & { cadastros: Cadastros };
export type Rascunho = DoUsuario & { data: string; rdo: Rdo; base: string | null; dePendente: boolean; salvoEm: string };
export type RelatorioPendente = DoUsuario & {
  usuarioNome: string;
  data: string;
  rdo: Rdo;
  /** versao do servidor que estava na tela quando a edicao comecou (null = nao havia relatorio) */
  base: string | null;
  /** o que ja' foi mandado e ficou sem resposta: se o servidor estiver com um destes, foi este aparelho que gravou (nao e' conflito) */
  enviados: Rdo[];
  /** muda a cada Salvar: diz se o relatorio foi salvo de novo enquanto o envio estava no meio */
  versao: string;
  guardadoEm: string;
  situacao: "aguardando" | "conflito" | "recusado";
  erro?: string;
  doServidor?: Dia;
};
export type FotoPendente = DoUsuario & { usuarioNome: string; data: string; nome: string; tipo: string; bytes: number; legenda: string; guardadoEm: string; situacao: "aguardando" | "recusado"; erro?: string };
/** Os bytes ficam a parte para listar a fila sem carregar as fotos. */
export type ArquivoGuardado = { chave: string; conteudo: ArrayBuffer };
export type CadastroPendente = DoUsuario & { tipo: TipoCadastro; nome: string; funcao: string; guardadoEm: string };

export type Lojas = {
  dias: DiaGuardado;
  meses: MesGuardado;
  cadastros: CadastrosGuardados;
  rascunhos: Rascunho;
  relatorios: RelatorioPendente;
  fotos: FotoPendente;
  arquivos: ArquivoGuardado;
  novosCadastros: CadastroPendente;
};
export type Loja = keyof Lojas;
export const LOJAS: Loja[] = ["dias", "meses", "cadastros", "rascunhos", "relatorios", "fotos", "arquivos", "novosCadastros"];

export interface Armazem {
  /** false = so' na memoria (o navegador nao deixou guardar): some ao fechar a pagina */
  permanente: boolean;
  ler<L extends Loja>(loja: L, chave: string): Promise<Lojas[L] | undefined>;
  listar<L extends Loja>(loja: L): Promise<Lojas[L][]>;
  gravar<L extends Loja>(loja: L, valor: Lojas[L]): Promise<void>;
  apagar(loja: Loja, chave: string): Promise<void>;
  /** le e grava sem ninguem no meio; `mudar` devolve o novo valor, null para apagar ou undefined para nao mexer */
  atualizar<L extends Loja>(loja: L, chave: string, mudar: (atual: Lojas[L] | undefined) => Lojas[L] | null | undefined): Promise<void>;
}

export function armazemNaMemoria(): Armazem {
  const lojas = new Map<Loja, Map<string, any>>(LOJAS.map((l) => [l, new Map()]));
  const de = (l: Loja) => lojas.get(l)!;
  return {
    permanente: false,
    ler: async (l, c) => de(l).get(c),
    listar: async (l) => Array.from(de(l).values()),
    gravar: async (l, v) => void de(l).set(v.chave, v),
    apagar: async (l, c) => void de(l).delete(c),
    atualizar: async (l, c, mudar) => {
      const novo = mudar(de(l).get(c));
      if (novo === null) de(l).delete(c);
      else if (novo !== undefined) de(l).set(c, novo);
    },
  };
}

/** Dados de cada pessoa ficam separados: num celular dividido, um nao ve nem envia o que e' do outro. */
export const chaveDe = (usuario: string, resto = "") => `${usuario}|${resto}`;

// ---------------------------------------------------------------- fila

/** O que o servidor respondeu, ja' traduzido. "sem_rede" inclui servidor fora do ar: tenta de novo depois. */
export type Resposta = { tipo: "ok"; dia?: Dia } | { tipo: "conflito"; dia: Dia } | { tipo: "recusado"; erro: string } | { tipo: "sem_rede" } | { tipo: "sem_sessao" };

export type Servidor = {
  relatorio(data: string, rdo: Rdo, base: string | null): Promise<Resposta>;
  foto(f: FotoPendente, conteudo: ArrayBuffer): Promise<Resposta>;
  cadastro(c: CadastroPendente): Promise<Resposta>;
};

export type Fila = { relatorios: RelatorioPendente[]; fotos: FotoPendente[]; cadastros: CadastroPendente[]; deOutros: string[] };
export const filaVazia = (): Fila => ({ relatorios: [], fotos: [], cadastros: [], deOutros: [] });

export async function lerFila(a: Armazem, usuario: string): Promise<Fila> {
  const [relatorios, fotos, cadastros] = await Promise.all([a.listar("relatorios"), a.listar("fotos"), a.listar("novosCadastros")]);
  const meu = (x: DoUsuario) => x.usuario === usuario;
  return {
    relatorios: relatorios.filter(meu).sort((x, y) => x.data.localeCompare(y.data)),
    fotos: fotos.filter(meu).sort((x, y) => x.guardadoEm.localeCompare(y.guardadoEm)),
    cadastros: cadastros.filter(meu).sort((x, y) => x.guardadoEm.localeCompare(y.guardadoEm)),
    deOutros: Array.from(new Set([...relatorios, ...fotos].filter((x) => !meu(x)).map((x) => x.usuarioNome || "outra pessoa"))),
  };
}

/** Salvar: poe o relatorio na fila. Se ja' havia um do mesmo dia esperando, substitui o conteudo e mantem a base e os envios sem resposta. */
export async function guardarRelatorio(a: Armazem, p: { usuario: string; usuarioNome: string; data: string; rdo: Rdo; base: string | null; versao: string; agora: string }) {
  const chave = chaveDe(p.usuario, p.data);
  await a.atualizar("relatorios", chave, (atual) => ({
    chave,
    usuario: p.usuario,
    usuarioNome: p.usuarioNome,
    data: p.data,
    rdo: p.rdo,
    base: atual ? atual.base : p.base,
    enviados: atual?.enviados ?? [],
    versao: p.versao,
    guardadoEm: p.agora,
    situacao: "aguardando",
  }));
}

/** Conflito: ficar com o que esta' no aparelho (passa a valer por cima da versao que o servidor mostrou). */
export const ficarComOMeu = (a: Armazem, chave: string) =>
  a.atualizar("relatorios", chave, (i) => i && { ...i, base: i.doServidor?.atualizadoEm ?? i.base, enviados: [], situacao: "aguardando", erro: undefined, doServidor: undefined });

export type ResultadoEnvio = { parou: null | "sem_rede" | "sem_sessao"; relatorios: string[]; fotos: string[]; cadastros: number };

/** Envia tudo o que esta' esperando (cadastros, relatorios e depois as fotos). Para no primeiro sinal de falta de rede ou de sessao. */
export async function enviarTudo(a: Armazem, usuario: string, servidor: Servidor, agora: () => string, aoMudar: () => void = () => {}): Promise<ResultadoEnvio> {
  const res: ResultadoEnvio = { parou: null, relatorios: [], fotos: [], cadastros: 0 };
  const parar = (t: "sem_rede" | "sem_sessao") => {
    res.parou = t;
    return res;
  };
  const fila = await lerFila(a, usuario);

  for (const c of fila.cadastros) {
    const r = await servidor.cadastro(c);
    if (r.tipo === "sem_rede" || r.tipo === "sem_sessao") return parar(r.tipo);
    // recusado = ja' existia no cadastro (ou nome invalido): o texto esta' no relatorio de qualquer jeito
    await a.apagar("novosCadastros", c.chave);
    if (r.tipo === "ok") res.cadastros++;
    aoMudar();
  }

  for (const { chave } of fila.relatorios) {
    // ate' 4 voltas: salvo de novo durante o envio, ou o servidor ja' tinha um envio nosso que ficou sem resposta
    for (let volta = 0; volta < 4; volta++) {
      const pego: { item?: RelatorioPendente } = {};
      await a.atualizar("relatorios", chave, (atual) => {
        if (!atual || atual.situacao !== "aguardando") return undefined;
        pego.item = atual;
        return { ...atual, enviados: [atual.rdo, ...atual.enviados.filter((e) => !mesmoRdo(e, atual.rdo))].slice(0, 5) };
      });
      const enviado = pego.item;
      if (!enviado) break;
      const r = await servidor.relatorio(enviado.data, enviado.rdo, enviado.base);
      if (r.tipo === "sem_rede" || r.tipo === "sem_sessao") return parar(r.tipo);
      let repetir = false;
      if (r.tipo === "ok") {
        if (r.dia) await a.gravar("dias", { chave, usuario, dia: r.dia, guardadoEm: agora() });
        await a.atualizar("relatorios", chave, (atual) => {
          if (!atual) return undefined;
          if (atual.versao === enviado.versao) return null;
          repetir = true;
          return { ...atual, base: r.dia?.atualizadoEm ?? atual.base, enviados: [] };
        });
        res.relatorios.push(enviado.data);
      } else if (r.tipo === "conflito") {
        const foiEste = !!r.dia.rdo && enviado.enviados.some((e) => mesmoRdo(e, r.dia.rdo));
        await a.atualizar("relatorios", chave, (atual) => {
          if (!atual) return undefined;
          repetir = foiEste;
          return foiEste ? { ...atual, base: r.dia.atualizadoEm } : { ...atual, situacao: "conflito", doServidor: r.dia };
        });
      } else {
        await a.atualizar("relatorios", chave, (atual) => {
          if (!atual) return undefined;
          repetir = atual.versao !== enviado.versao;
          return repetir ? undefined : { ...atual, situacao: "recusado", erro: r.erro };
        });
      }
      aoMudar();
      if (!repetir) break;
    }
  }

  for (const f of fila.fotos) {
    if (f.situacao !== "aguardando") continue;
    const arquivo = await a.ler("arquivos", f.chave);
    // removida pela pessoa enquanto a fila andava
    if (!arquivo || !(await a.ler("fotos", f.chave))) continue;
    const r = await servidor.foto(f, arquivo.conteudo);
    if (r.tipo === "sem_rede" || r.tipo === "sem_sessao") return parar(r.tipo);
    if (r.tipo === "ok") {
      await a.apagar("fotos", f.chave);
      await a.apagar("arquivos", f.chave);
      res.fotos.push(f.data);
    } else {
      await a.atualizar("fotos", f.chave, (atual) => atual && { ...atual, situacao: "recusado", erro: r.tipo === "recusado" ? r.erro : "Não foi possível enviar." });
    }
    aoMudar();
  }
  return res;
}

// ---------------------------------------------------------------- telas sem internet

/**
 * O dia para mostrar quando o servidor nao respondeu: a copia guardada ou, se nunca foi aberto neste aparelho, um dia em branco com o relatorio
 * anterior mais proximo que o aparelho conhece (para copiar cabecalho, equipe e marcos).
 */
export function diaSemInternet(data: string, guardados: DiaGuardado[], pendentes: RelatorioPendente[], podeEditar: boolean): Dia {
  const copia = guardados.find((g) => g.dia.data === data)?.dia;
  const conhecidos = new Map<string, Rdo>();
  for (const g of guardados) {
    if (g.dia.anterior) conhecidos.set(g.dia.anterior.data, g.dia.anterior.rdo);
  }
  for (const g of guardados) if (g.dia.rdo) conhecidos.set(g.dia.data, g.dia.rdo);
  for (const p of pendentes) conhecidos.set(p.data, p.rdo);
  const ultima = Array.from(conhecidos.keys()).filter((d) => d < data).sort().pop();
  const anterior = ultima ? { data: ultima, rdo: conhecidos.get(ultima)! } : null;
  if (copia) return { ...copia, anterior: anterior && (!copia.anterior || anterior.data >= copia.anterior.data) ? anterior : copia.anterior };
  const folha = Number(anterior?.rdo.folha);
  return {
    data,
    rdo: null,
    anexos: [],
    criadoPorNome: null,
    criadoEm: null,
    atualizadoPorNome: null,
    atualizadoEm: null,
    legado: null,
    anterior,
    folhaSugerida: Number.isInteger(folha) && folha > 0 ? String(folha + 1) : "",
    podeEditar,
  };
}

/** O calendario com o que ainda nao foi enviado por cima do que o servidor conhece. */
export function mesComPendentes(dias: ResumoDia[], relatorios: RelatorioPendente[], fotos: FotoPendente[], mes: string): Map<string, ResumoDia> {
  const m = new Map(dias.map((d) => [d.data, d]));
  for (const p of relatorios) {
    if (!p.data.startsWith(mes)) continue;
    m.set(p.data, {
      data: p.data,
      completo: rdoTemConteudo(p.rdo),
      atividades: p.rdo.atividades.slice(0, 140),
      tempoManha: p.rdo.tempoManha,
      tempoTarde: p.rdo.tempoTarde,
      pessoas: p.rdo.equipe.length,
      anexos: m.get(p.data)?.anexos ?? 0,
      atualizadoPorNome: p.usuarioNome,
      atualizadoEm: p.guardadoEm,
    });
  }
  for (const f of fotos) {
    if (!f.data.startsWith(mes)) continue;
    const d = m.get(f.data) ?? { data: f.data, completo: false, atividades: "", tempoManha: "", tempoTarde: "", pessoas: 0, anexos: 0, atualizadoPorNome: f.usuarioNome, atualizadoEm: f.guardadoEm };
    m.set(f.data, { ...d, anexos: d.anexos + 1 });
  }
  return new Map(Array.from(m.entries()).sort(([a], [b]) => a.localeCompare(b)));
}

export const ID_LOCAL = "aparelho-";

/** As listas de escolha com o que foi cadastrado sem internet e ainda nao subiu. */
export function cadastrosComPendentes(c: Cadastros, novos: CadastroPendente[]): Cadastros {
  const g = { ...cadastrosVazios(), ...c };
  for (const n of novos) {
    if (g[n.tipo].some((x) => x.nome === n.nome)) continue;
    g[n.tipo] = [...g[n.tipo], { id: `${ID_LOCAL}${n.chave}`, tipo: n.tipo, nome: n.nome, funcao: n.funcao }].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }
  return g;
}
