// Diario de Obra SVPM sem internet: a fila de envio (src/lib/diarioObra/filaOffline.ts) e a conferencia de versao. Dados inventados.
import test from "node:test";
import assert from "node:assert/strict";
import { conflitoDeVersao, normalizarRdo, rdoVazio, type Rdo } from "../src/lib/diarioObra/rdo";
import { cadastrosVazios } from "../src/lib/diarioObra/cadastros";
import { armazemNaMemoria, cadastrosComPendentes, chaveDe, diaSemInternet, enviarTudo, ficarComOMeu, guardarRelatorio, lerFila, mesComPendentes, type Dia, type Resposta, type Servidor } from "../src/lib/diarioObra/filaOffline";

const rdo = (atividades: string, extra: Partial<Rdo> = {}): Rdo => normalizarRdo({ ...rdoVazio(), atividades, ...extra });
const agora = () => "2026-12-22T12:00:00.000Z";

/** Servidor de mentira com a mesma regra de versao do de verdade; `queda` simula a rede em cada chamada. */
function servidorFalso() {
  const dias = new Map<string, { rdo: Rdo; atualizadoEm: string; por: string }>();
  const fotos = new Map<string, string>();
  const quedas: ("antes" | "depois" | null)[] = [];
  let relogio = 0;
  let chamadas = 0;
  const dia = (d: string): Dia => {
    const x = dias.get(d);
    return { ...diaSemInternet(d, [], [], true), rdo: x?.rdo ?? null, atualizadoEm: x?.atualizadoEm ?? null, atualizadoPorNome: x?.por ?? null };
  };
  const gravar = (d: string, r: Rdo, por: string) => dias.set(d, { rdo: r, atualizadoEm: `v${++relogio}`, por });
  const comQueda = async (fazer: () => Resposta): Promise<Resposta> => {
    chamadas++;
    const q = quedas.shift() ?? null;
    if (q === "antes") return { tipo: "sem_rede" };
    const r = fazer();
    return q === "depois" ? { tipo: "sem_rede" } : r;
  };
  const s: Servidor = {
    relatorio: (d, r, base) =>
      comQueda(() => {
        if (conflitoDeVersao(dias.get(d) ?? null, base, r)) return { tipo: "conflito", dia: dia(d) };
        gravar(d, r, "celular");
        return { tipo: "ok", dia: dia(d) };
      }),
    foto: (f) => comQueda(() => (fotos.set(f.chave, f.data), { tipo: "ok" })),
    cadastro: () => comQueda(() => ({ tipo: "ok" })),
  };
  return { s, dias, fotos, quedas, gravar, dia, chamadas: () => chamadas };
}

const salvar = (a: ReturnType<typeof armazemNaMemoria>, data: string, r: Rdo, versao: string, base: string | null = null, usuario = "u1") =>
  guardarRelatorio(a, { usuario, usuarioNome: `Pessoa ${usuario}`, data, rdo: r, base, versao, agora: agora() });

test("versao: mesma base, conteudo igual e relatorio so' com foto nao sao conflito; mudanca de outra pessoa e'", () => {
  const atual = { atualizadoEm: "v2", rdo: rdo("do escritorio") };
  assert.equal(conflitoDeVersao(null, null, rdo("x")), false);
  assert.equal(conflitoDeVersao(atual, "v2", rdo("x")), false);
  assert.equal(conflitoDeVersao(atual, undefined, rdo("x")), false);
  assert.equal(conflitoDeVersao(atual, "v1", rdo("do escritorio")), false);
  assert.equal(conflitoDeVersao({ atualizadoEm: "v2", rdo: rdo("") }, null, rdo("x")), false);
  assert.equal(conflitoDeVersao(atual, "v1", rdo("x")), true);
  assert.equal(conflitoDeVersao(atual, null, rdo("x")), true);
});

