import { createServer } from "node:http";
import { contaTeste, boletoTeste } from "./fixtures";

export function criarSeniorSimulado(porta = 3099) {
  let modo = "OK";
  let envios = 0;
  const consultas: string[] = [];
  const pagos = new Map<string, string>();
  // Resposta perdida apos gravar: a primeira conferencia tambem falha; a seguinte encontra LQ.
  const conferenciaIndisponivel = new Set<string>();
  // Situacao trocada pela porta PostDBInfoFinan (AB/PE); ausente = AB.
  const situacoes = new Map<string, string>();
  // OC informada no titulo (E501TCP.USU_NUMOCP), lida pela atualizacao de vinculos OC x titulo (src/lib/senior/vinculosOc.ts).
  const ocDoTitulo: Record<string, string>[] = [];
  const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const server = createServer(async (req, res) => {
    let corpo = "";
    for await (const p of req) corpo += p;
    if (req.url === "/_controle") {
      if (req.method === "POST") {
        const pedido = JSON.parse(corpo);
        if (pedido.ocDoTitulo) ocDoTitulo.push(pedido.ocDoTitulo);
        else modo = pedido.modo;
      }
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ modo, envios, pagos: [...pagos.keys()], consultas, situacoes: Object.fromEntries(situacoes) })); return;
    }
    res.setHeader("Content-Type", "text/xml; charset=UTF-8");
    if (req.url === "/leitura" && corpo.includes("<ser:PostDBInfoFinan>")) {
      // Mesma regra da LSP real: so' AB<->PE, e o titulo precisa estar na origem.
      const numTit = /<numTit>(.*?)<\/numTit>/.exec(corpo)?.[1] ?? "";
      const destino = /<sitTit>(.*?)<\/sitTit>/.exec(corpo)?.[1] ?? "";
      const atual = pagos.has(numTit) ? "LQ" : situacoes.get(numTit) ?? "AB";
      let sucesso = 0, mensagem = "Situacao de destino bloqueada";
      if (modo === "SITUACAO_FALHA") mensagem = "Falha simulada na troca de situacao";
      else if (["AB", "PE"].includes(destino)) {
        if (atual === (destino === "AB" ? "PE" : "AB")) { situacoes.set(numTit, destino); sucesso = 1; mensagem = "SQL executado e transacao confirmada"; }
        else mensagem = "Titulo nao encontrado na situacao de origem";
      }
      res.end(`<PostDBInfoFinanResponse><result><erroExecucao/><mensagem>${mensagem}</mensagem><sucesso>${sucesso}</sucesso></result></PostDBInfoFinanResponse>`); return;
    }
    if (req.url === "/leitura") {
      if (modo === "LEITURA_FALHA") {res.statusCode=503;res.end("Consulta simulada indisponivel");return;}
      const sql = (/<pmSQL>([\s\S]*?)<\/pmSQL>/.exec(corpo)?.[1] ?? "").replace(/&apos;/g, "'").replace(/&gt;/g, ">").replace(/&lt;/g, "<");
      consultas.push(sql); if (consultas.length > 100) consultas.shift();
      if (!/^SELECT\s/i.test(sql)) { res.statusCode = 400; res.end("Somente SELECT permitido no simulador."); return; }
      let linhas: Record<string, string>[] = [];
      if (/E600CCO/i.test(sql)) linhas = [{ NUMCCO: "TESTE", DESCCO: "CONTA FICTICIA", CODBAN: "341", CODAGE: contaTeste.agencia, NUMCTA: contaTeste.conta + contaTeste.dac, SITCCO: "A" }];
      if (/E501TCP/i.test(sql)) {
        const titulo = /NUMTIT\s*=\s*'([^']+)'/i.exec(sql)?.[1];
        const lista = /NUMTIT\s+IN\s*\(([^)]+)\)/i.exec(sql)?.[1];
        const titulos = titulo ? [titulo] : lista ? [...lista.matchAll(/'([^']+)'/g)].map(m=>m[1]) : [];
        if (titulos.filter(t => conferenciaIndisponivel.delete(t)).length) {
          res.statusCode = 503; res.end("Conferencia simulada temporariamente indisponivel apos a baixa."); return;
        }
        linhas = titulos.filter(t => !/SITTIT = 'AB'/.test(sql) || !pagos.has(t)).map(t => ({ NUMTIT: t, CODTPT: "DUP", CODFOR: "999999", CODFIL: "1", CODEMP: "1", DATEMI: "08/10/2026", SITTIT: pagos.has(t) ? "LQ" : situacoes.get(t) ?? "AB", VLRORI: "100,00", VLRABE: pagos.has(t) ? "0,00" : "100,00", ULTPGT: pagos.get(t) ?? "", CODFPG: modo === "CONFERENCIA_SEM_FORMA" ? "0" : "3", CODBAN:"0", CODAGE:"0", CCBFOR:"0" }));
        if (modo === "CONFERENCIA_OUTRO_TIPO" && linhas.length) linhas.push({ ...linhas[0], CODTPT: "OUT", CODFPG: "19" });
        if (modo === "CONFERENCIA_AMBIGUA" && linhas.length) linhas.push({...linhas[0],CCBFOR:"11111-1"});
        if (modo === "CONFERENCIA_BANCO_PARCIAL") linhas=linhas.map(t=>({...t,CODBAN:"237",CODAGE:"1234",CCBFOR:"12345678"}));
        if (modo === "CONFERENCIA_BOLETO") linhas=linhas.map(t=>({...t,CODFPG:"18",CODBAR:boletoTeste()}));
        if (/USU_NUMOCP\s*>\s*0/i.test(sql)) linhas = ocDoTitulo.map((v) => ({ ...v }));
      }
      if (/E095FOR/i.test(sql)) linhas = [{CODFOR:"999999", NOMFOR:"FORNECEDOR FICTICIO", CGCCPF:"52998224725", TIPFOR:"F"}];
      if (/E095HFO/i.test(sql)) linhas = [{CODFOR:"999999", CODEMP:"1", CODFIL:"1", CODBAN:"341", CODAGE:"9999", CCBFOR:"99999-1", TIPTCC:"1", DOCIDEFAV:"52998224725"}];
      if (/E420OCP/i.test(sql)) {
        const lista = /NUMOCP\s+IN\s*\(([^)]+)\)/i.exec(sql)?.[1];
        linhas = (lista?.split(",") ?? []).map(n => ({CODEMP:"1", CODFIL:"1", CODFOR:"999999", NUMOCP:n.trim(),CODFPG:"19",USU_CHVPIX:"",USU_CODAGE:"",USU_NUMCCO:"",USU_DESCCO:"",USU_CGCCPF:""}));
      }
      if (/E066FPG/i.test(sql)) linhas = [{ CODEMP: "1", CODFPG: "3", DESFPG: "Deposito em Conta" }, { CODEMP: "1", CODFPG: "18", DESFPG: "Boleto" }, { CODEMP: "1", CODFPG: "19", DESFPG: "PIX" }, { CODEMP:"1",CODFPG:"20",DESFPG:"Cartao de Credito" }];
      const retorno = `<lines>${linhas.map(l => `<line>${Object.entries(l).map(([k, v]) => `<${k}>${xml(v)}</${k}>`).join("")}</line>`).join("")}</lines>`;
      res.end(`<GetDBInfoResponse><pmReturnGetDBInfo>${Buffer.from(retorno).toString("base64")}</pmReturnGetDBInfo></GetDBInfoResponse>`); return;
    }
    if (req.url === "/oc") {
      // GravarOrdensCompra_8 simulado: nunca grava (a releitura pela marca na E420OCP nao acha nada -> "nao criou")
      envios++;
      res.end(`<GravarOrdensCompra_8Response><result><dadosRetorno><numOcp>0</numOcp><retorno>Senior simulado: OC nao gravada</retorno><tipRet>2</tipRet></dadosRetorno><tipoRetorno>1</tipoRetorno></result></GravarOrdensCompra_8Response>`); return;
    }
    if (req.url === "/baixa") {
      envios++;
      if (modo === "SEM_RESPOSTA") { req.socket.destroy(); return; }
      const itens = [...corpo.matchAll(/<gridTitulosBaixar>([\s\S]*?)<\/gridTitulosBaixar>/g)];
      const grid = itens.map(([_, bloco], indice) => {
        const numInt = /<numInt>(.*?)<\/numInt>/.exec(bloco)?.[1] ?? "";
        const numTit = /<numTit>(.*?)<\/numTit>/.exec(bloco)?.[1] ?? "";
        const erroItem = modo === "ERRO_ITEM" || (modo === "ERRO_ITEM_PARCIAL" && indice === 0);
        if (["OK", "SEM_RESPOSTA_APOS_BAIXA", "ERRO_ITEM_PARCIAL"].includes(modo) && !erroItem) {
          pagos.set(numTit, /<datBai>(.*?)<\/datBai>/.exec(corpo)?.[1] ?? "");
          if (modo === "SEM_RESPOSTA_APOS_BAIXA") conferenciaIndisponivel.add(numTit);
        }
        return `<gridRetorno><numInt>${numInt}</numInt><numTit>${numTit}</numTit><msgErr>${erroItem ? "Permissao de baixa negada (SIMULACAO)" : ""}</msgErr></gridRetorno>`;
      }).join("");
      if (modo === "SEM_RESPOSTA_APOS_BAIXA") { req.socket.destroy(); return; }
      if (["HTTP_500", "HTTP_500_ERRO"].includes(modo)) res.statusCode = 500;
      res.end(`<GerarBaixaPorLoteCPResponse><result>${grid}<resultado>${modo === "HTTP_500_ERRO" ? "ERRO" : "OK"}</resultado><erroExecucao/></result></GerarBaixaPorLoteCPResponse>`); return;
    }
    res.statusCode = 404; res.end("Endpoint simulado inexistente.");
  });
  return { server, iniciar: () => new Promise<void>(resolve => server.listen(porta, "127.0.0.1", resolve)), fechar: () => new Promise<void>((resolve, reject) => server.close(e => e ? reject(e) : resolve())) };
}
if (process.argv.includes("--servidor")) {
  criarSeniorSimulado().iniciar().then(() => console.log("Senior FICTICIA disponivel em 127.0.0.1:3099. Nenhuma operacao e enviada ao ERP real."));
}