test("sem rede o relatorio e a foto ficam na fila; com rede saem os dois e a fila esvazia", async () => {
  const a = armazemNaMemoria();
  const f = servidorFalso();
  await salvar(a, "2026-12-22", rdo("locacao"), "1");
  await a.gravar("arquivos", { chave: "foto1", conteudo: new ArrayBuffer(3) });
  await a.gravar("fotos", { chave: "foto1", usuario: "u1", usuarioNome: "Pessoa", data: "2026-12-22", nome: "a.jpg", tipo: "image/jpeg", bytes: 3, legenda: "", guardadoEm: agora(), situacao: "aguardando" });
  f.quedas.push("antes");
  assert.equal((await enviarTudo(a, "u1", f.s, agora)).parou, "sem_rede");
  assert.equal(f.chamadas(), 1, "para na primeira queda, sem insistir nos outros itens");
  let fila = await lerFila(a, "u1");
  assert.deepEqual([fila.relatorios.length, fila.fotos.length], [1, 1]);
  const r = await enviarTudo(a, "u1", f.s, agora);
  assert.deepEqual(r, { parou: null, relatorios: ["2026-12-22"], fotos: ["2026-12-22"], cadastros: 0 });
  fila = await lerFila(a, "u1");
  assert.deepEqual([fila.relatorios.length, fila.fotos.length], [0, 0]);
  assert.equal(await a.ler("arquivos", "foto1"), undefined);
  assert.equal((await a.ler("dias", chaveDe("u1", "2026-12-22")))?.dia.rdo?.atividades, "locacao");
});

test("resposta perdida: o servidor gravou, a pessoa mudou o texto e o reenvio nao vira conflito com ela mesma", async () => {
  const a = armazemNaMemoria();
  const f = servidorFalso();
  await salvar(a, "2026-12-22", rdo("primeira"), "1");
  f.quedas.push("depois");
  await enviarTudo(a, "u1", f.s, agora);
  await salvar(a, "2026-12-22", rdo("segunda"), "2");
  // um envio que nem saiu do aparelho no meio do caminho nao pode fazer esquecer o primeiro
  f.quedas.push("antes");
  await enviarTudo(a, "u1", f.s, agora);
  await salvar(a, "2026-12-22", rdo("terceira"), "3");
  await enviarTudo(a, "u1", f.s, agora);
  assert.equal(f.dias.get("2026-12-22")?.rdo.atividades, "terceira");
  assert.equal((await lerFila(a, "u1")).relatorios.length, 0);
});

test("outra pessoa gravou antes: nada e' sobrescrito ate' a pessoa escolher", async () => {
  const a = armazemNaMemoria();
  const f = servidorFalso();
  f.gravar("2026-12-22", rdo("escritorio"), "Escritorio");
  await salvar(a, "2026-12-22", rdo("campo"), "1", null);
  await enviarTudo(a, "u1", f.s, agora);
  const [item] = (await lerFila(a, "u1")).relatorios;
  assert.equal(item.situacao, "conflito");
  assert.equal(item.doServidor?.rdo?.atividades, "escritorio");
  assert.equal(f.dias.get("2026-12-22")?.rdo.atividades, "escritorio");
  const antes = f.chamadas();
  await enviarTudo(a, "u1", f.s, agora);
  assert.equal(f.chamadas(), antes, "conflito nao e' reenviado sozinho");
  await ficarComOMeu(a, item.chave);
  await enviarTudo(a, "u1", f.s, agora);
  assert.equal(f.dias.get("2026-12-22")?.rdo.atividades, "campo");
  assert.equal((await lerFila(a, "u1")).relatorios.length, 0);
});

test("ficar com o meu: se mudaram de novo no sistema, pergunta de novo em vez de apagar", async () => {
  const a = armazemNaMemoria();
  const f = servidorFalso();
  f.gravar("2026-12-22", rdo("escritorio 1"), "Escritorio");
  await salvar(a, "2026-12-22", rdo("campo"), "1", null);
  await enviarTudo(a, "u1", f.s, agora);
  await ficarComOMeu(a, chaveDe("u1", "2026-12-22"));
  f.gravar("2026-12-22", rdo("escritorio 2"), "Escritorio");
  await enviarTudo(a, "u1", f.s, agora);
  assert.equal((await lerFila(a, "u1")).relatorios[0].situacao, "conflito");
  assert.equal(f.dias.get("2026-12-22")?.rdo.atividades, "escritorio 2");
});

test("salvar de novo no meio do envio: a versao nova tambem vai, sem conflito", async () => {
  const a = armazemNaMemoria();
  const f = servidorFalso();
  await salvar(a, "2026-12-22", rdo("um"), "1");
  let primeira = true;
  const s: Servidor = {
    ...f.s,
    relatorio: async (d, r, b) => {
      const resposta = await f.s.relatorio(d, r, b);
      if (primeira) {
        primeira = false;
        await salvar(a, "2026-12-22", rdo("dois"), "2");
      }
      return resposta;
    },
  };
  await enviarTudo(a, "u1", s, agora);
  assert.equal(f.dias.get("2026-12-22")?.rdo.atividades, "dois");
  assert.equal((await lerFila(a, "u1")).relatorios.length, 0);
});

test("recusado e sessao vencida: o relatorio continua guardado", async () => {
  const a = armazemNaMemoria();
  const f = servidorFalso();
  await salvar(a, "2026-12-22", rdo("x"), "1");
  const r = await enviarTudo(a, "u1", { ...f.s, relatorio: async () => ({ tipo: "sem_sessao" }) }, agora);
  assert.equal(r.parou, "sem_sessao");
  assert.equal((await lerFila(a, "u1")).relatorios[0].situacao, "aguardando");
  await enviarTudo(a, "u1", { ...f.s, relatorio: async () => ({ tipo: "recusado", erro: "só consulta" }) }, agora);
  const [item] = (await lerFila(a, "u1")).relatorios;
  assert.deepEqual([item.situacao, item.erro], ["recusado", "só consulta"]);
});

test("celular dividido: um usuario nao ve nem envia o que e' do outro", async () => {
  const a = armazemNaMemoria();
  const f = servidorFalso();
  await salvar(a, "2026-12-22", rdo("da u1"), "1", null, "u1");
  const fila = await lerFila(a, "u2");
  assert.equal(fila.relatorios.length, 0);
  assert.deepEqual(fila.deOutros, ["Pessoa u1"]);
  await enviarTudo(a, "u2", f.s, agora);
  assert.equal(f.dias.size, 0);
});

test("dia nunca aberto, sem internet: traz o relatorio anterior mais proximo e a folha seguinte", () => {
  const f = servidorFalso();
  f.gravar("2026-12-18", rdo("sexta", { folha: "7", cliente: "Cliente X" }), "Ana");
  const guardado = { chave: "u1|2026-12-18", usuario: "u1", dia: f.dia("2026-12-18"), guardadoEm: agora() };
  const d = diaSemInternet("2026-12-22", [guardado], [], true);
  assert.equal(d.rdo, null);
  assert.equal(d.anterior?.data, "2026-12-18");
  assert.equal(d.folhaSugerida, "8");
  const pend = { chave: "u1|2026-12-21", usuario: "u1", usuarioNome: "Ana", data: "2026-12-21", rdo: rdo("segunda", { folha: "8" }), base: null, enviados: [], versao: "1", guardadoEm: agora(), situacao: "aguardando" as const };
  assert.equal(diaSemInternet("2026-12-22", [guardado], [pend], true).folhaSugerida, "9");
  assert.equal(diaSemInternet("2026-12-18", [guardado], [pend], true).rdo?.atividades, "sexta");
  const mes = mesComPendentes([], [pend], [], "2026-12");
  assert.equal(mes.get("2026-12-21")?.completo, true);
  assert.equal(mesComPendentes([], [pend], [], "2026-11").size, 0);
});

test("cadastro feito sem internet ja' aparece na lista e nao repete quando o servidor devolve", () => {
  const novo = { chave: "k", usuario: "u1", tipo: "PESSOA" as const, nome: "Bia Teste", funcao: "Auxiliar", guardadoEm: agora() };
  const c = { ...cadastrosVazios(), PESSOA: [{ id: "1", tipo: "PESSOA" as const, nome: "Caio Teste", funcao: "" }] };
  assert.deepEqual(cadastrosComPendentes(c, [novo]).PESSOA.map((p) => p.nome), ["Bia Teste", "Caio Teste"]);
  assert.equal(cadastrosComPendentes(cadastrosComPendentes(c, [novo]), [novo]).PESSOA.length, 2);
});
